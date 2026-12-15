# Jolteon (vendored WebAssembly build)

`jolteon.wasm` is the WebAssembly build of [Jolteon](https://github.com/wrong-nebula/jolteon), a pure-Rust CPU path tracer
(MIT licence, text in `LICENSE` beside this file). The Render command (`../render.worker.ts`) loads it in a Web Worker.

- Upstream commit: `211fdc43be42782a6597f5432a77b14f6e5b5b29` (2026-12-11), **plus one 4-line fix** in the a-trous denoiser
  (`denoise-variance.patch`, applied to `crates/jolteon-cpu/src/postfx.rs` after checkout; the same patch is in
  `tools/poster/jolteon-denoise-variance.patch` on the poster branch, and is a candidate to send upstream): the variance was not
  colour-demodulated with the colour, so the luminance edge-stop compared two different quantities. Without it the stock denoiser
  left visible speckle on dark and saturated bodies at Draft (4 spp) and even Standard (12 spp) when the picture was seen at 100%
  (OM615 engine, 2026-12-15); with it both are clean. No other source changed; the output differs only where that grain was.
- Crate: `jolteon-wasm` (no imports; C-style exports `jolteon_alloc`, `jolteon_session_*`, `jolteon_result_*`).
- Built with rustc 1.98.0, from the repository root:

  ```sh
  CARGO_PROFILE_WASM_RELEASE_OPT_LEVEL=3 \
  RUSTFLAGS="-C target-feature=+simd128 --remap-path-prefix=$HOME=/home --remap-path-prefix=$HOME/.cargo=/cargo \
    --remap-path-prefix=$(rustc --print sysroot)=/rust --remap-path-prefix=$PWD=/jolteon" \
    cargo build --profile wasm-release --target wasm32-unknown-unknown -p jolteon-wasm
  ```

  The `--remap-path-prefix` flags keep the build machine's paths out of the module's panic messages (the public site's
  leak check, `tools/pages_leakcheck.mjs`, scans wasm strings for them). Check with
  `node tools/pages_leakcheck.mjs apps/cad/src/render/jolteon`: it must report 0 hits.

  Output: `target/wasm32-unknown-unknown/wasm-release/jolteon_wasm.wasm`, copied here as `jolteon.wasm`.
  Opt-level 3 instead of the profile's "z": about 1.7x faster renders for a 1.07 MB module instead of 0.73 MB.
- SHA-256 of `jolteon.wasm` (stock build): `87ad9f480f0bc99989b743b779bd2b8e01cbdcfe5aac427474d4f6a62ae722da`
- SHA-256 of `jolteon.wasm` (this build, with the denoise patch): `e20b5379798305f5fdd1785d8c5a2e249f4428bbe6e806f2697df1892260dd98`
- Needs WebAssembly SIMD (every current browser has it). Single threaded: one render uses one core.

To update: build a newer commit the same way (apply `denoise-variance.patch` until upstream carries the fix), replace the file, update the commit and hash above and in `THIRD_PARTY.md`,
and run `apps/cad/src/render/jolteonRun.test.ts`.
