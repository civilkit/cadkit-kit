#!/usr/bin/env bash
# Keep the build machine's copy of a worktree in step with files deleted locally, without destroying any (used by remote_vitest.sh).
#   set_aside.sh --list DIR            the files of DIR that are copied to the box, one per line
#   set_aside.sh COPY REMOVED < list   every such file of COPY that is not in the list moves to REMOVED/<time>/, same path
# What the box makes itself (node_modules, built dist, the npm stamp) is neither listed nor moved.
set -euo pipefail
export LC_ALL=C
list() { (cd "$1" && find . \( -name node_modules -o -name .git -o -name target -o -name 'dist*' \) -type d -prune -o \
  \( -type f -o -type l \) ! -name .git ! -name node_modules ! -name .npm-stamp ! -name .DS_Store ! -name '.serve-local-*' -print | sed 's|^\./||' | sort); }
if [ "$1" = --list ]; then list "$2"; exit; fi
COPY=$1; REMOVED=$2
KEEP=$(mktemp); trap 'rm -f "$KEEP"' EXIT
sort > "$KEEP"
[ -s "$KEEP" ] || { echo "set_aside: the list of files is empty, nothing moved" >&2; exit 1; }
TO="$REMOVED/$(date +%Y%m%d-%H%M%S)-$$"
list "$COPY" | comm -23 - "$KEEP" | while IFS= read -r f; do mkdir -p "$TO/$(dirname "$f")"; mv -- "$COPY/$f" "$TO/$f"; done
