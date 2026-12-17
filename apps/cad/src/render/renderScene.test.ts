import { describe, expect, it } from 'vitest';
import { boxOf, buildRenderScript, fitStillCamera, FRAME_FILL, GPU_QUALITIES, GPU_SPP, gpuQualityOf, gpuSamples, planTiles, QUALITY_MODE, RENDER_QUALITIES, sceneBox, sceneTransform, tileCamera, tileGrid, type RenderBox, DEFAULT_RENDER_SETTINGS, estimateRange, loadRenderSettings, MAX_RENDER_SIZE, renderResolution, RENDER_SETTINGS_KEY, saveRenderSettings, sppFor, viewAngles, type RenderView } from './renderScene';

const box = { min: [0, 0, 0] as [number, number, number], max: [120, 90, 60] as [number, number, number] };
const iso: RenderView = { pos: [100, -100, 100], target: [0, 0, 0], up: 'z' };

describe('render settings', () => {
  it('Realtime is the default quality; Preview, Realtime, Draft, Standard, High are the choices', () => {
    expect(DEFAULT_RENDER_SETTINGS.quality).toBe('realtime');
    expect(RENDER_QUALITIES).toEqual(['preview', 'realtime', 'draft', 'standard', 'high']);
  });
  it('quality is samples per pixel: Draft 4, Standard 12, High 32; Preview and Realtime do not path trace', () => {
    expect([sppFor('draft'), sppFor('standard'), sppFor('high')]).toEqual([4, 12, 32]);
    expect(RENDER_QUALITIES[0]).toBe('preview');
    expect(RENDER_QUALITIES).toEqual(['preview', 'realtime', 'draft', 'standard', 'high']);
    expect(QUALITY_MODE.preview.engine).toBe('fast');
    expect(QUALITY_MODE.realtime).toMatchObject({ engine: 'realtime', taa: 8, floor: false });
    expect(QUALITY_MODE.draft.floor).toBe(true);
  });
  it('render settings round-trip through device storage and bad values fall back to the defaults', () => {
    const map = new Map<string, string>();
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } };
    expect(loadRenderSettings(storage)).toEqual(DEFAULT_RENDER_SETTINGS);
    const s = { quality: 'high' as const, size: 2048, aspect: 'view' as const, background: 'transparent' as const, floor: false, look: 'dark' as const };
    saveRenderSettings(s, storage);
    expect(map.has(RENDER_SETTINGS_KEY)).toBe(true);
    expect(loadRenderSettings(storage)).toEqual(s);
    map.set(RENDER_SETTINGS_KEY, JSON.stringify({ quality: 'nope', size: 999, aspect: 'x', background: 'x', floor: 'x' }));
    expect(loadRenderSettings(storage)).toEqual(DEFAULT_RENDER_SETTINGS);
    map.set(RENDER_SETTINGS_KEY, '{bad');
    expect(loadRenderSettings(storage)).toEqual(DEFAULT_RENDER_SETTINGS);
  });
  it('size is the long side: 4:3 landscape, or the shape of the view (portrait too); capped at 2048', () => {
    expect(renderResolution({ size: 1600, aspect: '4:3' })).toEqual({ width: 1600, height: 1200 });
    expect(renderResolution({ size: 1024, aspect: 'view' }, { width: 1920, height: 1080 })).toEqual({ width: 1024, height: 576 });
    expect(renderResolution({ size: 1024, aspect: 'view' }, { width: 600, height: 900 })).toEqual({ width: 682, height: 1024 });
    expect(renderResolution({ size: 8192, aspect: '4:3' }).width).toBe(MAX_RENDER_SIZE);
  });
  it('estimates a range from the measured times on an M1 laptop, quiet to busy, at 1600 x 1200; more samples or pixels take longer', () => {
    const std = estimateRange({ ...DEFAULT_RENDER_SETTINGS, quality: 'standard' }), draft = estimateRange({ ...DEFAULT_RENDER_SETTINGS, quality: 'draft' }), high = estimateRange({ ...DEFAULT_RENDER_SETTINGS, quality: 'high' });
    const preview = estimateRange({ ...DEFAULT_RENDER_SETTINGS, quality: 'preview' });
    const realtime = estimateRange({ ...DEFAULT_RENDER_SETTINGS, quality: 'realtime' });
    expect([preview.low, preview.high]).toEqual([1, 2]);
    expect([realtime.low, realtime.high]).toEqual([3, 6]);
    expect([draft.low, draft.high]).toEqual([7, 13]);
    expect([std.low, std.high]).toEqual([17, 30]);
    expect([high.low, high.high]).toEqual([32, 55]);
    expect(estimateRange({ ...DEFAULT_RENDER_SETTINGS, quality: 'preview', size: 1024 }).low).toBe(1);
    expect(std.low).toBeLessThan(std.high);
    expect(draft.low).toBeLessThan(std.low);
    expect(high.low).toBeGreaterThan(std.low);
    expect(estimateRange({ ...DEFAULT_RENDER_SETTINGS, quality: 'standard', size: 2048 }).low).toBeGreaterThan(std.low);
  });
});

describe('view angles in the scene (Z up, az 0 looks from -Y)', () => {
  it('reads azimuth and elevation from a Z-up view', () => {
    const a = viewAngles(iso);
    expect(a.az).toBeCloseTo(45, 6);
    expect(a.el).toBeCloseTo(35.264, 2);
    expect(viewAngles({ pos: [0, -10, 0], target: [0, 0, 0], up: 'z' })).toEqual({ az: 0, el: 0 });
  });
  it('turns a Y-up view so that the view\'s up is the scene\'s up', () => {
    // looking from +Z of the part with Y up is looking from the front (scene -Y), level
    const a = viewAngles({ pos: [0, 0, 50], target: [0, 0, 0], up: 'y' });
    expect(a.az).toBeCloseTo(0, 6);
    expect(a.el).toBeCloseTo(0, 6);
    expect(viewAngles({ pos: [0, 50, 0], target: [0, 0, 0], up: 'y' }).el).toBeCloseTo(90, 6);
  });
});

/** The camera line of a script: field of view, azimuth and elevation of the camera seen from its target (Jolteon's convention). */
function camOf(script: string): { fov: number; az: number; el: number; pos: number[]; target: number[] } {
  const m = /camera\(fov=([\d.]+), pos=\(([^)]*)\), target=\(([^)]*)\)\)/.exec(script)!;
  const pos = m[2].split(',').map(Number), target = m[3].split(',').map(Number);
  const d = pos.map((v, i) => v - target[i]), l = Math.hypot(d[0], d[1], d[2]);
  return { fov: Number(m[1]), az: (Math.atan2(d[0], -d[1]) * 180) / Math.PI, el: (Math.asin(d[2] / l) * 180) / Math.PI, pos, target };
}

/** Fraction of the frame the box's outline covers on its limiting side, and the outline's centre (NDC), for a camera. */
function coverage(b: { min: number[]; max: number[] }, pos: number[], target: number[], fov: number, aspect: number, points?: number[][]) {
  const f = norm3(target.map((v, i) => v - pos[i])), r = norm3(cross3(f, [0, 0, 1])), u = cross3(r, f);
  const th = Math.tan((fov * Math.PI) / 360), tw = th * aspect;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const pts: number[][] = points ?? [];
  if (!points) for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) pts.push([x, y, z]);
  for (const [x, y, z] of pts) {
    const q = [x - pos[0], y - pos[1], z - pos[2]], zz = dot3(q, f);
    const px = dot3(q, r) / (zz * tw), py = dot3(q, u) / (zz * th);
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  return { fill: Math.max((x1 - x0) / 2, (y1 - y0) / 2), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
const dot3 = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]); return a.map((v) => v / l); };

describe('framing', () => {
  const views: Array<[string, RenderBox]> = [
    ['compact', { min: [0, 0, 0], max: [120, 90, 60] }],
    ['thin plate', { min: [0, 0, 0], max: [200, 150, 3] }],
    ['tall part', { min: [0, 0, 0], max: [20, 20, 300] }],
    ['small part', { min: [-2, -2, 0], max: [2, 2, 1.5] }],
  ];
  for (const [name, b] of views) it(`a ${name} fills about two thirds of the frame on its limiting side, centred`, () => {
    for (const v of [iso, { pos: [0, -100, 30] as [number, number, number], target: [0, 0, 0] as [number, number, number], up: 'z' as const }]) {
      const s = buildRenderScript(DEFAULT_RENDER_SETTINGS, v, b);
      const c = camOf(s), scale = Number(/scale\(([\d.]+)\)/.exec(s)![1]);
      const sb = sceneBox(b, 'z', scale);
      const cov = coverage(sb, c.pos, c.target, c.fov, 4 / 3);
      expect(cov.fill).toBeGreaterThan(FRAME_FILL - 0.02);
      expect(cov.fill).toBeLessThan(FRAME_FILL + 0.02);
      expect(Math.abs(cov.cx)).toBeLessThan(0.02);
      expect(Math.abs(cov.cy)).toBeLessThan(0.02);
    }
  });
  it('frames a round part by its vertices, not by the corners of its box (which stick out past it)', () => {
    // a disc 100 mm across and 20 mm thick, as points round its two rims
    const pts: number[] = [];
    for (let i = 0; i < 64; i++) { const a = (i / 64) * 2 * Math.PI; pts.push(50 * Math.cos(a), 50 * Math.sin(a), 0, 50 * Math.cos(a), 50 * Math.sin(a), 20); }
    const b: RenderBox = { min: [-50, -50, 0], max: [50, 50, 20] };
    const s = buildRenderScript(DEFAULT_RENDER_SETTINGS, iso, b, undefined, pts);
    const c = camOf(s), scale = Number(/scale\(([\d.]+)\)/.exec(s)![1]);
    const to = sceneTransform(b, 'z', scale);
    const scenePts = [];
    for (let i = 0; i < pts.length; i += 3) scenePts.push(to([pts[i], pts[i + 1], pts[i + 2]]));
    const cov = coverage({ min: [0, 0, 0], max: [0, 0, 0] }, c.pos, c.target, c.fov, 4 / 3, scenePts);
    expect(cov.fill).toBeGreaterThan(FRAME_FILL - 0.02);
    expect(cov.fill).toBeLessThan(FRAME_FILL + 0.02);
    // by the box corners alone the disc would come out smaller
    const byBox = camOf(buildRenderScript(DEFAULT_RENDER_SETTINGS, iso, b));
    expect(coverage({ min: [0, 0, 0], max: [0, 0, 0] }, byBox.pos, byBox.target, byBox.fov, 4 / 3, scenePts).fill).toBeLessThan(FRAME_FILL - 0.05);
  });
  it('places the box centred on x and y, resting on z = 0; a Y-up box is turned upright', () => {
    expect(sceneBox({ min: [0, 0, 0], max: [100, 50, 20] }, 'z', 1)).toEqual({ min: [-0.05, -0.025, 0], max: [0.05, 0.025, 0.02] });
    const t = sceneBox({ min: [0, 0, 0], max: [10, 300, 20] }, 'y', 1);
    expect(t.max[2] - t.min[2]).toBeCloseTo(0.3, 9);
  });
});

describe('the scene script', () => {
  it('is the tuned look: scaled part on a shadow-catcher floor, studio env plus key light, path traced and denoised', () => {
    const s = buildRenderScript({ ...DEFAULT_RENDER_SETTINGS, quality: 'standard' }, iso, box);
    expect(s).toMatch(/^model = part \| scale\(1\.1\d+\) \| place\(x=0, y=0, z=0\)$/m);   // 0.18 m / 0.156 m diagonal
    expect(s).toContain('floor = plane(0.5) | shadow_catcher(true)');
    expect(s).toContain('env("studio_soft", ev=0.0, bg_ev=1.5, bg_blur=1.0) + area_light("key", size=(0.5, 0.5), ev=-2.0, temp=5600) | aim(part, az=225, el=70, dist=0.6)');
    const c = camOf(s);
    expect(c.fov).toBe(40);
    expect(c.az).toBeCloseTo(45, 1);
    expect(c.el).toBeCloseTo(35.26, 1);
    expect(s).toContain('render(engine="pt", res=(1600, 1200), spp=12, taa=1, tone="pbr_neutral", denoise="atrous", bloom=0, transparent=false, strict=false)');
  });
  it('Preview is the raster engine without the floor, whatever the floor setting; Draft path traces 4 samples with the fast denoiser and the floor', () => {
    const pv = buildRenderScript({ ...DEFAULT_RENDER_SETTINGS, quality: 'preview', floor: true }, iso, { min: [0, 0, 0], max: [10, 10, 10] });
    expect(pv).toContain('render(engine="fast", res=(1600, 1200), spp=1,');
    expect(pv).not.toContain('plane(');
    const dr = buildRenderScript({ ...DEFAULT_RENDER_SETTINGS, quality: 'draft' }, iso, { min: [0, 0, 0], max: [10, 10, 10] });
    expect(dr).toContain('engine="pt", res=(1600, 1200), spp=4, taa=1, tone="pbr_neutral", denoise="fast"');
    expect(dr).toContain('floor = plane(0.5) | shadow_catcher(true)');
  });
  it('Realtime uses the realtime engine with 8 temporal samples and no floor, whatever the floor setting', () => {
    const rt = buildRenderScript({ ...DEFAULT_RENDER_SETTINGS, quality: 'realtime', floor: true }, iso, { min: [0, 0, 0], max: [10, 10, 10] });
    expect(rt).toContain('render(engine="realtime", res=(1600, 1200), spp=1, taa=8,');
    expect(rt).not.toContain('plane(');
  });
  it('follows the settings: no floor, transparent, high quality, 2048 in the view\'s shape', () => {
    const s = buildRenderScript({ quality: 'high', size: 2048, aspect: 'view', background: 'transparent', floor: false, look: 'studio' }, iso, box, { width: 1000, height: 500 });
    expect(s).not.toContain('floor');
    expect(s).toContain('res=(2048, 1024), spp=32');
    expect(s).toContain('transparent=true');
  });
  it('turns a Y-up part upright, uses the view\'s field of view, and keeps a camera from below above the floor', () => {
    const draft = { ...DEFAULT_RENDER_SETTINGS, quality: 'draft' as const };   // the floor belongs to the path-traced qualities (Realtime is the default and has none)
    const s = buildRenderScript(draft, { pos: [0, -100, 0.0001], target: [0, 0, 0], up: 'y', fov: 45 }, box);
    expect(s).toMatch(/^model = part \| rot\(90, 0, 0\) \| scale/m);
    expect(camOf(s).fov).toBe(45);
    expect(camOf(s).el).toBeCloseTo(5, 2);
    expect(camOf(buildRenderScript({ ...draft, floor: false }, { pos: [0, -100, 0], target: [0, 0, 0], up: 'y' }, box)).el).toBeCloseTo(-85, 2);
  });
  it('tileCamera makes the rays of a sub-rectangle equal to the whole-frame rays there (vertical field of view and lens shift only)', () => {
    const W = 1600, H = 1200, F = 40;
    const half_h = Math.tan((F * Math.PI) / 360), half_w = half_h * (W / H);
    // a 2 x 4 grid's tile at row 1, col 2 with the 20 px denoiser margin of Draft
    const x0 = 800, x1 = 1200, y0 = 300, y1 = 600, m = 20;
    const xa = x0 - m, ya = y0 - m, wT = x1 - x0 + 2 * m, hT = y1 - y0 + 2 * m;
    const c = tileCamera(F, W, H, xa, ya, wT, hT);
    const th = Math.tan((c.fov * Math.PI) / 360), tw = th * (wT / hT);
    for (const [px, py] of [[0, 0], [m, m], [33.3, 121.7], [wT - 1, hT - 1]]) {
      const tx = (2 * (px + 0.5) / wT - 1 + 2 * c.shift[0]) * tw;
      const fx = (2 * ((xa + px + 0.5) / W) - 1) * half_w;
      const ty = (1 - 2 * (py + 0.5) / hT + 2 * c.shift[1]) * th;
      const fy = (1 - 2 * ((ya + py + 0.5) / H)) * half_h;
      expect(tx).toBeCloseTo(fx, 9);
      expect(ty).toBeCloseTo(fy, 9);
    }
  });
  it('tileGrid fills a pool of workers without going over it, shaped like the picture', () => {
    expect(tileGrid(1, 4 / 3, 1600, 1200)).toBeNull();
    expect(tileGrid(2, 4 / 3, 1600, 1200)).toEqual({ cols: 2, rows: 1 });
    expect(tileGrid(4, 4 / 3, 1600, 1200)).toEqual({ cols: 2, rows: 2 });
    expect(tileGrid(7, 4 / 3, 1600, 1200)).toEqual({ cols: 3, rows: 2 });
    expect(tileGrid(8, 4 / 3, 1600, 1200)).toEqual({ cols: 4, rows: 2 });
    expect(tileGrid(8, 3 / 4, 1200, 1600)).toEqual({ cols: 2, rows: 4 });
    expect(tileGrid(8, 4 / 3, 120, 90)).toBeNull();   // tiles would be under 96 px
  });
  it('planTiles splits the path-traced qualities into shifted-camera tiles with their denoiser margin; Preview, Realtime and one worker do not tile', () => {
    const vp = { width: 800, height: 600 };
    const draft = { ...DEFAULT_RENDER_SETTINGS, quality: 'draft' as const };
    expect(planTiles({ ...draft, quality: 'preview' }, iso, box, vp, undefined, 8)).toBeNull();
    expect(planTiles({ ...draft, quality: 'realtime' }, iso, box, vp, undefined, 8)).toBeNull();
    expect(planTiles(draft, iso, box, vp, undefined, 1)).toBeNull();
    const plan = planTiles(draft, iso, box, vp, undefined, 7)!;
    expect([plan.width, plan.height, plan.cols, plan.rows]).toEqual([1600, 1200, 3, 2]);
    expect(plan.tiles.length).toBe(6);
    for (const t of plan.tiles) {
      expect(t.x1 - t.x0).toBeGreaterThanOrEqual(500);
      expect(t.width).toBe(t.x1 - t.x0 + 2 * 20);
      expect(t.height).toBe(t.y1 - t.y0 + 2 * 20);
      expect(t.script).toContain(`render(engine="pt", res=(${t.width}, ${t.height}), spp=4, taa=1, tone="pbr_neutral", denoise="fast"`);
      expect(t.script).toMatch(/cam = camera\(fov=[\d.]+, shift=\(-?[\d.]+, -?[\d.]+\), pos=\(/);
      expect(t.script).toContain('floor = plane(0.5) | shadow_catcher(true)');
    }
    // the tiles cover the whole frame once each
    for (let y = 0; y < 1200; y += 37) for (let x = 0; x < 1600; x += 41) expect(plan.tiles.filter((t) => x >= t.x0 && x < t.x1 && y >= t.y0 && y < t.y1).length).toBe(1);
    // Standard (a-trous) needs the wider margin
    const std = planTiles({ ...draft, quality: 'standard' }, iso, box, vp, undefined, 4)!;
    expect(std.tiles[0].margin).toBe(64);
    expect(std.tiles[0].width).toBe(800 + 128);
  });
  it('estimateRange shortens the path-traced ranges in a pool of workers, and leaves Preview and Realtime alone', () => {
    const s = { ...DEFAULT_RENDER_SETTINGS, quality: 'draft' as const };
    expect(estimateRange(s, undefined, 7)).toEqual({ low: 1, high: 2 });
    expect(estimateRange({ ...s, quality: 'standard' }, undefined, 4)).toEqual({ low: 5, high: 9 });
    expect(estimateRange({ ...s, quality: 'preview' }, undefined, 7)).toEqual({ low: 1, high: 2 });
    expect(estimateRange({ ...s, quality: 'realtime' }, undefined, 7)).toEqual({ low: 3, high: 6 });
  });
  it('box of mesh bodies', () => {
    expect(boxOf([{ positions: [1, 2, 3, -1, 5, 0] }, { positions: [] }])).toEqual({ min: [-1, 2, 0], max: [1, 5, 3] });
    expect(boxOf([])).toBeNull();
  });
});

describe('the GPU path (WebGPU path tracer in the Render dialog)', () => {
  it('offers Draft 8, Standard 16 and High 32 samples per pixel; the CPU-only Preview and Realtime map to Standard', () => {
    expect(GPU_QUALITIES).toEqual(['draft', 'standard', 'high']);
    expect(GPU_SPP).toEqual({ draft: 8, standard: 16, high: 32 });
    expect(GPU_QUALITIES.map(gpuSamples)).toEqual([8, 16, 32]);
    expect(gpuQualityOf('preview')).toBe('standard');
    expect(gpuQualityOf('realtime')).toBe('standard');
    expect(gpuQualityOf('draft')).toBe('draft');
    expect(gpuQualityOf('high')).toBe('high');
  });
  it('fitStillCamera keeps the view direction and frames the part centred to FRAME_FILL on its limiting side', () => {
    for (const b of [{ min: [0, 0, 0], max: [120, 90, 60] }, { min: [-20, -30, 0], max: [200, 60, 300] }] as RenderBox[]) {
      const c = fitStillCamera(iso, b, 4 / 3);
      const d0 = norm3(iso.pos.map((v, i) => v - iso.target[i])), d1 = norm3(c.pos.map((v, i) => v - c.target[i]));
      for (let i = 0; i < 3; i++) expect(d1[i]).toBeCloseTo(d0[i], 9);
      const cov = coverage(b, c.pos, c.target, 45, 4 / 3);
      expect(cov.fill).toBeGreaterThan(FRAME_FILL - 0.02);
      expect(cov.fill).toBeLessThan(FRAME_FILL + 0.02);
      expect(Math.abs(cov.cx)).toBeLessThan(0.02);
      expect(Math.abs(cov.cy)).toBeLessThan(0.02);
    }
  });
  it('fitStillCamera frames a Y-up view with its own up axis, and an orthographic view as the 1-degree camera the viewport uses', () => {
    const b: RenderBox = { min: [0, 0, 0], max: [100, 60, 20] };
    const yv: RenderView = { pos: [50, 100, 3], target: [50, 0, 3], up: 'y' };
    const c = fitStillCamera(yv, b, 4 / 3);
    // looking from +Y of the part with Y up: the 100 mm X extent is horizontal, 20 mm Z is vertical; direction kept
    const d = norm3(c.pos.map((v, i) => v - c.target[i]));
    expect(d[1]).toBeCloseTo(1, 9);
    // orthographic view: a 1-degree camera placed much farther back than the 45-degree one
    const pert = fitStillCamera(iso, b, 4 / 3), orth = fitStillCamera({ ...iso, ortho: true }, b, 4 / 3);
    const dist = (c: { pos: number[]; target: number[] }) => Math.hypot(...c.pos.map((v, i) => v - c.target[i]));
    expect(dist(orth)).toBeGreaterThan(dist(pert) * 20);
    const cov = coverage(b, orth.pos, orth.target, 1, 4 / 3);
    expect(cov.fill).toBeGreaterThan(FRAME_FILL - 0.02);
    expect(cov.fill).toBeLessThan(FRAME_FILL + 0.02);
  });
});
