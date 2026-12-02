#!/usr/bin/env bash
# Builds the macOS desktop app (Tauri: .app and .dmg for aarch64 and x86_64, ad-hoc signed) from this checkout. Run on a Mac.
#   WASM_SRC=/path/ck_wasm.wasm CK_REBUILD=/path/kernel-checkout tools/desktop_build.sh
#   SKIP_WEB=1 tools/desktop_build.sh      # reuse an existing dist-pages-civilkit/cad
# See docs/desktop.md.
set -euo pipefail
cd "$(dirname "$0")/.."
PAGES_OUT=dist-pages-civilkit/cad
if [ "${SKIP_WEB:-0}" != 1 ]; then
  : "${WASM_SRC:?set WASM_SRC to the kernel ck_wasm.wasm to bundle}"
  : "${CK_REBUILD:?set CK_REBUILD to the kernel repository checkout}"
  PAGES_OUT="$PAGES_OUT" WASM_SRC="$WASM_SRC" CK_REBUILD="$CK_REBUILD" npm run build:pages
fi
test -f "$PAGES_OUT/index.html" || { echo "no web build in $PAGES_OUT" >&2; exit 1; }
# The app embeds the native kernel (ck-native) as a Cargo path dependency. Build it from the SAME kernel checkout as the wasm
# (CK_REBUILD), not from whatever ../rebuild happens to have checked out, and stamp the build with that commit.
: "${CK_REBUILD:?set CK_REBUILD to the kernel repository checkout (also the source of the embedded native kernel)}"
CK_REBUILD="$(cd "$CK_REBUILD" && pwd)"
test -d "$CK_REBUILD/crates/ck-native" || { echo "no crates/ck-native in $CK_REBUILD" >&2; exit 1; }
CK_COMMIT="$(git -C "$CK_REBUILD" rev-parse HEAD)"
export CK_COMMIT
CARGO_TOML="$PWD/desktop/src-tauri/Cargo.toml"  # absolute: the script cd-s into desktop/ before the trap runs
CARGO_LOCK="${CARGO_TOML%.toml}.lock"
# Per-run backup (two runs must not share one), restored on any exit including a crash.
CARGO_BAK="$(mktemp "${TMPDIR:-/tmp}/Cargo.toml.orig.XXXXXX")"
LOCK_BAK="$CARGO_BAK.lock"
cp "$CARGO_TOML" "$CARGO_BAK"; cp "$CARGO_LOCK" "$LOCK_BAK"
trap 'cp -f "$CARGO_BAK" "$CARGO_TOML"; cp -f "$LOCK_BAK" "$CARGO_LOCK"; rm -f "$CARGO_BAK" "$LOCK_BAK"' EXIT
sed -i.bak "s#path = \"[^\"]*crates/ck-native\"#path = \"$CK_REBUILD/crates/ck-native\"#" "$CARGO_TOML" && rm -f "$CARGO_TOML.bak"
grep -q "$CK_REBUILD/crates/ck-native" "$CARGO_TOML" || { echo "could not point ck-native at $CK_REBUILD" >&2; exit 1; }
# Keep build-machine paths out of the binary: panic locations and file!() in our crates, the kernel crates, registry
# crates and inlined std code otherwise carry absolute paths ($HOME/.cargo/registry/..., <workspace>/<kernel>/crates/...,
# $HOME/.rustup/.../rust/library/...). Remap each root, both as given and as resolved (they may be symlinks), to a
# neutral prefix. rustc applies the LAST matching remap, so the narrower prefixes come after the wider ones.
# CARGO_ENCODED_RUSTFLAGS (0x1f-separated) allows spaces in paths and wins over RUSTFLAGS, so a caller's RUSTFLAGS
# (or CARGO_ENCODED_RUSTFLAGS) is carried over into it rather than dropped.
KIT_DIR="$PWD"
SYSROOT="$(rustc --print sysroot)"
RUSTC_HASH="$(rustc -vV | sed -n 's/^commit-hash: //p')"
CARGO_HOME_DIR="${CARGO_HOME:-$HOME/.cargo}"
RUSTUP_HOME_DIR="${RUSTUP_HOME:-$HOME/.rustup}"
real() { (cd "$1" 2>/dev/null && pwd -P) || echo "$1"; }
US=$'\x1f'
ENC="${CARGO_ENCODED_RUSTFLAGS:-}"
if [ -z "$ENC" ] && [ -n "${RUSTFLAGS:-}" ]; then read -r -a _rf <<<"$RUSTFLAGS"; ENC="$(IFS="$US"; echo "${_rf[*]}")"; fi
remap() { local from; for from in "$1" "$(real "$1")"; do ENC="${ENC:+$ENC$US}--remap-path-prefix=$from=$2"; done; }
remap "$HOME" /home
remap "$CARGO_HOME_DIR" /cargo
remap "$RUSTUP_HOME_DIR" /rustup
remap "$SYSROOT/lib/rustlib/src/rust" "/rustc/$RUSTC_HASH"   # same path as the precompiled std (public)
remap "$KIT_DIR" /src/kit
remap "$CK_REBUILD" /src/kernel
export CARGO_ENCODED_RUSTFLAGS="$ENC"
unset RUSTFLAGS
# DESKTOP_TARGETS limits the build (e.g. to one architecture while testing); the release builds both.
TARGETS="${DESKTOP_TARGETS:-aarch64-apple-darwin x86_64-apple-darwin}"
cd desktop
npm ci --no-audit --no-fund
npm run sync-version
for t in $TARGETS; do npx tauri build --bundles app,dmg --target "$t"; done
APPS=(); for t in $TARGETS; do for a in src-tauri/target/"$t"/release/bundle/macos/*.app; do APPS+=("$a"); done; done
for app in "${APPS[@]}"; do
  echo "== $app"
  codesign --verify --deep --strict --verbose=2 "$app"
  codesign -dv --verbose=2 "$app" 2>&1 | grep -E "Signature|Identifier|Format" || true
done
# The embedded native kernel must report the kernel commit it was built from (not "unknown" and not another checkout).
for app in "${APPS[@]}"; do
  bin="$app/Contents/MacOS/$(ls "$app/Contents/MacOS" | head -1)"
  # grep -c reads all input (grep -q + pipefail gives a false failure via SIGPIPE)
  if [ "$(strings -a "$bin" | grep -c "$CK_COMMIT")" -gt 0 ]; then echo "native kernel stamp ok in $app ($CK_COMMIT)"; else echo "native kernel commit $CK_COMMIT NOT found in $bin" >&2; exit 1; fi
done
# Leak scan: no build-machine path, user or host name may be in any file of the .app or of the mounted .dmg.
# Fixed strings, case-sensitive. The user and host names are checked only when long enough not to be common words
# (a CI runner's user is "runner").
PATS="$(mktemp "${TMPDIR:-/tmp}/leakpats.XXXXXX")"
{ printf '%s\n' /Users/ /Volumes/ .cargo/registry .cargo/git .rustup "$HOME" "$(real "$HOME")" "$KIT_DIR" "$(real "$KIT_DIR")" \
    "$CK_REBUILD" "$(real "$CK_REBUILD")" "$(real "$CARGO_HOME_DIR")" "$(real "$RUSTUP_HOME_DIR")"
  for n in "$(id -un)" "$(hostname -s)"; do [ "${#n}" -gt 6 ] && printf '%s\n' "$n"; done; true; } | sort -u >"$PATS"
leaks=0
scan_tree() {  # $1 = folder; prints each hit as file: count string
  local f hits
  while IFS= read -r -d '' f; do
    hits="$(strings -a "$f" | grep -F -f "$PATS" | sort | uniq -c | sort -rn || true)"
    if [ -n "$hits" ]; then echo "LEAK in $f:" >&2; echo "$hits" | head -40 >&2; leaks=1; fi
  done < <(find "$1" -type f -print0)
}
for t in $TARGETS; do
  for app in src-tauri/target/"$t"/release/bundle/macos/*.app; do echo "leak scan: $app"; scan_tree "$app"; done
  for dmg in src-tauri/target/"$t"/release/bundle/dmg/*.dmg; do
    mnt="$(mktemp -d "${TMPDIR:-/tmp}/dmgscan.XXXXXX")"
    hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$mnt" "$dmg" >/dev/null
    echo "leak scan: $dmg"; scan_tree "$mnt"
    hdiutil detach "$mnt" >/dev/null || hdiutil detach -force "$mnt" >/dev/null; rmdir "$mnt" 2>/dev/null || true
  done
done
rm -f "$PATS"
[ "$leaks" = 0 ] || { echo "private build paths found in the desktop build (see above); not releasable" >&2; exit 1; }
echo "leak scan clean"
for t in $TARGETS; do ls -la src-tauri/target/"$t"/release/bundle/dmg/*.dmg; done
