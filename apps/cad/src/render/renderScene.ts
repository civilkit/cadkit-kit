// The Render command's pure parts: the settings, what they cost, and the Jolteon scene script built from them and the view.
// No DOM, no worker: the dialog (RenderDialog.tsx) and the worker (render.worker.ts) use these, and so do the tests.
// The look is the one tuned on the coupling-sample sample: a shadow-catcher floor, the studio_soft environment plus one soft
// area key light, path tracing at a few samples per pixel and a Jolteon denoiser. Preview uses Jolteon's raster engine instead, without the floor.

export type RenderQuality = 'preview' | 'realtime' | 'draft' | 'standard' | 'high';
export type RenderAspect = '4:3' | 'view';
export type RenderBackground = 'studio' | 'transparent';

import { parseLook, type RenderLook } from './renderLook';

export interface RenderSettings {
  quality: RenderQuality;
  /** pixels on the long side of the image */
  size: number;
  aspect: RenderAspect;
  background: RenderBackground;
  /** a floor under the part that only shows its shadow (path-traced qualities only) */
  floor: boolean;
  /** Studio look or Dark studio (the GPU path only). */
  look: RenderLook;
}

/** Realtime is the default: a crisp, clean studio look in seconds (3 s to 6 s at 1600 x 1200 on an M1). Draft is the first path-traced
 *  picture (soft floor shadow) and Standard takes about twice as long as Draft. */
export const DEFAULT_RENDER_SETTINGS: RenderSettings = { quality: 'realtime', size: 1600, aspect: '4:3', background: 'studio', floor: true, look: 'studio' };
export const RENDER_QUALITIES: readonly RenderQuality[] = ['preview', 'realtime', 'draft', 'standard', 'high'];
export const RENDER_SIZES: readonly number[] = [1024, 1600, 2048];

/** The GPU path (Photo preview's WebGPU path tracer, Rayzee, in RenderDialog.tsx): it is a path tracer only, so the CPU raster
 *  qualities Preview and Realtime have no GPU counterpart and map to Standard. Samples per pixel: Draft 8, Standard 16, High 32. */
export type GpuQuality = 'draft' | 'standard' | 'high';
export const GPU_QUALITIES: readonly GpuQuality[] = ['draft', 'standard', 'high'];
export const GPU_SPP: Record<GpuQuality, number> = { draft: 8, standard: 16, high: 32 };
export function gpuQualityOf(q: RenderQuality): GpuQuality {
  return (GPU_QUALITIES as readonly string[]).includes(q) ? (q as GpuQuality) : 'standard';
}
/** Samples per pixel the GPU path traces for a (saved or chosen) quality: 8, 16 or 32. */
export function gpuSamples(q: RenderQuality): number { return GPU_SPP[gpuQualityOf(q)]; }

/** Where the Render dialog keeps its last settings on this device (like Photo preview's `cad.photo.settings`). */
export const RENDER_SETTINGS_KEY = 'cad.render.settings';
/** A saved or typed settings object: each field kept when it is valid, otherwise the default. */
export function sanitizeRenderSettings(raw: unknown): RenderSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof RenderSettings, unknown>>;
  const size = Number(r.size);
  return {
    quality: RENDER_QUALITIES.includes(r.quality as RenderQuality) ? r.quality as RenderQuality : DEFAULT_RENDER_SETTINGS.quality,
    size: RENDER_SIZES.includes(size) ? size : DEFAULT_RENDER_SETTINGS.size,
    aspect: r.aspect === 'view' ? 'view' : DEFAULT_RENDER_SETTINGS.aspect,
    background: r.background === 'transparent' ? 'transparent' : DEFAULT_RENDER_SETTINGS.background,
    floor: typeof r.floor === 'boolean' ? r.floor : DEFAULT_RENDER_SETTINGS.floor,
    look: parseLook(r.look),
  };
}
/** The Render dialog's last settings on this device; the defaults when none are stored or storage is unavailable. */
export function loadRenderSettings(storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): RenderSettings {
  try { return sanitizeRenderSettings(JSON.parse(storage?.getItem(RENDER_SETTINGS_KEY) ?? 'null')); } catch { return { ...DEFAULT_RENDER_SETTINGS }; }
}
export function saveRenderSettings(s: RenderSettings, storage: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  try { storage?.setItem(RENDER_SETTINGS_KEY, JSON.stringify(sanitizeRenderSettings(s))); } catch { /* private window: the setting lasts this session only */ }
}
/** The browser's cap on the long side: Jolteon needs about 95 bytes a pixel (200 MB at 1600 x 1200), all in one wasm memory. */
export const MAX_RENDER_SIZE = 2048;
/** Above this many triangles the dialog warns that the render will be slow and use a lot of memory. */
export const TRIANGLE_WARN = 300_000;

/** How each quality renders. Preview is Jolteon's raster engine ("fast": no path tracing, so no soft contact shadow and flat metal) without the
 *  floor, a quick look in seconds; its floor reflections showed blocky artefacts, so the floor is part of the level, not a setting.
 *  Realtime is Jolteon's raster-plus-ray-traced engine (screen-space reflections and lighting, cascade shadows, 8 temporal samples): a softer
 *  studio look than Preview, without the floor (its shadow-catcher floor showed dark noisy blotches there too).
 *  Draft path traces 4 samples with the cheaper "fast" denoiser; Standard 12 and High 32 with the a-trous denoiser and the floor.
 *  tileMargin is the extra pixels traced round each tile when the path-traced qualities are split across a pool of workers: the denoiser's
 *  reach (the 3x3 firefly clamp plus the filter passes: 3x3 steps 1,2,4,8 reach 16 px -> 20; 5x5 steps 1..16 reach 63 px -> 64), so the
 *  inside of each tile matches the whole-frame render. null: no tiling (the raster engines' screen-space passes would seam). */
export const QUALITY_MODE: Record<RenderQuality, { engine: 'fast' | 'realtime' | 'pt'; spp: number; taa: number; denoise: 'fast' | 'atrous' | 'off'; floor: boolean; tileMargin: number | null }> = {
  preview: { engine: 'fast', spp: 1, taa: 1, denoise: 'atrous', floor: false, tileMargin: null },
  realtime: { engine: 'realtime', spp: 1, taa: 8, denoise: 'off', floor: false, tileMargin: null },
  draft: { engine: 'pt', spp: 4, taa: 1, denoise: 'fast', floor: true, tileMargin: 20 },
  standard: { engine: 'pt', spp: 12, taa: 1, denoise: 'atrous', floor: true, tileMargin: 64 },
  high: { engine: 'pt', spp: 32, taa: 1, denoise: 'atrous', floor: true, tileMargin: 64 },
};

/** Samples per pixel of each quality (1 for Preview, which does not path trace). */
export function sppFor(q: RenderQuality): number {
  return QUALITY_MODE[q].spp;
}

/** Whether the floor is drawn: the setting, except that Preview and Realtime never have one. */
export const floorOn = (s: Pick<RenderSettings, 'quality' | 'floor'>): boolean => s.floor && QUALITY_MODE[s.quality].floor;

/** Width and height of the image: `size` on the long side (capped at MAX_RENDER_SIZE), 4:3 landscape or the view's own shape. Even numbers. */
export function renderResolution(s: Pick<RenderSettings, 'size' | 'aspect'>, view?: { width: number; height: number }): { width: number; height: number } {
  const long = Math.max(64, Math.min(MAX_RENDER_SIZE, Math.round(s.size) || DEFAULT_RENDER_SETTINGS.size));
  const vw = view && view.width > 0 && view.height > 0 ? view.width : 4, vh = view && view.width > 0 && view.height > 0 ? view.height : 3;
  const [rw, rh] = s.aspect === 'view' ? [vw, vh] : [4, 3];
  const even = (n: number) => Math.max(16, 2 * Math.round(n / 2));
  return rw >= rh ? { width: even(long), height: even((long * rh) / rw) } : { width: even((long * rw) / rh), height: even(long) };
}

/** Seconds at 1600 x 1200, coupling-sample sample, Apple M1 laptop, one core, the app's scene (floor on for path-traced qualities).
 *  Measured 2026-12-15 with the vendored opt-level 3 wasm in Node, on a quiet machine (load average 3 to 8): Preview 0.8 to 1.3 s,
 *  Realtime 2.7 to 4.7 s, Draft 6.6 s, Standard 17.3 s, High 31.2 s; earlier numbers (3 to 5 times higher) were taken on a loaded Mac.
 *  busy is quiet x about 1.8 to 2: the same modes were seen at 2 to 2.5 times those times with other heavy jobs running. */
export const MEASURED_SECONDS: Record<RenderQuality, { quiet: number; busy: number }> = {
  preview: { quiet: 1, busy: 2 },
  realtime: { quiet: 3, busy: 6 },
  draft: { quiet: 7, busy: 13 },
  standard: { quiet: 17, busy: 30 },
  high: { quiet: 32, busy: 55 },
};

/** The time range the dialog shows, in seconds: the quiet and the busy measurements (one core) scaled by the pixels and, for the tiled
 *  path-traced qualities in a pool of `workers` workers, divided by the pool's effective speed-up (the workers, less about a fifth for
 *  the tile margins and start-up). A guide, not a promise: it depends on the computer and on the part. */
export function estimateRange(s: RenderSettings, view?: { width: number; height: number }, workers = 1): { low: number; high: number } {
  const { width, height } = renderResolution(s, view);
  const px = (width * height) / (1600 * 1200), m = MEASURED_SECONDS[s.quality];
  const pooled = workers >= 2 && QUALITY_MODE[s.quality].tileMargin !== null ? workers / 1.25 : 1;
  return { low: Math.max(1, Math.round((px * m.quiet) / pooled)), high: Math.max(1, Math.round((px * m.busy) / pooled)) };
}

/** The camera as the viewport has it, in part coordinates (millimetres): where it is, what it looks at, which axis is up, its vertical field of view. */
export interface RenderView {
  pos: [number, number, number];
  target: [number, number, number];
  up: 'y' | 'z';
  fov?: number;
  /** the view is orthographic: Jolteon's camera is perspective only, so the dialog says the render will be in perspective */
  ortho?: boolean;
  /** the viewport camera's zoom (the orthographic view is a perspective camera at 1 degree seen through it); the GPU path uses it to match the view */
  zoom?: number;
}

/** Bounding box of the part in millimetres (part coordinates). */
export interface RenderBox { min: [number, number, number]; max: [number, number, number] }

/** The part is scaled so that its box diagonal is this long (metres) in the scene: the floor, the light and the exposure were tuned at this
 *  size (the coupling-sample sample), and a picture does not show scale. */
export const SCENE_DIAGONAL_M = 0.18;
/** The name the GLB is loaded under (jolteon_session_load) and that the script refers to. */
export const PART_ALIAS = 'part';

const f = (n: number, d = 3) => (Number.isFinite(n) ? Number(n.toFixed(d)) : 0).toString();

/** Azimuth and elevation (degrees) of the view direction in Jolteon's frame (Z up; az 0 looks from -Y, +az turns anticlockwise about Z).
 *  The part goes into the scene as the GLB carries it, which is part coordinates (Z up); with a Y-up view the script turns it so that the
 *  view's up is the scene's up, and the direction turns with it. */
export function viewAngles(v: RenderView): { az: number; el: number } {
  let d = [v.pos[0] - v.target[0], v.pos[1] - v.target[1], v.pos[2] - v.target[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  if (!(len > 1e-9)) return { az: 45, el: 30 };
  d = d.map((x) => x / len);
  if (v.up === 'y') d = [d[0], -d[2], d[1]];   // rot(90, 0, 0): part +Y becomes scene +Z
  const el = (Math.asin(Math.max(-1, Math.min(1, d[2]))) * 180) / Math.PI;
  const az = Math.abs(d[0]) < 1e-9 && Math.abs(d[1]) < 1e-9 ? 0 : (Math.atan2(d[0], -d[1]) * 180) / Math.PI;
  return { az, el };
}

/** The parts of the scene script shared by the whole-frame render and every tile: the model, floor and light lines, the output camera and
 *  the settings' mode. `cam` is the camera for the whole picture (the output's aspect, the part framed to FRAME_FILL). */
interface SceneParts {
  out: { width: number; height: number };
  mode: (typeof QUALITY_MODE)[RenderQuality];
  scale: number;
  az: number;
  fov: number;
  floor: boolean;
  cam: { pos: V3; target: V3 };
  header: string[];
}
function sceneParts(s: RenderSettings, view: RenderView, box: RenderBox, viewPx?: { width: number; height: number }, points?: ArrayLike<number>): SceneParts {
  const out = renderResolution(s, viewPx);
  const diag = Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 1000;
  const scale = diag > 1e-9 ? SCENE_DIAGONAL_M / diag : 1;
  let { az, el } = viewAngles(view);
  // a view from below would look at the underside of the floor: with the floor on, the camera stays just above it
  const floor = floorOn(s);
  if (floor) el = Math.max(5, el);
  el = Math.max(-85, Math.min(85, el));
  const fov = Math.max(20, Math.min(60, view.fov ?? 40));
  const toScene = sceneTransform(box, view.up, scale);
  const pts: V3[] = [];
  if (points && points.length >= 3) for (let i = 0; i + 2 < points.length; i += 3) pts.push(toScene([points[i], points[i + 1], points[i + 2]]));
  else for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) pts.push(toScene([x, y, z]));
  const cam = frameCamera(pts, az, el, fov, out.width / out.height, FRAME_FILL);
  const header = [
    `model = ${PART_ALIAS}${view.up === 'y' ? ' | rot(90, 0, 0)' : ''} | scale(${f(scale, 6)}) | place(x=0, y=0, z=0)`,
    ...(floor ? ['floor = plane(0.5) | shadow_catcher(true)'] : []),
    // the key light stays behind and above the part as seen from the camera, whatever the view
    `rig = env("studio_soft", ev=0.0, bg_ev=1.5, bg_blur=1.0) + area_light("key", size=(0.5, 0.5), ev=-2.0, temp=5600) | aim(${PART_ALIAS}, az=${f(az + 180, 2)}, el=70, dist=0.6)`,
  ];
  return { out, mode: QUALITY_MODE[s.quality], scale, az, fov, floor, cam, header };
}
const camAt = (fov: number, pos: V3, target: V3, shift?: [number, number]): string =>
  `cam = camera(fov=${f(fov, 4)},${shift ? ` shift=(${f(shift[0], 6)}, ${f(shift[1], 6)}),` : ''} pos=(${pos.map((v) => f(v, 5)).join(', ')}), target=(${target.map((v) => f(v, 5)).join(', ')}))`;
const renderAt = (s: RenderSettings, mode: SceneParts['mode'], width: number, height: number): string =>
  `render(engine="${mode.engine}", res=(${width}, ${height}), spp=${sppFor(s.quality)}, taa=${mode.taa}, tone="pbr_neutral", denoise="${mode.denoise}", bloom=0, transparent=${s.background === 'transparent'}, strict=false)`;

/** The Jolteon scene script (Jolteon-Pipe) for the settings and the view. The GLB must already be loaded as PART_ALIAS. */
/** `points` (optional, flat xyz in millimetres, part coordinates): vertices of the part to frame by. Without them the box's corners are
 *  used, which frames a round part loosely (the corners of its box stick out past it). */
export function buildRenderScript(s: RenderSettings, view: RenderView, box: RenderBox, viewPx?: { width: number; height: number }, points?: ArrayLike<number>): string {
  const p = sceneParts(s, view, box, viewPx, points);
  const lines = [
    ...p.header,
    camAt(p.fov, p.cam.pos, p.cam.target),
    renderAt(s, p.mode, p.out.width, p.out.height),
  ];
  return lines.join('\n') + '\n';
}

/** One tile of a tiled render: nominal rectangle (x0,y0)-(x1,y1) in the traced picture, drawn from a picture of width x height that also
 *  covers `margin` pixels round it (the denoiser's reach), with its own camera (narrower field of view, lens shift). */
export interface RenderTile { col: number; row: number; x0: number; y0: number; x1: number; y1: number; margin: number; width: number; height: number; script: string }
export interface TilePlan { width: number; height: number; cols: number; rows: number; tiles: RenderTile[] }

/** Grids to try for a pool of `workers`, preferred first: the most tiles that fit, shaped like the picture. */
export function tileGrid(workers: number, aspect: number, width: number, height: number, minTile = 96): { cols: number; rows: number } | null {
  const want = Math.min(8, Math.floor(workers));
  if (want < 2) return null;
  const candidates = aspect >= 1
    ? [[4, 2], [3, 2], [2, 2], [3, 1], [2, 1], [1, 2], [1, 3]]
    : [[2, 4], [2, 3], [2, 2], [1, 3], [1, 2], [2, 1], [3, 1]];
  for (const [cols, rows] of candidates) {
    if (cols * rows <= want && width / cols >= minTile && height / rows >= minTile) return { cols, rows };
  }
  return null;
}

/** Lens shift for a sub-rectangle of the whole frame (see path_cycles' generate_camera_ray: ndc_x = 2 sx - 1 + 2 shift_x, ndc_y = 1 - 2 sy + 2 shift_y).
 *  The tile's rays for its picture of wT x hT pixels covering [xa, xa+wT) x [ya, ya+hT) of the W x H frame equal the whole-frame rays there
 *  when the vertical field of view is scaled to hT/H and the lens shifted so the sub-rectangle is centred. */
export function tileCamera(fovDeg: number, W: number, H: number, xa: number, ya: number, wT: number, hT: number): { fov: number; shift: [number, number] } {
  const t = Math.tan((fovDeg * Math.PI) / 360);
  const fx = wT / W, fy = hT / H, u0 = xa / W, v0 = ya / H;
  const fov = (2 * Math.atan(t * fy) * 180) / Math.PI;
  const shift: [number, number] = [0.5 + (u0 - 0.5) / fx, 0.5 * ((1 - 2 * v0) / fy - 1)];
  return { fov, shift };
}

/** The scripts for a tiled render in a pool of `workers` workers: the path-traced qualities are split into a grid of tiles (QUALITY_MODE's
 *  tileMargin keeps the denoiser's reach inside each tile), each with its own shifted camera. Null when the quality is not tiled (Preview,
 *  Realtime), the pool is a single worker, or the picture is too small to split: the caller then renders the whole frame with
 *  buildRenderScript. The tiles join at the output size with stitchTiles (renderCompose.ts). */
export function planTiles(s: RenderSettings, view: RenderView, box: RenderBox, viewPx: { width: number; height: number } | undefined, points: ArrayLike<number> | undefined, workers: number): TilePlan | null {
  const mode = QUALITY_MODE[s.quality];
  const margin = mode.tileMargin;
  if (margin === null || workers < 2) return null;
  const p = sceneParts(s, view, box, viewPx, points);
  const W = p.out.width, H = p.out.height;
  const grid = tileGrid(workers, W / H, W, H);
  if (!grid) return null;
  const tiles: RenderTile[] = [];
  for (let row = 0; row < grid.rows; row++) for (let col = 0; col < grid.cols; col++) {
    const x0 = Math.round((col * W) / grid.cols), x1 = Math.round(((col + 1) * W) / grid.cols);
    const y0 = Math.round((row * H) / grid.rows), y1 = Math.round(((row + 1) * H) / grid.rows);
    const xa = x0 - margin, ya = y0 - margin, wT = (x1 - x0) + 2 * margin, hT = (y1 - y0) + 2 * margin;
    const c = tileCamera(p.fov, W, H, xa, ya, wT, hT);
    const script = [...p.header, camAt(c.fov, p.cam.pos, p.cam.target, c.shift), renderAt(s, p.mode, wT, hT)].join('\n') + '\n';
    tiles.push({ col, row, x0, y0, x1, y1, margin, width: wT, height: hT, script });
  }
  return { width: W, height: H, cols: grid.cols, rows: grid.rows, tiles };
}

/** How much of the frame the part fills on its limiting side (width or height of its outline on screen). Jolteon's own frame() fits the
 *  bounding sphere, which left a compact part at about a quarter of the picture. */
export const FRAME_FILL = 0.66;

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The part's box in the scene (metres, Z up) after the script's rot / scale / place: centred on x and y, resting on z = 0. */
export function sceneTransform(box: RenderBox, up: 'y' | 'z', scale: number): (p: V3) => V3 {
  const turn = (p: V3): V3 => (up === 'y' ? [p[0], -p[2], p[1]] : p);
  const b = sceneBox(box, up, scale), lo = turn(box.min.map((v) => (v / 1000) * scale) as V3), hi = turn(box.max.map((v) => (v / 1000) * scale) as V3);
  const d: V3 = [b.min[0] - Math.min(lo[0], hi[0]), b.min[1] - Math.min(lo[1], hi[1]), b.min[2] - Math.min(lo[2], hi[2])];
  return (p) => { const q = turn([(p[0] / 1000) * scale, (p[1] / 1000) * scale, (p[2] / 1000) * scale]); return [q[0] + d[0], q[1] + d[1], q[2] + d[2]]; };
}

export function sceneBox(box: RenderBox, up: 'y' | 'z', scale: number): { min: V3; max: V3 } {
  const turn = (p: V3): V3 => (up === 'y' ? [p[0], -p[2], p[1]] : p);   // rot(90, 0, 0)
  const a = turn(box.min.map((v) => (v / 1000) * scale) as V3), b = turn(box.max.map((v) => (v / 1000) * scale) as V3);
  const lo: V3 = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], hi: V3 = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
  const d: V3 = [-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]];
  return { min: [lo[0] + d[0], lo[1] + d[1], lo[2] + d[2]], max: [hi[0] + d[0], hi[1] + d[1], hi[2] + d[2]] };
}

/** Where to put the camera (Jolteon's convention: az 0 looks from -Y, Z up, vertical fov) so that the outline of the points (scene metres) on screen is centred
 *  and fills `fill` of the frame on its limiting side. Perspective, so the distance and the centring are refined a few times. */
export function frameCamera(corners: readonly V3[], azDeg: number, elDeg: number, fovDeg: number, aspect: number, fill: number): { pos: V3; target: V3 } {
  const az = (azDeg * Math.PI) / 180, el = (elDeg * Math.PI) / 180;
  const dir: V3 = [Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)];
  const fwd: V3 = [-dir[0], -dir[1], -dir[2]];
  const right = norm(cross(fwd, Math.abs(fwd[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1])), up = norm(cross(right, fwd));
  const b = { min: [Infinity, Infinity, Infinity] as V3, max: [-Infinity, -Infinity, -Infinity] as V3 };
  for (const c of corners) for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k], c[k]); b.max[k] = Math.max(b.max[k], c[k]); }
  const th = Math.tan((fovDeg * Math.PI) / 360), tw = th * aspect;
  let target: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const radius = Math.max(1e-6, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2);
  let dist = radius / Math.sin(Math.atan(Math.min(th, tw)));
  for (let it = 0; it < 8; it++) {
    const pos: V3 = [target[0] + dir[0] * dist, target[1] + dir[1] * dist, target[2] + dir[2] * dist];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of corners) {
      const r = sub(c, pos), z = Math.max(1e-6, dot(r, fwd));
      const x = dot(r, right) / (z * tw), y = dot(r, up) / (z * th);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    // centre the outline: move the target sideways by the outline's offset (at the target's depth), then scale the distance to the fill
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    target = [target[0] + right[0] * cx * dist * tw + up[0] * cy * dist * th, target[1] + right[1] * cx * dist * tw + up[1] * cy * dist * th, target[2] + right[2] * cx * dist * tw + up[2] * cy * dist * th];
    const extent = Math.max((x1 - x0) / 2, (y1 - y0) / 2);
    dist *= extent / fill;
  }
  return { pos: [target[0] + dir[0] * dist, target[1] + dir[1] * dist, target[2] + dir[2] * dist], target };
}

/** The camera the GPU render uses for a picture whose shape differs from the view (the 4:3 export): the view's direction (from the
 *  part towards the eye) and up axis are kept, and the camera is moved and aimed so the outline of the part (the points, or the box
 *  corners) is centred and fills `fill` of the frame on its limiting side, as the CPU render frames a picture (frameCamera). In part
 *  coordinates (millimetres). The vertical field of view is 45° (the viewport's perspective camera), or 1° for an orthographic view
 *  (the viewport draws orthographic as a 1° perspective camera; the GPU camera takes it through its own 1° setting). */
export function fitStillCamera(view: RenderView, box: RenderBox, aspect: number, points?: ArrayLike<number>, fill = FRAME_FILL): { pos: [number, number, number]; target: [number, number, number] } {
  const eye = sub(view.pos, view.target);
  const dir = Math.hypot(eye[0], eye[1], eye[2]) > 1e-9 ? norm(eye) : norm([1, -1, 1]);
  const fwd: V3 = [-dir[0], -dir[1], -dir[2]];
  const worldUp: V3 = view.up === 'z' ? [0, 0, 1] : [0, 1, 0];
  const side = cross(fwd, worldUp);
  const right = Math.hypot(side[0], side[1], side[2]) > 1e-6 ? norm(side) : norm(cross(fwd, [0, 0, 1]));
  const up = norm(cross(right, fwd));
  const corners: V3[] = [];
  if (points && points.length >= 3) for (let i = 0; i + 2 < points.length; i += 3) corners.push([points[i], points[i + 1], points[i + 2]]);
  else for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) corners.push([x, y, z]);
  const fovDeg = view.ortho ? 1 : 45;
  const th = Math.tan((fovDeg * Math.PI) / 360), tw = th * aspect;
  let target: V3 = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  const radius = Math.max(1e-6, Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 2);
  let dist = radius / Math.max(1e-6, Math.sin(Math.atan(Math.min(th, tw))));
  for (let it = 0; it < 8; it++) {
    const pos: V3 = [target[0] + dir[0] * dist, target[1] + dir[1] * dist, target[2] + dir[2] * dist];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of corners) {
      const r = sub(c, pos), z = Math.max(1e-6, dot(r, fwd));
      const x = dot(r, right) / (z * tw), y = dot(r, up) / (z * th);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    target = [target[0] + right[0] * cx * dist * tw + up[0] * cy * dist * th, target[1] + right[1] * cx * dist * tw + up[1] * cy * dist * th, target[2] + right[2] * cx * dist * tw + up[2] * cy * dist * th];
    const extent = Math.max((x1 - x0) / 2, (y1 - y0) / 2);
    dist *= extent / fill;
  }
  return { pos: [target[0] + dir[0] * dist, target[1] + dir[1] * dist, target[2] + dir[2] * dist], target };
}

/** Bounding box of a set of mesh bodies (flat xyz triangle positions, millimetres); null when there is nothing. */
export function boxOf(bodies: readonly { positions: ArrayLike<number> }[]): RenderBox | null {
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const b of bodies) {
    const p = b.positions;
    for (let i = 0; i + 2 < p.length; i += 3) for (let k = 0; k < 3; k++) { const v = p[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  }
  return min[0] <= max[0] ? { min, max } : null;
}
