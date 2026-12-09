// Opt-in "Studio render": a soft contact shadow under the part and screen-space ambient occlusion (GTAO), on top of the normal
// real-time draw. It is meant to be cheap to switch on and free to leave on:
//  - the contact shadow does not depend on the camera, so it is baked into a small texture when the part changes and then
//    costs one transparent quad per frame, moving or not;
//  - the AO depends on the camera, so it is only computed on a still view (the viewport drops it while the camera moves and
//    brings it back after a short idle) and is cached while the camera and the part stay as they are;
//  - nothing here changes the lights or the render state of the body material (no shadow maps, no shader recompiles when the
//    mode flips between moving and still).
import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** Frame-time policy: a quality frame (AO recomputed) over `budgetMs` first halves the AO resolution, the next one turns Studio render off. */
export interface StudioBudget { budgetMs: number; }
export const DEFAULT_BUDGET_MS = 32;

/** Neutral light backdrop of the Studio look (top, bottom). */
export const STUDIO_BG = { top: '#d9dbe0', bottom: '#b9bcc3' } as const;

/** Environment light on glossy parts: a little more than the plain studio preset. */
export const STUDIO_ENV_BOOST = 1.3;

const SHADOW_RES = 512;

const MUL_FRAG = /* glsl */ `
uniform sampler2D tAO; uniform float strength; varying vec2 vUv;
void main() { float ao = texture2D(tAO, vUv).r; gl_FragColor = vec4(vec3(mix(1.0, ao, strength)), 1.0); }`;
const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const HEIGHT_VERT = /* glsl */ `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// alpha = how close this surface is to the ground (1 at the ground, 0 at `reach` above it); depth test keeps the lowest surface
const HEIGHT_FRAG = /* glsl */ `uniform float strength; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, pow(1.0 - gl_FragCoord.z, 1.6) * strength); }`;
const BLUR_FRAG = /* glsl */ `
uniform sampler2D tMap; uniform vec2 dir; varying vec2 vUv;
void main() {
  vec4 s = vec4(0.0); float wsum = 0.0;
  for (int i = -6; i <= 6; i++) { float w = exp(-float(i * i) / 18.0); s += texture2D(tMap, vUv + dir * float(i)) * w; wsum += w; }
  gl_FragColor = s / wsum;
}`;

/** finish() is a no-op in some browsers; reading one pixel back forces the GPU to complete the queued work, so a timing around it is real. */
export function syncGpu(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  gl.finish();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}

export class StudioRender {
  private ao: GTAOPass | null = null;
  private aoSize = '';
  private aoScale = 1;
  private aoKey = '';
  private quad: FullScreenQuad | null = null;
  private mulMat: THREE.ShaderMaterial | null = null;
  readonly shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0x000000, toneMapped: false }));
  private shadowKey = '';
  private rtA: THREE.WebGLRenderTarget | null = null;
  private rtB: THREE.WebGLRenderTarget | null = null;
  private heightMat: THREE.ShaderMaterial | null = null;
  private blurMat: THREE.ShaderMaterial | null = null;
  private blurQuad: FullScreenQuad | null = null;
  private strikes = 0;
  /** true once AO has been compiled and drawn once: that frame is the shader-compile warm-up and is not timed */
  private warm = false;
  /** milliseconds of the last frame that recomputed AO (null: none yet) */
  lastAoMs: number | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly budget: StudioBudget = { budgetMs: DEFAULT_BUDGET_MS }) {
    this.shadow.renderOrder = -5;
    this.shadow.userData.pickable = false;
    this.shadow.raycast = () => { /* a shadow is never picked */ };
    this.shadow.visible = false;
    this.scene.add(this.shadow);
  }

  /** The contact shadow is baked from the part's silhouette seen from below, blurred; it only changes when the part does. */
  bakeShadow(body: THREE.Object3D | null, box: { min: number[]; max: number[] } | null, up: 'y' | 'z', key: string): void {
    if (!body || !box) { this.shadow.visible = false; return; }
    const k = key + '|' + up;
    if (k === this.shadowKey) { this.shadow.visible = true; return; }
    this.shadowKey = k;
    const h = up === 'z' ? 2 : 1, a = 0, b = up === 'z' ? 1 : 2;
    const ext = Math.max(box.max[a] - box.min[a], box.max[b] - box.min[b], box.max[h] - box.min[h], 1);
    const half = ext * 1.6;                                  // the shadow plane covers the part with generous soft margins
    const cA = (box.min[a] + box.max[a]) / 2, cB = (box.min[b] + box.max[b]) / 2;
    const reach = Math.max(box.max[h] - box.min[h], ext * 0.4);   // surfaces higher than this above the ground cast nothing
    const up3 = new THREE.Vector3(); up3.setComponent(h, 1);
    const side = new THREE.Vector3(); side.setComponent(a, 1);
    const centre = new THREE.Vector3(); centre.setComponent(a, cA); centre.setComponent(b, cB); centre.setComponent(h, box.min[h]);

    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0, reach);
    cam.up.copy(side);
    cam.position.copy(centre);
    cam.lookAt(centre.clone().add(up3));                     // from the ground, looking up through the part
    cam.updateMatrixWorld(true);

    this.rtA ??= new THREE.WebGLRenderTarget(SHADOW_RES, SHADOW_RES, { depthBuffer: true });
    this.rtB ??= new THREE.WebGLRenderTarget(SHADOW_RES, SHADOW_RES, { depthBuffer: false });
    this.heightMat ??= new THREE.ShaderMaterial({ vertexShader: HEIGHT_VERT, fragmentShader: HEIGHT_FRAG, uniforms: { strength: { value: 0.9 } }, side: THREE.DoubleSide, blending: THREE.NoBlending });
    this.blurMat ??= new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: BLUR_FRAG, uniforms: { tMap: { value: null }, dir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false });
    this.blurQuad ??= new FullScreenQuad(this.blurMat);

    const r = this.renderer;
    const prevTarget = r.getRenderTarget(), prevAuto = r.autoClear, prevBg = this.scene.background, prevEnv = this.scene.environment, prevOv = this.scene.overrideMaterial;
    const prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
    const vis = new Map<THREE.Object3D, boolean>();
    for (const c of this.scene.children) { vis.set(c, c.visible); c.visible = c === body; }
    this.scene.background = null; this.scene.environment = null; this.scene.overrideMaterial = this.heightMat;
    r.autoClear = true; r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.rtA); r.render(this.scene, cam);
    this.scene.overrideMaterial = prevOv;
    for (const [c, v] of vis) c.visible = v;
    this.scene.background = prevBg; this.scene.environment = prevEnv;
    // two blur passes (horizontal, vertical), twice: a wide, smooth falloff
    const px = 1 / SHADOW_RES, spread = [1.4, 2.6];
    let src = this.rtA, dst = this.rtB;
    for (const s of spread) for (const d of [[px * s, 0], [0, px * s]]) {
      (this.blurMat.uniforms.tMap as { value: THREE.Texture }).value = src.texture;
      (this.blurMat.uniforms.dir as { value: THREE.Vector2 }).value.set(d[0], d[1]);
      r.setRenderTarget(dst); r.clear(); this.blurQuad.render(r);
      [src, dst] = [dst, src];
    }
    r.setRenderTarget(prevTarget); r.autoClear = prevAuto; r.setClearColor(prevClear, prevAlpha);

    const m = this.shadow.material as THREE.MeshBasicMaterial;
    m.map = src.texture; m.needsUpdate = true;
    this.shadow.scale.set(half * 2, half * 2, 1);
    this.shadow.position.copy(centre).addScaledVector(up3, -ext * 0.0005);   // a hair under the part's lowest point
    this.shadow.quaternion.copy(cam.quaternion);
    this.shadow.updateMatrixWorld(true);
    this.shadow.visible = true;
  }

  setShadowVisible(v: boolean): void { this.shadow.visible = v && this.shadowKey !== ''; }

  /**
   * Draw ambient occlusion over what is already on the screen: multiplies the picture by the occlusion factor. Returns the
   * milliseconds this frame took when AO was recomputed (waited on with finish()), else null (cached).
   * `epoch` changes whenever the part or its look changes; with the same camera and size the last result is reused.
   */
  drawAo(body: THREE.Object3D, camera: THREE.Camera, epoch: number, since?: number): number | null {
    const r = this.renderer;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    // above pixel ratio 2 the AO is computed at the ratio-2 size: it is smooth and denoised, and full resolution there costs about twice as much
    const eff = Math.min(this.aoScale, r.getPixelRatio() > 2 ? 2 / r.getPixelRatio() : 1);
    const w = Math.max(1, Math.round(size.x * eff)), h = Math.max(1, Math.round(size.y * eff));
    const sz = w + 'x' + h;
    camera.updateMatrixWorld();
    const key = [epoch, sz, ...camera.matrixWorld.elements, ...camera.projectionMatrix.elements].join(',');
    let ms: number | null = null;
    if (!this.ao || this.aoSize !== sz) {
      if (this.ao) this.ao.setSize(w, h);
      else {
        this.ao = new GTAOPass(this.scene, camera, w, h);
        this.ao.output = GTAOPass.OUTPUT.Off;
        this.ao.updateGtaoMaterial({ radius: 0.25, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
        this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 12 });
        this.mulMat = new THREE.ShaderMaterial({
          vertexShader: QUAD_VERT, fragmentShader: MUL_FRAG, uniforms: { tAO: { value: null }, strength: { value: 0.85 } },
          depthTest: false, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true,
        });
        this.quad = new FullScreenQuad(this.mulMat);
      }
      this.aoSize = sz; this.aoKey = '';
      this.warm = false;   // the first frame at a new size reallocates the AO targets: a one-off, not judged
    }
    const ao = this.ao!;
    ao.camera = camera;
    // the ground radius of the AO follows the part's size: world units, so scale from the camera distance to the part
    const bs = new THREE.Box3().setFromObject(body).getBoundingSphere(new THREE.Sphere());
    ao.updateGtaoMaterial({ radius: Math.max(bs.radius * 0.09, 1e-3) });
    if (key !== this.aoKey) {
      const t0 = since ?? performance.now();
      const prevTarget = r.getRenderTarget(), prevAuto = r.autoClear, prevBg = this.scene.background;
      const prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
      // only the body is seen by the AO (lines, glass, helpers, previews and the shadow quad are not)
      const vis = new Map<THREE.Object3D, boolean>();
      for (const c of this.scene.children) { vis.set(c, c.visible); if (c !== body) c.visible = false; }
      this.scene.background = null;
      ao.render(r, null as never, null as never, 0, false);
      for (const [c, v] of vis) c.visible = v;
      this.scene.background = prevBg;
      r.setRenderTarget(prevTarget); r.autoClear = prevAuto; r.setClearColor(prevClear, prevAlpha);
      this.aoKey = key;
      (this.mulMat!.uniforms.tAO as { value: THREE.Texture }).value = ao.pdRenderTarget.texture;
      this.blitAo(r);
      syncGpu(r.getContext());
      ms = performance.now() - t0;
      this.lastAoMs = ms;
      this.judge(ms);
    } else this.blitAo(r);
    return ms;
  }

  private blitAo(r: THREE.WebGLRenderer): void {
    const prevAuto = r.autoClear, prevTarget = r.getRenderTarget();
    r.setRenderTarget(null); r.autoClear = false;
    this.quad!.render(r);
    r.autoClear = prevAuto; r.setRenderTarget(prevTarget);
  }

  /** Frame-time budget: the first (warm-up, shader compile) frame is not judged; then over budget once = half resolution, twice = off. */
  private judge(ms: number): void {
    if (!this.warm) { this.warm = true; return; }
    if (ms <= this.budget.budgetMs) { this.strikes = 0; return; }
    this.strikes++;
    if (this.strikes === 1 && this.renderer.getPixelRatio() > 2) { this.hiResBlocked = true; this.strikes = 0; console.warn(`[studio render] still frame took ${ms.toFixed(1)} ms at pixel ratio ${this.renderer.getPixelRatio()} (budget ${this.budget.budgetMs} ms): staying at pixel ratio 2`); return; }
    if (this.strikes === 1 && this.aoScale > 0.5) { this.aoScale = 0.5; this.aoKey = ''; console.warn(`[studio render] AO frame took ${ms.toFixed(1)} ms (budget ${this.budget.budgetMs} ms): halving AO resolution`); }
    else this.overBudget = true;
    if (this.overBudget) console.warn(`[studio render] AO frame took ${ms.toFixed(1)} ms (budget ${this.budget.budgetMs} ms): Studio render turned off for this session`);
  }
  /** the next AO frame is not judged (the first one at a new canvas size allocates buffers once) */
  skipJudge(): void { this.warm = false; }
  /** true once a quality frame went over budget (AO resolution halved, or off): the viewport then also drops the extra pixel ratio */
  get degraded(): boolean { return this.hiResBlocked || this.aoScale < 1 || this.overBudget; }
  /** a quality frame at pixel ratio above 2 went over budget: stills stay at 2 from now on */
  hiResBlocked = false;
  /** set when the frame budget was exceeded for good: the viewport then stays on the plain path */
  overBudget = false;

  dispose(): void {
    this.scene.remove(this.shadow);
    this.shadow.geometry.dispose(); (this.shadow.material as THREE.Material).dispose();
    this.ao?.dispose(); this.mulMat?.dispose(); this.quad?.dispose();
    this.rtA?.dispose(); this.rtB?.dispose(); this.heightMat?.dispose(); this.blurMat?.dispose(); this.blurQuad?.dispose();
  }
}
