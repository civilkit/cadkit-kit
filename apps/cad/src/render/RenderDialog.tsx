// The Render dialog: settings, then a path-traced still of the part from the current view, then Save PNG.
// Two engines behind the same dialog: the GPU path (Rayzee over WebGPU — the engine and look of Photo preview) when this browser
// offers WebGPU, and the CPU path (Jolteon wasm in a pool of workers) when it does not, or if the GPU renderer cannot start.
import { useEffect, useRef, useState } from 'preact/hooks';
import { CheckField, Icon, Note, SegField, Warn } from '@kit/ui';
import { t } from '../i18n';
import { HelpButton } from '../HelpButton';
import { startRender, type RenderWorker } from './renderClient';
import { JOLTEON_WASM_MB, jolteonCached, markJolteonFetched } from './jolteonAsset';
import type { RenderInput } from './renderInput';
import { buildRenderScript, estimateRange, fitStillCamera, GPU_QUALITIES, GPU_SPP, gpuQualityOf, gpuSamples, loadRenderSettings, PART_ALIAS, planTiles, QUALITY_MODE, RENDER_QUALITIES, RENDER_SIZES, renderResolution, saveRenderSettings, sppFor, TRIANGLE_WARN, type GpuQuality, type RenderSettings } from './renderScene';
import { startPoolRender, tileWorkers } from './renderPool';
import { webgpuAvailable } from './gpuSupport';
import { DARK_PRESET, parseLook } from './renderLook';
import type { PreviewSnapshot, PreviewStatus } from './rayzeePreview';
import './render.css';

type Phase = { kind: 'setup' } | { kind: 'running'; started: number } | { kind: 'done'; png: Uint8Array; url: string; seconds: number; width: number; height: number } | { kind: 'error'; message: string };

/** What the dialog needs from a GPU still renderer: RayzeePreview (rayzeePreview.ts) in the app, a fake in the tests. */
export interface GpuStill {
  onStatus: ((s: PreviewStatus) => void) | null;
  start(width: number, height: number): Promise<boolean>;
  render(s: PreviewSnapshot): Promise<void>;
  cancel(): void;
  dispose(): void;
  framePng(): Promise<Uint8Array | null>;
}

/** Loaded only when the GPU path runs, so a browser without WebGPU (and the CPU dialog tests) never load the ray tracer. */
const defaultGpu = async (): Promise<GpuStill> => {
  const { RayzeePreview } = await import('./rayzeePreview');
  return new RayzeePreview(document.createElement('div'));
};

/** start() answered that no GPU renderer could start: fall back to the processor engine. */
class NoGpuError extends Error {}

const QUALITY_KEY: Record<RenderSettings['quality'], string> = { preview: 'render.quality.preview', realtime: 'render.quality.realtime', draft: 'render.quality.draft', standard: 'render.quality.standard', high: 'render.quality.high' };
const LOOKS = ['studio', 'dark'] as const;
const ASPECTS: readonly RenderSettings['aspect'][] = ['4:3', 'view'];
const BACKGROUNDS: readonly RenderSettings['background'][] = ['studio', 'transparent'];
const GPU_QUALITY_KEY: Record<GpuQuality, string> = { draft: 'render.gpu.q.draft', standard: 'render.gpu.q.standard', high: 'render.gpu.q.high' };

/** 45 -> '45 s', 130 -> '2 min 10 s' */
const fmtSeconds = (s: number) => (s < 90 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`);

const pngName = (part: string) => `${(part || 'part').replace(/\.[a-z0-9]+$/i, '').replace(/[\\/:*?"<>|]+/g, '_')}-render.png`;

/** The one-off download note: shown until the renderer is known to be in the browser (unknown while the check runs: no note). */
export const downloadNote = (cached: boolean | null): string | null => (cached === false ? t('render.download', { size: JOLTEON_WASM_MB }) : null);

export function RenderDialog(p: { input: RenderInput; onSave(name: string, png: Uint8Array): void; onClose(): void; spawn?: () => RenderWorker; isCached?: () => Promise<boolean>; onFetched?: () => void; gpuSupported?: () => Promise<boolean>; createGpu?: () => Promise<GpuStill> }) {
  const [s, setS] = useState<RenderSettings>(() => loadRenderSettings());
  const [phase, setPhase] = useState<Phase>({ kind: 'setup' });
  const [now, setNow] = useState(Date.now());
  const job = useRef<{ cancel(): void } | null>(null);
  const [cached, setCached] = useState<boolean | null>(null);
  const [engine, setEngine] = useState<'cpu' | 'gpu'>('cpu');
  const [gpuFailed, setGpuFailed] = useState(false);
  const gpu = useRef<{ p: GpuStill; w: number; h: number } | null>(null);
  const [gpuStep, setGpuStep] = useState<'loading' | { spp: number; target: number } | null>(null);
  useEffect(() => { let live = true; void (p.isCached ?? jolteonCached)().then((c) => { if (live) setCached(c); }, () => { if (live) setCached(false); }); return () => { live = false; }; }, []);
  // the GPU path is the default wherever the browser offers WebGPU (an adapter); without it the processor path stays
  useEffect(() => { let live = true; void (p.gpuSupported ?? webgpuAvailable)().then((ok) => { if (live && ok) setEngine('gpu'); }, () => {}); return () => { live = false; }; }, []);
  const set = <K extends keyof RenderSettings>(k: K, v: RenderSettings[K]) => setS((o) => { const next = { ...o, [k]: v }; saveRenderSettings(next); return next; });

  useEffect(() => () => { job.current?.cancel(); try { gpu.current?.p.dispose(); } catch { /* gone */ } gpu.current = null; }, []);   // closing the dialog stops a render and frees the GPU renderer
  useEffect(() => { if (phase.kind !== 'running') return; const id = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(id); }, [phase.kind]);
  useEffect(() => () => { if (phase.kind === 'done') URL.revokeObjectURL(phase.url); }, [phase]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, []);

  const close = () => { job.current?.cancel(); job.current = null; p.onClose(); };
  const res = renderResolution(s, p.input.viewPx);
  const workers = tileWorkers();
  const est = estimateRange(s, p.input.viewPx, workers);
  // the quality the dialog shows and runs: on the GPU, Preview and Realtime (CPU-only) map to Standard
  const quality = engine === 'gpu' ? gpuQualityOf(s.quality) : s.quality;

  const runCpu = () => {
    // the path-traced qualities are split across a pool of workers when the browser can join PNGs and there are cores to spare;
    // otherwise (Preview, Realtime, a single core, a test) one worker renders the whole frame
    const plan = workers >= 2 ? planTiles(s, p.input.view, p.input.box, p.input.viewPx, p.input.points, workers) : null;
    const started = Date.now();
    setNow(started);
    setPhase({ kind: 'running', started });
    const j = plan
      ? startPoolRender({ glb: p.input.glb, alias: PART_ALIAS, width: plan.width, height: plan.height, jobs: plan.tiles.map((t) => ({ script: t.script, x0: t.x0, y0: t.y0, x1: t.x1, y1: t.y1, margin: t.margin, width: t.width, height: t.height })) }, p.spawn)
      : startRender({ glb: p.input.glb, alias: PART_ALIAS, script: buildRenderScript(s, p.input.view, p.input.box, p.input.viewPx, p.input.points) }, p.spawn);
    job.current = j;
    void j.done.then((r) => {
      if (job.current !== j) return;   // cancelled or replaced
      if (!r.ok) {
        job.current = null;
        if (!('cancelled' in r)) setPhase({ kind: 'error', message: r.message });
        return;
      }
      job.current = null;
      (p.onFetched ?? markJolteonFetched)();
      setCached(true);
      setPhase({ kind: 'done', png: r.png, url: URL.createObjectURL(new Blob([r.png as BlobPart], { type: 'image/png' })), seconds: Math.round((Date.now() - started) / 100) / 10, width: res.width, height: res.height });
    });
  };

  /** The GPU path: the Photo preview engine (WebGPU path tracing + OIDN) rendering the still straight to a buffer, at the chosen size. */
  const runGpu = async () => {
    const out = renderResolution(s, p.input.viewPx);
    const started = Date.now();
    setNow(started);
    setGpuStep('loading');
    setPhase({ kind: 'running', started });
    let cancelled = false;
    let active: GpuStill | null = null;
    const myJob = { cancel() { cancelled = true; active?.cancel(); } };
    job.current = myJob;
    const onStatus = (st: PreviewStatus) => {
      if (cancelled || job.current !== myJob) return;
      if (st.phase === 'loading') setGpuStep('loading');
      else if (st.phase === 'progress') setGpuStep({ spp: st.spp, target: st.target });
      else if (st.phase === 'done') setGpuStep({ spp: st.spp, target: st.spp });
    };
    try {
      let g = gpu.current;
      if (!g || g.w !== out.width || g.h !== out.height) {
        try { g?.p.dispose(); } catch { /* gone */ }
        gpu.current = null;
        const pv = await (p.createGpu ?? defaultGpu)();
        active = pv;
        pv.onStatus = onStatus;
        let ok = false;
        try { ok = await pv.start(out.width, out.height); } catch { ok = false; }
        if (!ok) {
          try { pv.dispose(); } catch { /* gone */ }
          active = null;
          throw new NoGpuError();
        }
        if (cancelled || job.current !== myJob) { try { pv.dispose(); } catch { /* gone */ } return; }
        g = gpu.current = { p: pv, w: out.width, h: out.height };
      }
      active = g.p;
      g.p.onStatus = onStatus;
      const view = p.input.view;
      // 4:3 is framed as the CPU render frames it (the part centred and filling the frame, seen from the view's direction);
      // "Same as the view" is the viewport camera itself, so the picture is exactly what Photo preview shows
      const camera = s.aspect === '4:3'
        ? { ...fitStillCamera(view, p.input.box, out.width / out.height, p.input.points), zoom: 1, ortho: !!view.ortho }
        : { pos: view.pos, target: view.target, zoom: view.zoom ?? 1, ortho: !!view.ortho };
      const dark = s.look === 'dark';
      await g.p.render({
        glb: p.input.glb, camera, up: view.up, width: out.width, height: out.height, offset: [0, 0],
        groundY: p.input.box.min[2] / 1000,
        modelKey: `render:${p.input.partName}:${p.input.glb.length}:${p.input.triangles}:${s.look}`,
        samples: gpuSamples(s.quality),
        exposure: 2 ** (dark ? DARK_PRESET.exposureEv : 0), envIntensity: dark ? DARK_PRESET.envIntensity : 1, backdropBlur: dark ? DARK_PRESET.backdropBlur : 0.6,
        floorShadow: s.floor, look: s.look,
        transparent: s.background === 'transparent',
      });
      if (cancelled || job.current !== myJob) return;
      const png = await g.p.framePng();
      if (!png) throw new Error('the GPU renderer produced no picture');
      job.current = null;
      setGpuStep(null);
      setPhase({ kind: 'done', png, url: URL.createObjectURL(new Blob([png as BlobPart], { type: 'image/png' })), seconds: Math.round((Date.now() - started) / 100) / 10, width: out.width, height: out.height });
    } catch (err) {
      if (cancelled || job.current !== myJob) return;
      job.current = null;
      setGpuStep(null);
      if (err instanceof NoGpuError) {
        // WebGPU is reported but no GPU renderer could start: use the processor renderer instead
        setEngine('cpu');
        setGpuFailed(true);
        runCpu();
        return;
      }
      setPhase({ kind: 'error', message: (err as Error).message || String(err) });
    }
  };

  const run = () => { if (engine === 'gpu') void runGpu(); else runCpu(); };
  const cancel = () => { job.current?.cancel(); job.current = null; setGpuStep(null); setPhase({ kind: 'setup' }); };

  /** A labelled dropdown in the panel kit's markup (SelectField's), keeping the test id the tests and clips drive. */
  const pick = (name: string, testid: string, label: string, value: string, options: Array<[string, string]>, onChange: (v: string) => void, tip?: string) => (
    <label class="fedit-fld" data-path={name} title={tip}>
      <span class="fedit-fld-label">{label}</span>
      <select data-testid={testid} value={value} onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  const busy = phase.kind === 'running';
  const gpuBusy = busy && engine === 'gpu';
  const stepText = gpuStep === null || gpuStep === 'loading' ? t('render.gpu.loading') : t('render.gpu.running', { spp: gpuStep.spp, target: gpuStep.target });
  const floorWhy = engine === 'cpu' && !QUALITY_MODE[s.quality].floor ? t('render.floor.why') : undefined;
  return (
    <div class="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) close(); }}>
      <div class="dlg discard-dlg render-dlg" role="dialog" aria-label={t('render.title')} data-testid="render-dlg">
        <div class="dlg-head"><b>{t('render.title')}</b><HelpButton topic="wizard:render" />
          <button type="button" class="btn ghost dlg-x" data-testid="render-x" aria-label={t('ui.close')} title={t('ui.close')} onClick={close}><Icon name="close" size={16} /></button>
        </div>
        <div class="discard-body render-body">
          {phase.kind === 'done' ? (
            <figure class="render-result">
              <img src={phase.url} alt={t('render.resultAlt')} data-testid="render-img" />
              <figcaption data-testid="render-done">{t('render.done', { width: phase.width, height: phase.height, seconds: phase.seconds })}</figcaption>
            </figure>
          ) : (
            <fieldset class="render-form fedit" disabled={busy}>
              {pick('quality', 'render-quality', t('render.quality'), quality,
                engine === 'gpu' ? GPU_QUALITIES.map((q): [string, string] => [q, t(GPU_QUALITY_KEY[q], { spp: GPU_SPP[q] })]) : RENDER_QUALITIES.map((q): [string, string] => [q, t(QUALITY_KEY[q], { spp: sppFor(q) })]),
                (v) => set('quality', v as RenderSettings['quality']), engine === 'gpu' ? t('render.gpu.tip') : t('render.quality.tip'))}
              {engine === 'gpu' ? <div title={t('render.look.tip')}><SegField name="look" label={t('render.look')} value={s.look} choices={LOOKS} text={(v) => (v === 'dark' ? t('render.look.dark') : t('render.look.studio'))} onChange={(v) => set('look', parseLook(v))} /></div> : null}
              {pick('size', 'render-size', t('render.size'), String(s.size), RENDER_SIZES.map((n): [string, string] => [String(n), t('render.size.px', { size: n })]), (v) => set('size', Number(v)))}
              <SegField name="aspect" label={t('render.aspect')} value={s.aspect} choices={ASPECTS} text={(v) => t(v === '4:3' ? 'render.aspect.43' : 'render.aspect.view')} onChange={(v) => set('aspect', v)} />
              <SegField name="background" label={t('render.background')} value={s.background} choices={BACKGROUNDS} text={(v) => (v === 'transparent' ? t('render.background.transparent') : t('render.background.studio'))} onChange={(v) => set('background', v)} />
              <CheckField name="floor" label={t('render.floor')} value={s.floor} disabled={!!floorWhy} why={floorWhy ?? t('render.floor.tip')} onChange={(v) => set('floor', v)} />
              <Note id="estimate"><span data-testid="render-estimate">{engine === 'gpu'
                ? t('render.gpu.estimate', { width: res.width, height: res.height })
                : t('render.estimate', { width: res.width, height: res.height, low: fmtSeconds(est.low), high: fmtSeconds(est.high) })}</span></Note>
              {/* the explanations are one click away, not a wall of text under the choices */}
              <details class="render-more" data-testid="render-more">
                <summary>{t('render.more')}</summary>
                {engine === 'cpu' && quality === 'preview' ? <p class="render-note" data-testid="render-preview">{t('render.preview')}</p> : null}
                {engine === 'cpu' && quality === 'realtime' ? <p class="render-note" data-testid="render-realtime">{t('render.realtime')}</p> : null}
                {engine === 'cpu' && s.look === 'dark' ? <p class="render-note" data-testid="render-look-cpu">{t('render.look.cpuNote')}</p> : null}
                {engine === 'cpu' && downloadNote(cached) ? <p class="render-note" data-testid="render-download">{downloadNote(cached)}</p> : null}
                {engine === 'cpu' && p.input.view.ortho ? <p class="render-note" data-testid="render-ortho">{t('render.ortho')}</p> : null}
                {engine === 'cpu' ? <p class="render-note">{t('render.estimate.more')}</p> : null}
                <p class="render-note" data-testid="render-engine-note">{engine === 'gpu' ? t('render.gpu.note') : t('render.note')}</p>
              </details>
              {gpuFailed ? <Warn id="gpu-fallback"><span data-testid="render-gpu-fallback">{t('render.gpu.fallback')}</span></Warn> : null}
              {p.input.triangles > TRIANGLE_WARN ? <Warn id="tris"><span data-testid="render-tris">{t('render.manyTriangles', { count: p.input.triangles.toLocaleString() })}</span></Warn> : null}
            </fieldset>
          )}
          {busy ? (
            <div class="render-progress" data-testid="render-progress">
              <progress />
              <span data-testid="render-progress-text">{gpuBusy ? stepText : t('render.running', { seconds: Math.max(0, Math.round((now - phase.started) / 1000)), low: fmtSeconds(est.low), high: fmtSeconds(est.high) })}</span>
            </div>
          ) : null}
          {phase.kind === 'error' ? <div class="fedit-err render-err" role="alert" data-testid="render-error">{t('render.failed', { message: phase.message })}</div> : null}
        </div>
        <div class="discard-actions">
          {busy ? <button type="button" class="btn" data-testid="render-cancel" onClick={cancel}>{t('ui.cancel')}</button> : <button type="button" class="btn" data-testid="render-close" onClick={close}>{t('ui.close')}</button>}
          {phase.kind === 'done' ? <button type="button" class="btn" data-testid="render-again" onClick={() => setPhase({ kind: 'setup' })}>{t('render.again')}</button> : null}
          {phase.kind === 'done'
            ? <button type="button" class="btn primary" data-testid="render-save" onClick={() => p.onSave(pngName(p.input.partName), phase.png)}>{t('render.save')}</button>
            : <button type="button" class="btn primary" data-testid="render-go" disabled={busy} onClick={run}>{t('render.go')}</button>}
        </div>
      </div>
    </div>
  );
}
