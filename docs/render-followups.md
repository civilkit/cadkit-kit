# Render image: follow-ups

Render image (apps/cad/src/render/) runs Jolteon (MIT, pinned commit in `apps/cad/src/render/jolteon/README.md`) as WebAssembly, on one
thread in a module worker. These items would make it faster. None of them is built yet.

All times below are for the coupling-sample sample at 1600 x 1200, using the app's own scene (the part fills about two thirds of the frame and
the shadow-catcher floor fills about 84 % of the frame height). They were measured on an Apple M1 laptop. "Quiet" means a 1-minute load of 6 to 12.

## Measured split of the old Draft (path tracer, 4 samples, a-trous denoiser, floor on): 34.5 s in Node

| Part | wasm, 1 thread (Node) | native, 1 thread | native, default threads |
|---|---|---|---|
| Tracing 4 samples (`denoise="off"`) | 17.2 s | 10.9 s | 2.95 s |
| A-trous denoiser (the difference) | 17.3 s | 4.4 s | 3.8 s (not threaded) |
| Total | 34.5 s | 15.4 s | 6.75 s |

- Each extra sample costs about 4.1 s (1 sample with no denoiser takes 4.9 s), so the time grows in line with the sample count.
- Turning the floor off halves the path tracer's time (34.5 s to 16.1 s), because almost every pixel then hits the floor and runs every sample.
- The `fast` denoiser costs 4.4 s in wasm (tracing alone 17.2 s, with it 21.6 s). Draft now uses it.
- The raster engine (`engine="fast"`) takes 7.0 s with the floor and 2.2 s without. Preview uses it with the floor off, because its
  screen-space floor reflections leave blocky dark blobs under the part.

## 1. The wasm denoiser is 3.9 times slower than native

The a-trous denoiser takes 17.3 s in wasm and 4.4 s natively on one thread, on the same image. Tracing is only 1.6 times slower in wasm. Two likely causes are that the denoiser
misses the `simd128` paths or runs in f64. Profile it in the wasm build (the build already sets `+simd128`) and send any fix upstream. Bringing
it down to about 1.6 times native would take Standard and High down by about 10 s.

## 2. A pool of workers, one tile each

Jolteon renders tiles in parallel natively (`std::thread::scope`) but in order in wasm32. The spike rendered 2 x 4 tiles in 8 Node workers
(spike notes, not in this repo): pt 4 spp took 6.7 to 8.6 s wall against about 15 to 20 s for one worker at the same load, about 2.3 times faster. Each
worker needs its own wasm memory, about 350 MB in total, so the pool size should follow `navigator.hardwareConcurrency` and the memory
available. The a-trous denoiser works on the whole image, so tiles would need a margin or a last denoise pass on the joined image.

## 3. The denoiser patch from the poster run

The poster run (notes kept outside this repo) built Jolteon with an opt-in denoiser patch. The patch
smoothed the blotchy shadow areas left at low sample counts, and it cost nothing measurable natively (render times
were within load noise). It should be checked in the wasm build. If it helps Draft's grain, it is a candidate for upstream.

## 4. Service worker and precache

The site's service worker (`tools/pages/sw.mjs`) stores the app shell at install. The Jolteon wasm is listed in `ON_DEMAND`, so it is not
precached. The first render downloads it (1,068,257 bytes, one request) and the fetch handler keeps it in the build's cache. Later renders,
and reloads, do not download it again until a deploy replaces the cache.

- After a deploy, the old caches are dropped, so the next first render downloads the wasm again. The browser's HTTP cache usually still has
  it, because the file name is hashed.
- Without a service worker (a local build, or a browser with no service worker support), the dialog relies on a localStorage note that an
  earlier render fetched this exact file.
- The desktop app loads local files, so its dialog may say "downloads" on the first render even though nothing comes from the network.
  This is harmless but could be hidden there.

## 2026-12-15: re-measured on a quiet machine, and what is now built

The numbers at the top were taken while the Mac was heavily loaded (load average 18 to 29) and with the first, size-optimised wasm (opt-level "z").
Measured again with the vendored opt-level 3 wasm in Node on a quiet M1 (load average 3 to 8), coupling-sample, 1600 x 1200, one worker:

| Quality | what it does | quiet | earlier figure |
|---|---|---|---|
| Preview | `engine="fast"`, no floor | **0.8 to 1.3 s** | 2 to 5 s |
| Realtime (new) | `engine="realtime"`, taa=8, no floor | **2.7 to 4.7 s** | (not offered) |
| Draft | pt 4 spp + fast denoise, floor | **6.6 s** | 22 to 24 s |
| Standard | pt 12 spp + a-trous, floor | **17.3 s** | 70 to 82 s |
| High | pt 32 spp + a-trous, floor | **31.2 s** | 155 to 185 s |

Draft at 1024 x 768 is 2.8 s and at 800 x 600 is 1.9 s. The denoiser split at 1600 x 1200: no denoise 6.0 s,
`fast` +0.6 s, `a-trous` +4.0 s (so the a-trous gap to native is still there, item 1 above). The default is still Draft; the callers'
time estimates, the Realtime preset, the half-size trace (with a post-render upscale) and the tile pool were added this day:

- **Estimates** (`MEASURED_SECONDS` in `renderScene.ts`): Preview 1 to 2 s, Realtime 3 to 6 s, Draft 7 to 13 s, Standard 17 to 30 s,
  High 32 to 55 s; scaled by the traced pixels and, in the pool, by the workers (less a fifth).
- **Realtime** (`QUALITY_MODE.realtime`): Jolteon's raster + screen-space ray-traced engine, `taa=8`, no floor (its shadow-catcher floor
  drew dark noisy blotches there, as in Preview).
- **Half-size trace** (`trace: 'half'`, `traceResolution`): renders half of each side (a quarter of the pixels) and `upscalePng` draws the PNG
  at the output size with high-quality 2D-canvas smoothing. Draft at 1600 x 1200 traces 800 x 600 in 1.9 s; at 1024 x 768 it traces 512 x 384.
- **Tile pool** (`planTiles` in `renderScene.ts`, `renderPool.ts`, `stitchTiles` in `renderUpscale.ts`): the path-traced qualities are split into
  a grid of up to 8 tiles, one per worker (one fewer than the cores, at most 8). Each tile has its own camera (narrower `fov` and lens
  shift so its rays equal the whole frame's; `tileCamera`) and the denoiser's margin (`tileMargin`: 20 px for the 3 x 3 a-trous steps 1..8,
  64 px for the 5 x 5 steps 1..16); `stitchTiles` crops the margins and draws the tiles at their places on a canvas. A half-size trace is
  tiled over the half picture, then upscaled. Preview and Realtime are not tiled (their screen-space passes would seam). One worker means no
  pool, as before.

Node spike of the pool, coupling-sample, 1600 x 1200, Draft, margins 20 px (`matrix` in the scratch notes):
whole frame in 1 worker 21.9 to 43.7 s (load 5 to 12); 2 x 2 tiles in 4 workers 9.1 to 12.7 s; 2 x 4 tiles in 7 to 8 workers
8.4 to 10.8 s: **2.4 to 4 times** faster than one worker under the same load. Memory is spread too: 200 MB for the whole frame, 55 to 62 MB
per tile (about 350 MB in all for 8 tiles). The joined picture against the whole-frame render: mean difference 0.64 of 255 (sampling noise: a
tile's pixels do not get the same random stream as the whole frame), and the steps across the seams (0.2 to 1.4) are no larger than between
ordinary neighbouring pixels (0.6).

### Correction, later on 2026-12-15: half-size trace removed, denoiser fix shipped, Realtime is the default

- **Half-size trace + upscale dropped** (the `trace` setting, `traceResolution`, `upscalePng`): at 100% zoom on the OM615
  engine the upscaled pictures were blurry and grainy, worse than any full-size mode. Everything renders at the chosen size again.
- **The 4-line denoiser variance fix is now in the vendored wasm** (`apps/cad/src/render/jolteon/denoise-variance.patch`,
  upstream commit 211fdc4 + that patch; hash in `jolteon/README.md`). Stock Draft and Standard left dark speckle on the
  OM615's rubber and dark metal at 100%; patched Draft and Standard are clean there (dark-patch Laplacian: Draft 15.2 -> 10.8,
  Standard 10.9 -> 9.9; Realtime 11.9), at the same cost (Draft 15.5 s patched vs 14.5 s stock, Standard 37.9 s vs 36.3 s on the
  OM615 at 1600 x 1200, load 5 to 12). The patch is a candidate PR to upstream Jolteon (MIT).
- **Realtime is the default quality** now (crisp at 100%, 7.3 s on the OM615, 2.7 to 4.7 s on the flange sample), with Preview,
  Draft, Standard and High beside it. `renderCompose.ts` (was `renderUpscale.ts`) only joins the tile pool's PNGs now.

## 2026-12-16: the GPU path is the default; procedural wood grain reaches the renderers

- **Render image uses the GPU path by default.** When `navigator.gpu.requestAdapter()` answers (`gpuSupport.ts`), the Render dialog
  renders with Rayzee (Photo preview's WebGPU path tracer) straight to a buffer: its own `RayzeePreview` instance on a detached host,
  quality Draft 8 / Standard 16 / High 32 samples per pixel (`GPU_QUALITIES`, `GPU_SPP`), 4:3 framed by `fitStillCamera` (the CPU
  render's framing, in part coordinates) or "Same as the view" with the viewport camera as it is (orthographic included, through the
  view's zoom). Transparent background uses Rayzee's `transparentBackground` and `preserveAlpha`; the floor is the ground catcher.
  Without WebGPU — or if `start()` fails — the dialog falls back to the Jolteon worker path (and says so). The GPU renderer is kept
  for another render at the same size and disposed when the size changes or the dialog closes.
- **Wood grain in Photo preview, Render image and GLB export.** The procedural grain lives in the viewport fragment shader
  (`lookshader.ts`), which a GLB cannot carry. `applyPartAppearance` now passes the look's grain on each row (`wood`), and
  `withPreviewTextures` bakes a tileable wood image (`woodTexture.ts`: 16 rings per tile across v, streaks along u, the shader's
  ring/wobble/streak recipe) with `MeshTexture.grainAxis` set to the look's axis or the model's longest side; `meshToGlb` turns the
  texture's u onto that axis on the faces that contain it. A surface texture that loads still replaces the grain.
