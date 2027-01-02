#!/usr/bin/env bash
# Run kit tests (vitest) or a typecheck on the CI box instead of this machine: the kernel-backed suites are heavy (esbuild plus the wasm kernel).
#   tools/remote_vitest.sh [--worktree DIR] [--kernel DIR] [--wasm FILE] [--timeout SEC] [--workers N] [--typecheck] -- <vitest args, e.g. packages/script/src/knurl.kernel.test.ts -t straight>
# --worktree  the kit checkout to test (default: this one)
# --kernel    the kernel checkout whose packages/ the kit aliases to (default: $CK_REBUILD, else $CK_REBUILD, else `rebuild` beside
#             the main kit checkout, and that one only while it contains its ci/main)
# --wasm      the wasm the kernel suites load (default: target/.../release/ck_wasm.wasm of the kernel checkout); refused unless built
#             from that checkout's sources (tools/wasm_check.mjs). Build one with the kernel's tools/remote_build.sh. Not with --typecheck.
# --wasm-unchecked  load it even so (to try an older or foreign wasm on purpose)
# --node DIR  a Node install on the box (its bin/ goes first on PATH), e.g. $HOME/ci/remote-vitest/node22/node-v22.22.0-linux-x64; the box's own Node is 20, the repo targets 22
# --typecheck run `tsc --noEmit` on the kit (the kit's `typecheck` script) instead of vitest; no wasm is built or copied
# Host: $REMOTE_BUILD_HOST, else the host part of the kernel checkout's `ci` git remote (as tools/remote_build.sh).
# Everything on the box lives under ~/ci/remote-vitest/<name>; nothing outside it is written. Files deleted here are moved from the
# copy there into <name>/removed/, and the kernel packages are built there from the synced sources. Results print here.
set -uo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd -P)
WT="$HERE"; KERNEL=""; WASM=""; TMO=1500; WORKERS=4; TC=0; NODEDIR=""; UNCHECKED=0
while [ $# -gt 0 ]; do
  case "$1" in
    --worktree) WT=$(cd "$2" && pwd -P) || exit 64; shift 2 ;;
    --kernel) KERNEL=$(cd "$2" && pwd -P) || exit 64; shift 2 ;;
    --wasm) WASM="$2"; shift 2 ;;
    --wasm-unchecked) UNCHECKED=1; shift ;;
    --timeout) TMO="$2"; shift 2 ;;
    --workers) WORKERS="$2"; shift 2 ;;
    --node) NODEDIR="$2"; shift 2 ;;
    --typecheck) TC=1; shift ;;
    --) shift; break ;;
    -h|--help) sed -n 2,14p "$0" >&2; exit 64 ;;
    *) echo "unknown arg: $1 (put vitest args after --)" >&2; exit 64 ;;
  esac
done
case "$WORKERS" in ''|*[!0-9]*) echo "--workers must be a number" >&2; exit 64 ;; esac
case "$TMO" in ''|*[!0-9]*) echo "--timeout must be a number of seconds" >&2; exit 64 ;; esac
if [ -z "$KERNEL" ] && [ -n "${CK_REBUILD:-${CK_REBUILD:-}}" ]; then KERNEL=$(cd "${CK_REBUILD:-$CK_REBUILD}" && pwd -P) || exit 64; fi
if [ -z "$KERNEL" ]; then
  MAINKIT=$(dirname "$(git -C "$HERE" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)")
  KERNEL=$(cd "$MAINKIT/../rebuild" 2>/dev/null && pwd -P)
  # that checkout is shared and may sit on any branch: silently testing against an old one gives false results
  [ -z "$KERNEL" ] || git -C "$KERNEL" merge-base --is-ancestor ci/main HEAD 2>/dev/null ||
    { echo "$KERNEL does not contain its ci/main: pass --kernel DIR (or set CK_REBUILD)" >&2; exit 64; }
fi
[ -f "$WT/package.json" ] && [ -d "$WT/packages/script" ] || { echo "not a kit worktree: $WT" >&2; exit 64; }
[ -d "$KERNEL/packages/session" ] || { echo "not a kernel checkout: ${KERNEL:-?}" >&2; exit 64; }
if [ "$TC" = 0 ]; then
  WASM="${WASM:-$KERNEL/target/wasm32-unknown-unknown/release/ck_wasm.wasm}"
  [ -f "$WASM" ] || { echo "no ck_wasm.wasm: pass --wasm FILE, or build one with the kernel's tools/remote_build.sh" >&2; exit 64; }
  [ "$UNCHECKED" = 1 ] || node "$HERE/tools/wasm_check.mjs" "$KERNEL" "$WASM" || exit 65
fi
echo "kernel: $KERNEL @ $(git -C "$KERNEL" log -1 --format=%h 2>/dev/null || echo '?')" >&2
H=${REMOTE_BUILD_HOST:-}
if [ -z "$H" ]; then
  U=$(git -C "$KERNEL" remote get-url ci 2>/dev/null) || { echo "set REMOTE_BUILD_HOST or add the 'ci' git remote to the kernel checkout" >&2; exit 64; }
  H=${U%%:*}
fi
NAME="$(basename "$WT" | tr -c 'A-Za-z0-9._\n-' '_')-$(printf '%s' "$WT" | cksum | cut -d' ' -f1)"
SSHO=(-o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=30)
R='$HOME/ci/remote-vitest'          # expanded on the box only
ssh "${SSHO[@]}" "$H" "mkdir -p $R/$NAME/kit $R/$NAME/kernel/packages" 2>/dev/null || { echo "cannot reach the CI box" >&2; exit 69; }
RSH="ssh ${SSHO[*]}"
SYNC=(rsync -a -e "$RSH" --exclude node_modules --exclude 'dist*/' --exclude .git --exclude .DS_Store --exclude 'target/' --exclude '.serve-local-*')
"${SYNC[@]}" "$WT/" "$H:ci/remote-vitest/$NAME/kit/" >/dev/null || { echo "sync of the kit failed" >&2; exit 70; }
SYNCK=(rsync -a -e "$RSH" --exclude node_modules --exclude dist --exclude .DS_Store)
"${SYNCK[@]}" "$KERNEL/packages/" "$H:ci/remote-vitest/$NAME/kernel/packages/" >/dev/null || { echo "sync of the kernel packages failed" >&2; exit 70; }
[ "$TC" = 1 ] || rsync -a -e "$RSH" "$WASM" "$H:ci/remote-vitest/$NAME/ck_wasm.wasm" || { echo "sync of the wasm failed" >&2; exit 70; }
# a file deleted here must not stay and be tested there: it is moved out of the copy (tools/set_aside.sh, synced just above)
ASIDE="$HERE/tools/set_aside.sh"
for pair in "$WT kit" "$KERNEL/packages kernel/packages"; do
  from=${pair% *}; to=${pair##* }
  "$ASIDE" --list "$from" | ssh "${SSHO[@]}" "$H" "bash $R/$NAME/kit/tools/set_aside.sh $R/$NAME/$to $R/$NAME/removed/$to" ||
    { echo "clearing deleted files on the box failed" >&2; exit 70; }
done
# the vitest args cross ssh as one quoted string
ARGS=""; for a in "$@"; do ARGS="$ARGS $(printf '%q' "$a")"; done
ssh "${SSHO[@]}" "$H" bash -s <<EOF
set -u
# the box's system Node is 20; the repo and the workflows target Node 22 (installed for this user in ~/ci/node22)
[ -d "\$HOME/ci/node22/bin" ] && export PATH="\$HOME/ci/node22/bin:\$PATH"
[ -n "$NODEDIR" ] && export PATH="$NODEDIR/bin:\$PATH"      # --node overrides it
cd $R/$NAME/kit || exit 70
STAMP=\$(cat package.json packages/*/package.json apps/*/package.json 2>/dev/null | cksum)\$(node -v)
if [ ! -d node_modules ] || [ "\$(cat .npm-stamp 2>/dev/null)" != "\$STAMP" ]; then
  echo "installing dependencies on the box (once per change to the package files; the kit lockfile is not used because it lags package.json)..." >&2
  npm install --no-audit --no-fund >/tmp/remote-vitest-npm.log 2>&1 || { tail -5 /tmp/remote-vitest-npm.log >&2; echo "npm install failed on the box" >&2; exit 71; }
  printf '%s' "\$STAMP" > .npm-stamp
fi
if [ "$TC" = 1 ]; then
  # the kit's tsconfig maps @ck/* to ../rebuild/packages/...; the kernel packages are synced to ../kernel/packages
  ln -sfn kernel $R/$NAME/rebuild
  timeout $TMO npx tsc --noEmit -p tsconfig.json
else
  # the session's worker host is the built dist/ of the kernel packages: built from the sources just synced, again when they change
  K=$R/$NAME/kernel/packages
  KSTAMP=\$(find \$K -type f -not -path '*/node_modules/*' -not -path '*/dist/*' -print0 | sort -z | xargs -0 cksum | cksum)
  if [ ! -f \$K/dist/kernel-client/src/worker-host.js ] || [ "\$(cat \$K/dist/.stamp 2>/dev/null)" != "\$KSTAMP" ]; then
    [ ! -d \$K/dist ] || { mkdir -p $R/$NAME/removed && mv \$K/dist $R/$NAME/removed/dist-\$(date +%s); }
    # type errors in one file still give the dist, so the exit code is not the judge
    timeout 600 node_modules/.bin/tsc -p \$K/tsconfig.build.json --typeRoots \$PWD/node_modules/@types >/tmp/remote-vitest-kdist.log 2>&1
    [ -f \$K/dist/kernel-client/src/worker-host.js ] || { tail -5 /tmp/remote-vitest-kdist.log >&2; echo "the kernel packages did not build on the remote machine" >&2; exit 72; }
    printf '%s' "\$KSTAMP" > \$K/dist/.stamp
  fi
  CK_REBUILD=$R/$NAME/kernel CK_REBUILD=$R/$NAME/kernel CK_WASM=$R/$NAME/ck_wasm.wasm CK_TEST_WORKERS=$WORKERS UPDATE_CORPUS=${UPDATE_CORPUS:-} CORPUS_ONLY=${CORPUS_ONLY:-} timeout $TMO npx vitest run$ARGS
fi
EOF
