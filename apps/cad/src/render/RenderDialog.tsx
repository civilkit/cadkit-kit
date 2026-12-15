// The Render dialog: settings, then a path-traced still of the part from the current view (Jolteon in a worker), then Save PNG.
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { HelpButton } from '../HelpButton';
import { startRender, type RenderWorker } from './renderClient';
import { JOLTEON_WASM_MB, jolteonCached, markJolteonFetched } from './jolteonAsset';
import type { RenderInput } from './renderInput';
import { buildRenderScript, DEFAULT_RENDER_SETTINGS, estimateRange, PART_ALIAS, planTiles, QUALITY_MODE, RENDER_QUALITIES, RENDER_SIZES, renderResolution, sppFor, TRIANGLE_WARN, type RenderSettings } from './renderScene';
import { startPoolRender, tileWorkers } from './renderPool';
import './render.css';

type Phase = { kind: 'setup' } | { kind: 'running'; started: number } | { kind: 'done'; png: Uint8Array; url: string; seconds: number; width: number; height: number } | { kind: 'error'; message: string };

const QUALITY_KEY: Record<RenderSettings['quality'], string> = { preview: 'render.quality.preview', realtime: 'render.quality.realtime', draft: 'render.quality.draft', standard: 'render.quality.standard', high: 'render.quality.high' };

/** 45 -> '45 s', 130 -> '2 min 10 s' */
const fmtSeconds = (s: number) => (s < 90 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`);

const pngName = (part: string) => `${(part || 'part').replace(/\.[a-z0-9]+$/i, '').replace(/[\\/:*?"<>|]+/g, '_')}-render.png`;

/** The one-off download note: shown until the renderer is known to be in the browser (unknown while the check runs: no note). */
export const downloadNote = (cached: boolean | null): string | null => (cached === false ? t('render.download', { size: JOLTEON_WASM_MB }) : null);

export function RenderDialog(p: { input: RenderInput; onSave(name: string, png: Uint8Array): void; onClose(): void; spawn?: () => RenderWorker; isCached?: () => Promise<boolean>; onFetched?: () => void }) {
  const [s, setS] = useState<RenderSettings>(DEFAULT_RENDER_SETTINGS);
  const [phase, setPhase] = useState<Phase>({ kind: 'setup' });
  const [now, setNow] = useState(Date.now());
  const job = useRef<{ cancel(): void } | null>(null);
  const [cached, setCached] = useState<boolean | null>(null);
  useEffect(() => { let live = true; void (p.isCached ?? jolteonCached)().then((c) => { if (live) setCached(c); }, () => { if (live) setCached(false); }); return () => { live = false; }; }, []);
  const set = <K extends keyof RenderSettings>(k: K, v: RenderSettings[K]) => setS((o) => ({ ...o, [k]: v }));

  useEffect(() => () => { job.current?.cancel(); }, []);   // closing the dialog stops a render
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

  const run = () => {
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
  const cancel = () => { job.current?.cancel(); job.current = null; setPhase({ kind: 'setup' }); };

  const row = (label: string, control: preact.ComponentChildren, tip?: string) => <label class="render-row" title={tip}><span>{label}</span>{control}</label>;
  const busy = phase.kind === 'running';
  return (
    <div class="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) close(); }}>
      <div class="dlg discard-dlg render-dlg" role="dialog" aria-label={t('render.title')} data-testid="render-dlg">
        <div class="dlg-head"><b>{t('render.title')}</b><HelpButton topic="wizard:render" /></div>
        <div class="discard-body render-body">
          {phase.kind === 'done' ? (
            <figure class="render-result">
              <img src={phase.url} alt={t('render.resultAlt')} data-testid="render-img" />
              <figcaption data-testid="render-done">{t('render.done', { width: phase.width, height: phase.height, seconds: phase.seconds })}</figcaption>
            </figure>
          ) : (
            <fieldset class="render-form" disabled={busy}>
              {row(t('render.quality'), (
                <select data-testid="render-quality" value={s.quality} onChange={(e) => set('quality', (e.currentTarget as HTMLSelectElement).value as RenderSettings['quality'])}>
                  {RENDER_QUALITIES.map((q) => <option key={q} value={q}>{t(QUALITY_KEY[q], { spp: sppFor(q) })}</option>)}
                </select>
              ), t('render.quality.tip'))}
              {row(t('render.size'), (
                <select data-testid="render-size" value={String(s.size)} onChange={(e) => set('size', Number((e.currentTarget as HTMLSelectElement).value))}>
                  {RENDER_SIZES.map((n) => <option key={n} value={String(n)}>{t('render.size.px', { size: n })}</option>)}
                </select>
              ))}
              {row(t('render.aspect'), (
                <select data-testid="render-aspect" value={s.aspect} onChange={(e) => set('aspect', (e.currentTarget as HTMLSelectElement).value as RenderSettings['aspect'])}>
                  <option value="4:3">{t('render.aspect.43')}</option>
                  <option value="view">{t('render.aspect.view')}</option>
                </select>
              ))}
              {row(t('render.background'), (
                <select data-testid="render-bg" value={s.background} onChange={(e) => set('background', (e.currentTarget as HTMLSelectElement).value as RenderSettings['background'])}>
                  <option value="studio">{t('render.background.studio')}</option>
                  <option value="transparent">{t('render.background.transparent')}</option>
                </select>
              ))}
              {row(t('render.floor'), <input type="checkbox" data-testid="render-floor" disabled={!QUALITY_MODE[s.quality].floor} checked={s.floor} onChange={(e) => set('floor', (e.currentTarget as HTMLInputElement).checked)} />, t('render.floor.tip'))}
              <p class="render-note" data-testid="render-estimate">{t('render.estimate', { width: res.width, height: res.height, low: fmtSeconds(est.low), high: fmtSeconds(est.high) })}</p>
              {s.quality === 'preview' ? <p class="render-note" data-testid="render-preview">{t('render.preview')}</p> : null}
              {s.quality === 'realtime' ? <p class="render-note" data-testid="render-realtime">{t('render.realtime')}</p> : null}
              {downloadNote(cached) ? <p class="render-note" data-testid="render-download">{downloadNote(cached)}</p> : null}
              {p.input.view.ortho ? <p class="render-note" data-testid="render-ortho">{t('render.ortho')}</p> : null}
              {p.input.triangles > TRIANGLE_WARN ? <p class="render-warn" role="alert" data-testid="render-tris">{t('render.manyTriangles', { count: p.input.triangles.toLocaleString() })}</p> : null}
            </fieldset>
          )}
          {busy ? (
            <div class="render-progress" data-testid="render-progress">
              <progress />
              <span>{t('render.running', { seconds: Math.max(0, Math.round((now - phase.started) / 1000)), low: fmtSeconds(est.low), high: fmtSeconds(est.high) })}</span>
            </div>
          ) : null}
          {phase.kind === 'error' ? <p class="render-warn" role="alert" data-testid="render-error">{t('render.failed', { message: phase.message })}</p> : null}
          {phase.kind !== 'done' ? <small class="render-note">{t('render.note')}</small> : null}
        </div>
        <div class="discard-actions">
          {busy ? <button class="rb-btn" data-testid="render-cancel" onClick={cancel}>{t('ui.cancel')}</button> : <button class="rb-btn" data-testid="render-close" onClick={close}>{t('ui.close')}</button>}
          {phase.kind === 'done' ? <button class="rb-btn" data-testid="render-again" onClick={() => setPhase({ kind: 'setup' })}>{t('render.again')}</button> : null}
          {phase.kind === 'done'
            ? <button class="rb-btn ok" data-testid="render-save" onClick={() => p.onSave(pngName(p.input.partName), phase.png)}>{t('render.save')}</button>
            : <button class="rb-btn ok" data-testid="render-go" disabled={busy} onClick={run}>{t('render.go')}</button>}
        </div>
      </div>
    </div>
  );
}
