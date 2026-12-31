// Photo preview: a WebGPU path-traced still of the current view, drawn over the viewport. The View ribbon command (and the command search)
// switches it on and off; while it is on, a small bar over the viewport carries the status, the sample count, Save PNG and Close, and the
// left "Rendering properties" panel (RenderPanel.tsx) has the look settings (samples, exposure, environment, backdrop, floor shadow).
// Moving or resizing the viewport turns it off (press the command again for the new view). A change of the model or of what the view shows
// (hidden parts and bodies, exploded view, pose, look texture) hides the overlay and renders again once it has been unchanged for IDLE_MS.
// A change of a look setting keeps the last picture and traces a quick low-sample frame while adjusting, then the full picture once the
// settings have been still for SETTLE_MS. Needs WebGPU; the viewport's own renderer is untouched (see rayzeePreview.ts).
import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { insetShift } from '@kit/viewport';
import { Icon } from '@kit/ui';
import { app, asmState, bodyRowsFor, controller, lookStore, motionState, platform, pluginJointValues, renderMeshNow, store } from '../appContext';
import { splitBodies } from '../bodies';
import { fileStem } from '../exportFiles';
import { t } from '../i18n';
import { effectiveAppearance } from '../look';
import { appearanceOfMaterial } from '../materials';
import { library as onlineLibrary, online } from '../onlineRuntime';
import { viewportContentRev } from '../startContent';
import { meshesOf } from '../meshes/meshDoc';
import { refRenderBodies } from '../meshes/meshExport';
import { useSignals } from '../useSignals';
import { renderInputOf } from './renderInput';
import { focusDepth } from './depthOfField';
import { pickedPart } from './partLook';
import { ClipError } from '../motion/exportClip';
import { videoSize } from './video';
import { filmVideo } from './filmVideo';
import { groundScene } from './ground';
import { PHOTO_SPP, ownEnv, photoPart, photoPreviewOn, photoSettings, previewScale, setPhotoPreview, setPhotoSettings, videoProgress, videoRequest, type PhotoSpp } from './photoSettings';
import { RayzeePreview, type PreviewStatus } from './rayzeePreview';
import { withPartTexture, withPreviewTextures } from './previewTextures';
import { applyPartAppearance, viewFaceLooks } from './viewLooks';

const sppText: Record<PhotoSpp, string> = { 8: 'photo.spp.fast', 16: 'photo.spp.standard', 32: 'photo.spp.high' };

/** Rendered as the first child of the viewport host: nothing while off; while on, the overlay and its control bar. */
export function PhotoPreview(p: { host: { current: HTMLDivElement | null }; matColour: boolean }): JSX.Element | null {
  useSignals(() => { photoPreviewOn.value; photoSettings.value; videoProgress.value; ownEnv.value; });
  const on = photoPreviewOn.value;
  const resolution = photoSettings.value.resolution;
  const [status, setStatus] = useState<PreviewStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const previewRef = useRef<RayzeePreview | null>(null);
  const matColourRef = useRef(p.matColour);   // "Use material colour", read by the tick outside render
  matColourRef.current = p.matColour;
  useEffect(() => {
    if (!on) return;
    const hostEl = p.host.current, vp = app.viewport;
    if (!hostEl || !vp) return;
    const preview = new RayzeePreview(hostEl);
    previewRef.current = preview;
    setStatus(null);
    // while the preview is up a click only aims it: it sets the focus and picks the part whose look the panel edits, and selects nothing
    // What is in focus: the clicked point, else the surface at the middle of the view (found once: the view does not move while it is on)
    let clicked: [number, number, number] | null = null, centre: [number, number, number] | null | undefined;
    vp.setPickIntercept((face, point) => { clicked = point ?? clicked; photoPart.value = pickedPart(bodyRowsFor(false), face); }, { faces: true });
    let stopped = false, timer = 0, running = false;
    let lastView = '', contentKey = '', lookKey = '', targetSig = '', fullSig = '', quickSig = '';
    let lastChangeAt = 0, lastContentAt = 0;
    let pendingKind: 'content' | 'settings' = 'content';
    const IDLE_MS = 300, QUICK_MS = 120, SETTLE_MS = 650, QUICK_SPP = 2;
    const middleOfView = () => { const r = hostEl.getBoundingClientRect(), s = insetShift(vp.safeInsetsNow()); return vp.surfaceAt(r.left + r.width / 2 + s.x, r.top + r.height / 2 + s.y); };
    preview.onStatus = (s) => { if (!stopped) setStatus(s.phase === 'idle' ? null : s); };
    void (async () => {
      const cw = hostEl.clientWidth || 800, ch = hostEl.clientHeight || 600;
      // Display: draw at the screen's own pixels (sharp text on a HiDPI screen; up to 9 megapixels); Fast: long side at most 2400 px
      const k = previewScale(cw, ch, resolution, window.devicePixelRatio || 1);
      const even = (n: number) => Math.max(64, 2 * Math.round(n / 2));
      const pw = even(cw * k), ph = even(ch * k);
      let ok = false;
      try { ok = await preview.start(pw, ph); } catch { ok = false; }
      if (stopped) return;
      if (!ok) { setPhotoPreview(false); store.notify(t('photo.noWebgpu'), 'warn'); return; }
      let filming = false;
      const tick = async () => {
        if (stopped || filming) return;
        const cam = vp.cameraState(), up = vp.getUpAxis(), shift = insetShift(vp.safeInsetsNow());
        // the view the preview was asked for: camera, up axis, safe-inset shift and viewport size. Once it changed, the preview is done:
        // turn it off rather than trace a view the user did not ask for (press the command again for the new view)
        const viewKey = JSON.stringify([cam, up, shift, hostEl.clientWidth, hostEl.clientHeight]);
        if (viewKey !== lastView) {
          if (lastView) { preview.invalidate(); setPhotoPreview(false); return; }
          lastView = viewKey;
        }
        const now = performance.now();
        const d = controller.document();
        const rows = bodyRowsFor(false);
        const pose = motionState.pose.value;
        // what the view shows besides the kernel's body: hidden bodies (document), features hidden view-only (the tree's eye), hidden
        // components, exploded view and motion pose
        const shownKey = JSON.stringify([lookStore.hidden.value, asmState.hidden.value, asmState.explode.value, rows.filter((r) => r.hidden).map((r) => r.key), pose ? [...pose.entries()] : null, pluginJointValues.value, online.value.enabled]);
        // the looks the viewport draws: the part appearance under each body's own look, and the part's texture for bodies without their own
        const partApp = effectiveAppearance(lookStore.look.value, d?.name || 'part', appearanceOfMaterial((d as { material?: string } | null)?.material), matColourRef.current);
        const txRows = applyPartAppearance(withPartTexture(rows, partApp.texture), partApp);
        const texKey = txRows.filter((r) => !r.hidden && r.look.texture).map((r) => `${r.name}:${r.look.texture!.id}:${r.look.texture!.scale ?? ''}:${r.look.texture!.relief ?? ''}:${r.look.texture!.detile ?? ''}`).join('|');
        const rawDoc = d as { appearance?: unknown; faceAppearance?: unknown } | null;
        const looksKey = JSON.stringify([partApp, matColourRef.current, rawDoc?.appearance ?? null, rawDoc?.faceAppearance ?? null, controller.importedLook()?.faces ?? null]);
        const st = photoSettings.value;
        const sceneEnv = lookStore.look.value.environment;
        const dark = st.look === 'dark';
        const envId = !dark && st.env === 'scene' && sceneEnv ? sceneEnv.id : '';
        // the content key: a new value reloads the GLB into Rayzee (the view it is drawn from is fixed: viewKey above)
        // the bodies as the viewport draws them now (hidden parts and bodies dropped, exploded / posed components moved) with their looks,
        // the reference meshes (SketchUp, STL, OBJ, GLB, 3MF) with their materials, and the environment
        const scene = async () => {
          const faceLooks = viewFaceLooks(d!, txRows, controller.importedLook()?.faces);
          const bodies = splitBodies(renderMeshNow(d!), txRows, d!.name || fileStem(d!.name), true, faceLooks);
          const textured = [...await withPreviewTextures(bodies, txRows, onlineLibrary), ...refRenderBodies(meshesOf(d!))];
          // the scene's environment (Display > Appearance) when chosen; the bundled studio when there is none or it cannot be fetched
          let environment: string | undefined;
          if (envId) { try { environment = (await onlineLibrary.hdri(envId)) ?? undefined; } catch { /* studio */ } }
          if (!dark && st.env === 'file') environment = ownEnv.value?.url;
          const { bodies: standing, ...ground } = groundScene(textured, up, st.ground);
          return { textured: standing, environment, ground };
        };
        if (videoRequest.value && d) {
          filming = true;
          if (running) preview.cancel();
          const putBack = fullSig ? preview.keepFrame() : null;   // the finished still, if it is what is on screen
          const unwatch = videoRequest.subscribe((r) => { if (!r) preview.cancel(); });   // Cancel drops the frame being traced
          try {
            const [vw, vh] = videoSize(cw, ch, videoRequest.value.long);
            await filmVideo(videoRequest.value, {
              preview, scene, cam, up, width: vw, height: vh, name: d.name || 'part', settings: st, modelKey: contentKey,
              focusAt: clicked ?? middleOfView(), motion: motionState, save: (n, data, mime) => platform.saveFile(n, data, mime),
              cancelled: () => stopped || !videoRequest.value,
            });
          } catch (e) {
            if (!(e instanceof ClipError && e.code === 'cancelled')) store.notify(e instanceof ClipError && e.code === 'noFrames' ? t('rprops.video.noFrames') : t('rprops.video.failed', { why: e instanceof Error ? e.message : String(e) }), 'error');
          } finally {
            unwatch();
            videoRequest.value = null; videoProgress.value = null; filming = false;
            // the canvas holds the last video frame. The still comes back as it was; one that was not finished is traced over that
            // frame (not invalidated: that would show the plain CAD view until it was done)
            if (putBack) { putBack(); preview.onStatus?.({ phase: 'done', spp: st.spp }); } else { fullSig = ''; quickSig = ''; }
          }
          return;
        }
        const newContent = `${viewportContentRev.value}:${st.ground === 'white' || st.ground === 'dark' ? st.ground : ''}:${d?.name ?? ''}:${shownKey}:${texKey}:${looksKey}`;
        const focus = st.dof ? focusDepth(cam, clicked ?? (centre === undefined ? (centre = middleOfView()) : centre)) : 0;
        const newLook = JSON.stringify([st.spp, st.exposureEv, st.envIntensity, st.backdropBlur, st.ground, envId, st.env === 'file' && ownEnv.value?.url, st.look, st.dof && st.dofBlur, focus]);
        const sig = `${viewKey}|${newContent}|${newLook}`;
        if (newContent !== contentKey) {
          // first tick, or the model / what the view shows changed: hide the overlay and render the full picture once it has been still
          contentKey = newContent; lookKey = newLook; targetSig = sig; pendingKind = 'content';
          lastContentAt = lastChangeAt = now; fullSig = ''; quickSig = '';
          if (running) preview.cancel();
          preview.invalidate();
          return;
        }
        if (newLook !== lookKey) {
          // a look setting changed: keep the last picture on screen; a quick 2-sample frame follows after a short pause, then the full
          // picture once the settings have stopped changing
          lookKey = newLook; targetSig = sig; pendingKind = 'settings';
          lastChangeAt = now; fullSig = ''; quickSig = '';
          if (running) preview.cancel();
          preview.onStatus?.({ phase: 'loading' });
          return;
        }
        if (running || fullSig === sig) return;
        if (!d) return;
        const targetSpp = st.spp;
        const quick = targetSpp > QUICK_SPP;
        let samples: number, interim: boolean;
        if (pendingKind === 'settings') {
          if (quick && quickSig !== sig) {
            if (now - lastChangeAt < QUICK_MS) return;
            samples = QUICK_SPP; interim = true;
          } else {
            const wait = quick ? SETTLE_MS : QUICK_MS;
            if (now - lastChangeAt < wait) return;
            samples = targetSpp; interim = false;
          }
        } else {
          if (now - lastContentAt < IDLE_MS) return;
          samples = targetSpp; interim = false;
        }
        const my = sig;
        running = true;
        try {
          const { textured, environment, ground } = await scene();
          if (stopped || targetSig !== my) return;
          const input = renderInputOf(textured, cam, up, { width: cw, height: ch }, d.name || 'part');
          if (!input) return;
          const offset: [number, number] = [(shift.x * pw) / Math.max(1, cw), (shift.y * ph) / Math.max(1, ch)];
          await preview.render({
            glb: input.glb, camera: cam, up, width: pw, height: ph, offset, groundY: input.box.min[2] / 1000,
            modelKey: contentKey, samples, interim, look: st.look,
            exposure: 2 ** st.exposureEv, envIntensity: st.envIntensity, backdropBlur: st.backdropBlur, ...ground,
            ...(st.dof ? { lens: { blur: st.dofBlur, focusMm: focus } } : {}),
            ...(environment ? { environment } : {}),
          });
          if (stopped || targetSig !== my) return;
          if (interim) quickSig = my; else fullSig = my;
        } catch { /* the normal viewport stays */ } finally { running = false; }
      };
      timer = window.setInterval(() => { void tick(); }, 200);
      void tick();
    })();
    return () => { stopped = true; window.clearInterval(timer); previewRef.current = null; preview.dispose(); vp.setPickIntercept(null); };
  }, [on, resolution]);
  if (!on) return null;
  const s = photoSettings.value;
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      // let the button show "Saving…" before anything heavy happens (the encode itself runs in a worker)
      await new Promise<void>((res) => requestAnimationFrame(() => setTimeout(res, 0)));
      const png = await previewRef.current?.framePng();
      if (png) await platform.saveFile(`${controller.document()?.name || 'part'}-photo.png`, png, 'image/png');
    } finally { setSaving(false); }
  };
  const film = videoProgress.value;
  const done = status?.phase === 'done' && !film;   // a traced video frame is not the finished picture
  // the same wording at every step ("2 samples", "32 samples"), in a fixed-width cell, so the bar does not change size while it renders
  const sppNow = status?.phase === 'progress' || status?.phase === 'done' ? status.spp : 0;
  const countText = film ? t(`rprops.video.${film.phase}`, { n: Math.min(film.of, film.done + 1), of: film.of }) : sppNow === 0 ? '' : sppNow === 1 ? t('photo.oneSample') : t('photo.done', { spp: sppNow });
  return (
    <div class="photo-bar" data-testid="photo-preview-bar">
      <span class="photo-bar-title">{t('cmd.photo-preview')}</span>
      <span class="photo-bar-state" role="status" aria-live="polite">
        <span data-testid="photo-indicator" data-state={done ? 'ready' : 'busy'} class={'photo-ind ' + (done ? 'ready' : 'busy')} title={done ? t('photo.ready') : t('photo.working')}>{done ? <Icon name="check" size={12} /> : null}</span>
        <span class={'photo-bar-count' + (film ? ' wide' : '')} data-testid="photo-status">{countText}</span>
      </span>
      <label class="photo-bar-quality">
        <span>{t('photo.quality')}</span>
        <select data-testid="photo-spp" aria-label={t('photo.quality')} value={String(s.spp)} onChange={(e) => setPhotoSettings({ spp: Number((e.currentTarget as HTMLSelectElement).value) as PhotoSpp })}>
          {PHOTO_SPP.map((n) => <option key={n} value={String(n)}>{t(sppText[n])}</option>)}
        </select>
      </label>
      <button type="button" data-testid="photo-save" disabled={!done || saving} class="btn primary photo-bar-save" title={done ? undefined : t('photo.saveWhy')} onClick={() => void save()}>{saving ? t('photo.saving') : t('photo.save')}</button>
      <button type="button" class="btn" data-testid="photo-close" onClick={() => setPhotoPreview(false)}>{t('photo.close')}</button>
    </div>
  );
}
