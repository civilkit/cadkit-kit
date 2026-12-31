#!/usr/bin/env bash
# Build the stress solver wasm into apps/cad/public/fea/ from a checkout of tetra-fem (MIT), with local paths remapped out of the binary.
# Usage: tools/build_fea.sh <tetra-fem dir>
set -euo pipefail
src="$(cd "${1:?usage: tools/build_fea.sh <tetra-fem dir>}" && pwd)"
kit="$(cd "$(dirname "$0")/.." && pwd)"
out="$kit/apps/cad/public/fea"
target="${FEA_TARGET_DIR:-${TMPDIR:-/tmp}/tetra-fem-target}"
sysroot="$(rustc --print sysroot)"
export RUSTFLAGS="--remap-path-prefix=$(dirname "$src")=crates --remap-path-prefix=$sysroot=rust --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=cargo"
CARGO_TARGET_DIR="$target" ${CARGO:-cargo} build --release --target wasm32-unknown-unknown --manifest-path "$src/wasm/Cargo.toml"
built="$target/wasm32-unknown-unknown/release/tetra_fem_wasm.wasm"
mkdir -p "$out"
if command -v wasm-opt >/dev/null; then
  wasm-opt -O3 --enable-bulk-memory --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals -o "$out/tetra_fem.wasm" "$built"
else
  cp "$built" "$out/tetra_fem.wasm"
fi
if strings -a "$out/tetra_fem.wasm" | grep -E "/(Users|Volumes|home)/" >/dev/null; then echo "local paths left in the wasm" >&2; rm "$out/tetra_fem.wasm"; exit 1; fi
rev="$(git -C "$src" rev-parse --short HEAD)"
{
  echo "tetra_fem.wasm: linear static stress solver, built from tetra-fem at $rev with tools/build_fea.sh."
  echo "Also inside: sparse-ldlt, zmij (MIT); robust, serde, serde_core, serde_json, itoa (MIT OR Apache-2.0);"
  echo "memchr (Unlicense OR MIT); unicode-ident ((MIT OR Apache-2.0) AND Unicode-3.0)."
  echo
  echo "tetra-fem licence:"
  echo
  sed "s/^Copyright (c) 2026 .*/Copyright (c) 2026 the tetra-fem authors/" "$src/LICENSE"
} > "$out/NOTICES.txt"
ls -l "$out/tetra_fem.wasm"
