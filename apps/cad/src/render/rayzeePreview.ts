// RT preview (prototype): a WebGPU path-traced look at the current view while it is still.
//
// Rayzee (three/webgpu + oidn-webgpu) path traces the visible bodies from the viewport camera, OIDN denoises the accumulation, and the
// picture is drawn over the viewport on a 2D canvas. The moment the camera or the model changes, the overlay is hidden and the normal
// viewport shows again; a snapshot renders again once the view has been still for a moment.
// Nothing here changes the viewport's own WebGL renderer: this is an overlay, off unless the RT preview toggle is on.

import { openHeadless, configureAssets } from 'rayzee';
import { NeutralToneMapping } from 'three';
import { encodePng } from './pngEncode';
import { webgpuAvailable } from './gpuSupport';
import { lensSettings, type Lens } from './depthOfField';
import { DARK_ENV_FILE, type RenderLook } from './renderLook';

export interface PreviewCamera { pos: [number, number, number]; target: [number, number, number]; zoom: number; ortho: boolean }

export interface PreviewSnapshot {
  /** The visible bodies as the Render command writes them: GLB, metres, Y up (meshToGlb). */
  glb: Uint8Array;
  /** The viewport camera (part coordinates, millimetres). */
  camera: PreviewCamera;
  /** The viewport's up axis (which axis of the part coordinates is up). */
  up: 'y' | 'z';
  /** Preview resolution in pixels (the canvas is stretched over the viewport by CSS). */
  width: number;
  height: number;
  /** The viewport's safe-inset shift of the picture's centre (right, down), in preview pixels (see Viewport.applyViewOffset). */
  offset: [number, number];
  /** World Y of the model's lowest point (metres, GLB space): the shadow catcher stands there. */
  groundY: number;
  /** Changes when the model changes: a new value reloads the GLB into Rayzee. */
  modelKey: string;
  /** Samples per pixel to accumulate (checkpoints up to it); default 16. */
  samples?: number;
  /** A quick look while settings change: the last checkpoint reports progress, never done. */
  interim?: boolean;
  /** Denoise and draw only the finished frame (a video frame). */
  finalOnly?: boolean;
  /** The environment turned about the up axis, degrees: a turntable's lights stay put against the camera. */
  envRotation?: number;
  /** Exposure multiplier (1 is neutral; 2^EV). */
  exposure?: number;
  /** Environment light strength (default 1). */
  envIntensity?: number;
  /** Blur of the backdrop, 0..1 (default 0.6). */
  backdropBlur?: number;
  /** Shadow-catching floor under the part (default on). */
  floorShadow?: boolean;
  /** The environment's lower half laid on a floor (metres). */
  groundProjection?: { level: number; height: number; radius: number };
  /** Transparent backdrop instead of the studio backdrop: the frame (and the PNG) keeps its alpha channel. */
  transparent?: boolean;
  /** Depth of field; absent renders everything sharp. */
  lens?: Lens;
  /** HDR environment URL; default the bundled studio light (or the Dark studio environment when `look` is 'dark'). */
  environment?: string;
  /** The look: 'studio' (default) or 'dark' (Dark studio's own backdrop and light; the part's colours are kept). */
  look?: RenderLook;
}

/** What the preview is doing: nothing shown, loading the model or starting to trace, a denoised frame on the way to `target`
 *  samples, or the finished picture at `spp` samples (green when done). */
export type PreviewStatus = { phase: 'idle' } | { phase: 'loading' } | { phase: 'progress'; spp: number; target: number } | { phase: 'done'; spp: number };

const base = (): string => (typeof document !== 'undefined' ? document.baseURI : 'http://localhost/');
const assetUrl = (p: string): string => new URL(p, base()).href;
/** The studio environment bundled with the app (generated from packages/viewport/src/studioEnv.ts): the default light and blurred backdrop. */
const STUDIO_ENV = (): string => assetUrl('rayzee/studio_env.hdr');

/** Kernel coordinates (millimetres, Z up) to the GLB's glTF space (metres, Y up): (x, y, z) -> (x, z, -y) / 1000, as meshToGlb writes it. */
const g = (p: readonly number[]): [number, number, number] => [p[0] / 1000, p[2] / 1000, -p[1] / 1000];

/** Accumulation checkpoints (samples per pixel): OIDN runs and the picture is refreshed at each. 32 is the default end: OIDN at
 *  32 spp on the display-resolution canvas is clean, and more samples at HiDPI sizes would take too long for a preview. */
const CHECKPOINTS = [1, 2, 4, 8, 16, 32];

/** The viewport camera's vertical field of view in degrees: the viewport camera is a perspective camera, fov 45; its "orthographic" mode is
 *  the same camera at fov 1 moved back; camera.zoom scales either. */
function viewFov(c: PreviewCamera): number {
  const fov = c.ortho ? 1 : 45;
  return (2 * Math.atan(Math.tan((fov * Math.PI) / 360) / Math.max(1e-6, c.zoom || 1)) * 180) / Math.PI;
}

export class RayzeePreview {
  private app: import('rayzee').RayzeeApp | null = null;
  private readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  /** Called as the preview starts tracing, finishes a frame and hides (the host draws the status and the controls). */
  onStatus: ((s: PreviewStatus) => void) | null = null;
  private gen = 0;
  private modelKey = '';
  private envUrl = '';
  /** The last frame drawn on the canvas, kept as pixels so Save PNG need not read the canvas back (no GPU stall). */
  private lastFrame: ImageData | null = null;
  private objectUrl = '';
  private disposed = false;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;display:none';
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'width:100%;height:100%;display:block';
    this.root.append(this.canvas);
    host.appendChild(this.root);
  }

  /** Whether this browser offers WebGPU (an adapter) — asked before any GPU memory is allocated. */
  static async supported(): Promise<boolean> {
    return webgpuAvailable();
  }

  /** Create the Rayzee app (headless: it renders to buffers, this class draws them) and load the studio environment. */
  async start(width: number, height: number): Promise<boolean> {
    if (this.app) return true;
    if (!(await RayzeePreview.supported())) return false;
    configureAssets({ oidnWeightsBaseUrl: assetUrl('rayzee/oidn/') });
    // The studio environment (generated from the viewport's studio light) lights the part and shows as a soft blurred backdrop.
    this.app = await openHeadless({ width, height, hostMemoryGB: 16, settings: { showBackground: true, backgroundBlurriness: 0.6 } });
    // the viewport's film curve (Neutral: colours kept, highlights rolled off) instead of Rayzee's default AgX, which lifts shadows and desaturates
    const r = (this.app as unknown as { renderer?: { toneMapping: number } }).renderer;
    if (r) r.toneMapping = NeutralToneMapping;
    await this.app.loadEnvironment(STUDIO_ENV());
    this.envUrl = STUDIO_ENV();
    const dm = this.app.denoisingManager;
    if (dm && !dm.finalDenoise) dm.applyOIDNEnabled?.(true);
    dm?._syncGBufferStages?.();
    return true;
  }

  /** Hide the overlay and stop the running accumulation loop; the viewport shows underneath again. */
  invalidate(): void {
    this.gen++;
    this.root.style.display = 'none';
    this.lastFrame = null;
    this.onStatus?.({ phase: 'idle' });
  }

  /** Stop the running accumulation (or model load) but keep the picture on screen: the next render starts over. */
  cancel(): void { this.gen++; }

  /** The picture on screen, to be put back later: a video draws its frames over it. */
  keepFrame(): () => void {
    const f = this.lastFrame;
    return () => { if (f && !this.disposed) this.draw(f); };
  }

  /** Setting a canvas's size clears it, so it takes a picture's size only when that picture is drawn: the last one stays up till then. */
  private draw(frame: ImageData): void {
    if (this.canvas.width !== frame.width || this.canvas.height !== frame.height) { this.canvas.width = frame.width; this.canvas.height = frame.height; }
    this.lastFrame = frame;
    this.root.style.display = 'block';
    this.canvas.getContext('2d')?.putImageData(frame, 0, 0);
  }

  /** The picture on screen as PNG bytes (encoded off the main thread); null before a frame has been drawn. */
  async framePng(): Promise<Uint8Array | null> {
    const f = this.lastFrame;
    return f ? encodePng(f) : null;
  }

  /** Render a snapshot: load the GLB if the model changed, set the camera, accumulate through the checkpoints (OIDN + refresh at each)
   *  until done, superseded or disposed. The canvas is the snapshot's display-resolution size; the picture is drawn at every
   *  checkpoint (1, 2, 4... spp), so it softens in and sharpens as it settles. */
  async render(s: PreviewSnapshot): Promise<void> {
    const app = this.app;
    if (!app || this.disposed) return;
    const my = ++this.gen;
    this.root.style.display = 'block';
    app.setCanvasSize(s.width, s.height);

    this.onStatus?.({ phase: 'loading' });
    if (s.modelKey !== this.modelKey) {
      const url = URL.createObjectURL(new Blob([s.glb as unknown as BlobPart], { type: 'model/gltf-binary' }));
      await app.loadModel(url);
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = url;
      this.modelKey = s.modelKey;
      if (this.gen !== my || this.disposed) return;
    }

    const envUrl = s.environment ?? (s.look === 'dark' ? assetUrl(DARK_ENV_FILE) : STUDIO_ENV());
    if (envUrl !== this.envUrl) {
      await app.loadEnvironment(envUrl);
      this.envUrl = envUrl;
      if (this.gen !== my || this.disposed) return;
    }

    app.settings?.setMany({
      enableGroundCatcher: s.floorShadow !== false, groundCatcherHeight: s.groundY,
      groundProjectionEnabled: !!s.groundProjection,
      ...(s.groundProjection ? { groundProjectionLevel: s.groundProjection.level, groundProjectionHeight: s.groundProjection.height, groundProjectionRadius: s.groundProjection.radius } : {}),
      exposure: s.exposure ?? 1, environmentIntensity: s.envIntensity ?? 1, backgroundBlurriness: s.backdropBlur ?? 0.6,
      transparentBackground: !!s.transparent, environmentRotation: s.envRotation ?? 0,
      ...lensSettings(s.lens),
    }, { silent: true });
    const cam = app.cameraManager?.camera ?? app.camera;
    if (!cam) return;
    const c = s.camera, upV = g(s.up === 'z' ? [0, 0, 1] : [0, 1, 0]), pos = g(c.pos), target = g(c.target);
    cam.up.set(upV[0], upV[1], upV[2]);
    cam.position.set(pos[0], pos[1], pos[2]);
    cam.fov = viewFov(c);
    cam.aspect = s.width / s.height;
    cam.updateProjectionMatrix();
    cam.setViewOffset(s.width, s.height, -s.offset[0], -s.offset[1], s.width, s.height);   // the viewport's safe-inset shift, as applyViewOffset does
    cam.lookAt(target[0], target[1], target[2]);
    cam.updateMatrixWorld(true);
    app.cameraManager?.controls?.target.set(target[0], target[1], target[2]);

    const sppEnd = Math.max(1, Math.round(s.samples ?? 16));
    const steps = s.finalOnly ? [] : CHECKPOINTS.filter((n) => n < sppEnd);
    steps.push(sppEnd);
    let done = 0;
    for (const n of steps) {
      if (this.gen !== my || this.disposed) return;
      await app.renderFrames(n - done, { reset: done === 0 });
      done = n;
      if (this.gen !== my || this.disposed) return;
      await app.runFinalDenoise();
      if (this.gen !== my || this.disposed) return;
      const f = await app.renderToBuffer({ source: 'display', colorSpace: 'srgb', preserveAlpha: !!s.transparent });
      if (this.gen !== my || this.disposed) return;
      const px = new Uint8ClampedArray(f.width * f.height * 4);
      px.set(f.data.subarray(0, px.length));
      const frame = new ImageData(px, f.width, f.height);
      this.draw(frame);
      if (!s.interim && n >= sppEnd) this.onStatus?.({ phase: 'done', spp: n });
      else this.onStatus?.({ phase: 'progress', spp: n, target: sppEnd });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.gen++;
    try { this.app?.dispose(); } catch { /* already gone */ }
    this.app = null;
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.root.remove();
  }
}
