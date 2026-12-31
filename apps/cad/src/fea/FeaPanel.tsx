// The Stress panel: supports, loads, material, element size, Run, and the result with its legend and warnings. It floats
// over the view and needs nothing selected: every face list has its own "Pick faces" button.
import type { JSX } from 'preact';
import { Button, CheckField, EditorSection, Facts, Note, NumField, PanelCard, SegField, SelectField, Warn } from '@kit/ui';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { checkInput, formatValue, LOAD_DIRS, NODE_LIMIT, nodeValues, ramp, refusalKey, resultMesh, usableMaterials, defaultMaterial, type LoadItem, type ResultMesh, type ResultView } from './feaModel';
import type { FeaStore, PickTarget } from './feaStore';
import type { MaterialDef } from '../materials';
import { t } from '../i18n';

export interface FeaPanelProps {
  store: FeaStore;
  materials: MaterialDef[];
  partMaterial: string | undefined;
  hasSolid: boolean;
  /** where the editor card sits: past the left panel */
  left?: number;
  /** the view's up axis: own weight pulls the other way */
  up?: 'y' | 'z';
  /** faces selected in the view now (taken by a "Pick faces" button) */
  selected: string[];
  onSelectedTaken(): void;
  /** face picking begins: the view must pick faces only. Returns how to give picking back. */
  takePicking(): () => void;
  /** colour the faces in the view (null: nothing) */
  highlight(faces: string[] | null): void;
  /** draw the coloured result in place of the part (null: the part again) */
  show(mesh: ResultMesh | null): void;
}

const css = (c: readonly number[]) => `rgb(${c.map((x) => Math.round(x * 255)).join(',')})`;
const RAMP_CSS = `linear-gradient(to right, ${[0, 0.25, 0.5, 0.75, 1].map((x) => css(ramp(x))).join(',')})`;
const faceLabel = (name: string) => t('select.chip.face', { name });

export function FeaPanel(p: FeaPanelProps): JSX.Element | null {
  const s = p.store.state.value;
  const phase = s.phase;
  const materials = usableMaterials(p.materials);
  const material = materials.find((m) => m.name === s.material) ?? defaultMaterial(p.partMaterial, p.materials);
  const result = phase.state === 'done' ? phase.result : null;
  const mesh = useMemo(() => (result ? resultMesh(result, s.view) : null), [result, s.view]);
  const showing = s.open && s.picking === null ? mesh : null;
  useEffect(() => { if (!showing) return; p.show(showing); return () => p.show(null); }, [showing]);
  const picked = s.picking === null ? null : p.store.facesOf(s.picking);
  useEffect(() => { if (!picked) return; p.highlight(picked); return () => p.highlight(null); }, [s.picking, picked?.join('\n')]);
  const picking = s.picking !== null;
  useEffect(() => (s.open && picking ? p.takePicking() : undefined), [s.open, picking]);
  // Esc ends picking first, then closes
  useEffect(() => {
    if (!s.open) return;
    const esc = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.defaultPrevented) return; if (p.store.state.value.picking !== null) p.store.endPicking(); else p.store.close(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [s.open]);
  // what Run produced is below the form: bring it into view
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => { if (phase.state === 'done' || phase.state === 'refused') (answer.current?.querySelector('[data-testid=fea-results], [data-code]') as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' }); }, [phase]);
  if (!s.open) return null;

  const early = p.hasSolid ? checkInput({ supports: s.supports, loads: s.loads, material, meshSize: s.meshSize, ...(s.ownWeight ? { down: [0, 0, -1] as [number, number, number] } : {}) }) : null;
  const why = !p.hasSolid ? t('fea.refused.no_solid') : early ? t(refusalKey(early.error.code)) : null;
  const pickButton = (target: PickTarget, what: string) => {
    const on = s.picking === target;
    return (
      <button type="button" class={'btn block' + (on ? ' on' : '')} data-pick={String(target)} aria-pressed={on} aria-label={`${t('fea.pick')}: ${what}`}
        onClick={() => { if (p.selected.length) { p.store.pickFor(target, p.selected); p.onSelectedTaken(); } else p.store.pickFor(target); }}>
        {on ? t('fea.pick.done') : p.selected.length ? t('fea.pick.use', { n: p.selected.length }) : t('fea.pick')}
      </button>
    );
  };
  const chip = (f: string, remove?: () => void) => (
    <span key={f} class="fea-face" onPointerEnter={() => p.highlight([f])} onPointerLeave={() => p.highlight(picked)}>{faceLabel(f)}
      {remove ? <Button kind="ghost" icon="close" title={t('fea.remove', { name: faceLabel(f) })} onClick={remove} /> : null}</span>
  );
  const faceList = (target: PickTarget, faces: string[]) => (
    <>
      {pickButton(target, target === 'support' ? t('fea.supports') : t('fea.load.n', { n: s.loads.findIndex((l) => l.id === target) + 1 }))}
      {faces.length ? <div class="fea-faces">{faces.map((f) => chip(f, () => p.store.removeFace(target, f)))}</div> : null}
      {s.picking === target ? <div role="status"><Note>{t('fea.pick.hint')}</Note></div> : null}
    </>
  );
  const loadRow = (l: LoadItem, i: number) => (
    <div class="fea-load" key={l.id} data-load={l.id}>
      <SegField name={`kind${l.id}`} label={t('fea.load.n', { n: i + 1 })} value={l.kind} choices={['force', 'pressure']}
        text={(k) => (k === 'force' ? t('fea.load.force') : t('fea.load.pressure'))} onChange={(kind) => p.store.setLoad(l.id, { kind })} />
      <NumField name={`load${l.id}`} label={t('fea.value')} unit={l.kind === 'force' ? 'N' : 'MPa'} plain allowEmpty value={Number.isFinite(l.value) ? l.value : ''}
        onChange={(v) => p.store.setLoad(l.id, { value: v === '' ? NaN : Number(v) })} />
      {l.kind === 'force' ? (
        <SelectField name={`dir${l.id}`} label={t('fea.direction')} value={l.dir} onChange={(dir) => p.store.setLoad(l.id, { dir: dir as LoadItem['dir'] })}
          options={LOAD_DIRS.map((d) => [d, d === 'into' || d === 'out' ? t('fea.dir.' + d) : t('fea.dir.axis', { axis: d.toUpperCase() })] as [string, string])} />
      ) : <Note>{t('fea.pressure.note')}</Note>}
      {faceList(l.id, l.faces)}
      {s.loads.length > 1 ? <Button kind="ghost" icon="close" onClick={() => p.store.removeLoad(l.id)}>{t('fea.load.remove', { n: i + 1 })}</Button> : null}
    </div>
  );

  const run = phase.state === 'running' ? (
    <div class="fea-row" role="status"><span>{phase.size ? t('fea.running.size', { size: formatValue(phase.size) }) : t('fea.running')}</span>
      <Button onClick={() => p.store.cancel()}>{t('fea.cancel')}</Button></div>
  ) : <button type="button" class="btn primary block" data-testid="fea-run" disabled={why !== null} title={why ?? undefined} onClick={() => void p.store.run(material, p.up)}>{t('fea.run')}</button>;

  return (
    <div class="editor-card fea-panel" style={{ left: p.left }} role="dialog" aria-label={t('fea.title')} data-testid="fea-panel">
      <PanelCard id="stress" icon="analysis-stress" title={t('fea.title')} onClose={() => p.store.close()} footer={run}>
        <div class="fea-body" ref={answer}>
          <EditorSection id="fea.supports" title={t('fea.supports')}>{faceList('support', s.supports)}</EditorSection>
          <EditorSection id="fea.loads" title={t('fea.loads')}>
            {s.loads.map(loadRow)}
            <Button onClick={() => p.store.addLoad()}>{t('fea.load.add')}</Button>
            <CheckField name="ownWeight" label={t('fea.ownWeight')} value={s.ownWeight} onChange={(v) => p.store.setOwnWeight(v)} />
          </EditorSection>
          <EditorSection id="fea.material" title={t('fea.material')} summary={material.name}
            help={`${t('fea.material.values', { e: formatValue(material.youngs!), v: formatValue(material.poisson!), y: material.yield ? `${material.yield} MPa` : t('fea.unknown') })}. ${t('fea.limit', { n: NODE_LIMIT.toLocaleString('en') })}`}>
            <SelectField name="material" label={t('fea.material')} value={material.name} options={materials.map((m) => [m.name, m.name] as [string, string])} onChange={(m) => p.store.setMaterial(m)} />
            <NumField name="mesh" label={t('fea.mesh')} unit="mm" plain allowEmpty value={s.meshSize ?? ''} hint={t('fea.mesh.hint')} onChange={(v) => p.store.setMeshSize(v === '' ? null : Number(v))} />
          </EditorSection>
          {phase.state === 'refused' ? (
            <div data-code={phase.code}>
              <Warn error>
                <b>{t('fea.noResult')}</b>
                <div>{t(refusalKey(phase.code))}</div>
                {phase.faces.length ? <div class="fea-faces">{phase.faces.slice(0, 8).map((f) => chip(f))}</div> : null}
                {phase.message ? <details><summary>{t('fea.details')}</summary><code>{phase.code}: {phase.message}</code></details> : null}
              </Warn>
            </div>
          ) : null}
          {result && phase.state === 'done' ? <FeaResults result={result} size={phase.size} view={s.view} supports={s.supports} yieldKnown={!!material.yield} onView={(v) => p.store.setView(v)} /> : null}
        </div>
      </PanelCard>
    </div>
  );
}

function FeaResults(p: { result: import('./types').FeaResult; size: number; view: ResultView; supports: string[]; yieldKnown: boolean; onView(v: ResultView): void }): JSX.Element {
  const r = p.result;
  const values = nodeValues(r, p.view);
  const max = values.reduce((m, v) => (v > m ? v : m), 0);
  const unit = p.view === 'stress' ? 'MPa' : 'mm';
  const atSupport = r.maxVonMises.faces.some((f) => p.supports.includes(f)) || r.warnings.some((w) => w.includes('supported face'));
  const large = r.warnings.some((w) => w.startsWith('displacements are large'));
  const other = r.warnings.filter((w) => !w.includes('supported face') && !w.startsWith('displacements are large'));
  return (
    <div data-testid="fea-results">
    <EditorSection id="fea.results" title={t('fea.results')} help={`${t('fea.warn.peaks')} ${t('fea.note')}`}>
      <SegField name="view" value={p.view} choices={['stress', 'displacement']} text={(v) => (v === 'stress' ? t('fea.view.stress') : t('fea.view.displacement'))} onChange={(v) => p.onView(v as ResultView)} />
      <div class="fea-legend" role="img" aria-label={t('fea.view.' + p.view)}>
        <div class="fea-bar" style={{ background: RAMP_CSS }} />
        <div class="fea-row"><span>0</span><span>{unit}</span><span>{formatValue(max)}</span></div>
      </div>
      <Facts rows={[
        [t('fea.max.stress'), <span data-testid="fea-max-stress">{formatValue(r.maxVonMises.value)} MPa</span>],
        [t('fea.max.displacement'), <span data-testid="fea-max-disp">{formatValue(r.maxDisplacement.value)} mm</span>],
        ...(p.yieldKnown && r.yieldSafetyFactor !== undefined ? [[t('fea.safety'), formatValue(r.yieldSafetyFactor)] as [string, string]] : []),
        [t('fea.size'), t('fea.size.value', { size: formatValue(p.size), nodes: r.report.nodes.toLocaleString('en') })],
      ]} />
      <Note>{t('fea.peaks.short')}</Note>
      {atSupport ? <Warn id="support">{t('fea.warn.support')}</Warn> : null}
      {large ? <Warn id="large">{t('fea.warn.large')}</Warn> : null}
      {p.yieldKnown && r.yieldSafetyFactor !== undefined && r.yieldSafetyFactor < 1 ? <Warn id="yield">{t('fea.warn.yield')}</Warn> : null}
      {other.map((w) => <Warn key={w}>{w}</Warn>)}
    </EditorSection>
    </div>
  );
}
