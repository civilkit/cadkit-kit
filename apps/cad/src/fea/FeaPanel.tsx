// The Stress panel: supports, loads, material, element size, Run, and the result with its legend and warnings. It floats
// over the view and needs nothing selected: every face list has its own "Pick faces" button.
import type { JSX } from 'preact';
import { Button, CheckField, EditorSection, Facts, Note, NumField, PanelCard, SegField, SelectField, Warn } from '@kit/ui';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FeaMarks, type MarkView } from './MarkOverlay';
import { deformScale, faceAnchors, faceTitles, marks, visibleFrom, type Mark } from './feaMarks';
import type { PictureSpec } from './resultPicture';
import type { V3 } from './feaModel';
import type { FeaSurface } from './types';
import { bboxDiagonal, checkInput, formatValue, LOAD_DIRS, NODE_LIMIT, nodeValues, ramp, lowestStressNode, refusalKey, resultMesh, SCALES, type ScaleName, usableMaterials, defaultMaterial, type LoadItem, type ResultMesh, type ResultView } from './feaModel';
import type { FeaLimits, FeaLook, FeaStore, PickTarget } from './feaStore';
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
  /** save the view with the colour scale; points are client pixels */
  savePicture?(spec: PictureSpec & { name: string }): Promise<boolean>;
  /** the body's tessellation, to name faces and place the marks; with `view`, marks are drawn over the part */
  surface?: FeaSurface | null;
  view?: MarkView;
  featureName?(face: string): string | undefined;
}

const css = (c: readonly number[]) => `rgb(${c.map((x) => Math.round(x * 255)).join(',')})`;
const rampCss = (scale: ScaleName) => `linear-gradient(to right, ${[0, 0.25, 0.5, 0.75, 1].map((x) => css(ramp(x, scale))).join(',')})`;
/** The values the scale runs between: the typed limits when fixed (an empty one keeps its automatic value). */
const between = (l: FeaLimits, max: number): [number, number] => (l.fixed ? [l.lo ?? 0, l.hi ?? max] : [0, max]);

export function FeaPanel(p: FeaPanelProps): JSX.Element | null {
  const s = p.store.state.value;
  const phase = s.phase;
  const materials = usableMaterials(p.materials);
  const material = materials.find((m) => m.name === s.material) ?? defaultMaterial(p.partMaterial, p.materials);
  const result = phase.state === 'done' ? phase.result : null;
  const size = useMemo(() => (p.surface ? bboxDiagonal(p.surface) : 0), [p.surface]);
  const deform = result && s.deform ? deformScale(result, size) : 0;
  const look = s.look;
  const mesh = useMemo(() => {
    if (!result || (!look.colours && !look.mesh && !deform)) return null;
    const max = nodeValues(result, s.view).reduce((m, v) => (v > m ? v : m), 0);
    return resultMesh(result, s.view, deform, { scale: look.scale, range: between(look.limits[s.view], max), edges: look.mesh, colours: look.colours });
  }, [result, s.view, deform, look]);
  const anchors = useMemo(() => (p.surface ? faceAnchors(p.surface) : null), [p.surface]);
  const titles = useMemo(() => (anchors ? faceTitles(anchors, (face) => p.featureName?.(face), p.up ?? 'z') : null), [anchors, p.up]);
  const faceLabel = (name: string) => titles?.get(name) ?? t('select.chip.face', { name });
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
  const drawn = useMemo(() => (anchors && p.view ? marks(anchors, { supports: s.supports, loads: s.loads }, result, s.view, deform).filter((m) => !result || look.marks || (m.kind !== 'support' && m.kind !== 'load')) : []), [anchors, s.supports, s.loads, result, s.view, deform, look.marks, !!p.view]);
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
    <span key={f} class="fea-face" title={f} onPointerEnter={() => p.highlight([f])} onPointerLeave={() => p.highlight(picked)}>{faceLabel(f)}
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
    <>
    {p.view && drawn.length ? <FeaMarks marks={drawn} view={p.view} size={size} /> : null}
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
          {result && phase.state === 'done' ? <FeaResults result={result} size={phase.size} view={s.view} supports={s.supports} yieldKnown={!!material.yield} onView={(v) => p.store.setView(v)}
            deform={s.deform} scale={deform} onDeform={(v) => p.store.setDeform(v)} onSave={p.savePicture ? (spec, at) => p.savePicture!({ ...spec, points: at.flatMap((m) => {
              const q = p.view?.project(m.at);
              return q ? [{ x: q.x, y: q.y, label: m.label, behind: !visibleFrom(m.around ?? [], (n) => !!p.view?.project(m.at, n)?.facing) }] : [];
            }) }) : undefined} marks={drawn} look={look} onLook={(patch) => p.store.setLook(patch)} onLimits={(patch) => p.store.setLimits(patch)} /> : null}
        </div>
      </PanelCard>
    </div>
    </>
  );
}

function FeaResults(p: { result: import('./types').FeaResult; size: number; view: ResultView; supports: string[]; yieldKnown: boolean; onView(v: ResultView): void; deform: boolean; scale: number; onDeform(v: boolean): void; look: FeaLook; onLook(patch: Partial<FeaLook>): void; onLimits(patch: Partial<FeaLimits>): void; marks: Mark[]; onSave?: (spec: PictureSpec & { name: string }, at: Array<{ at: readonly number[]; around?: V3[]; label: string }>) => Promise<boolean> }): JSX.Element {
  const r = p.result;
  const values = nodeValues(r, p.view);
  const max = values.reduce((m, v) => (v > m ? v : m), 0);
  const unit = p.view === 'stress' ? 'MPa' : 'mm';
  const [failed, setFailed] = useState(false);
  const moved = p.scale > 1 ? t('fea.deform.note', { n: Number(p.scale.toPrecision(2)).toLocaleString('en') }) : t('fea.deform.true');
  const lim = p.look.limits[p.view];
  const [lo, hi] = between(lim, max);
  // what lies beyond a limit is drawn in the end colour: the ends of the legend say so
  const least = p.view === 'stress' && r.vonMises.length ? r.vonMises[lowestStressNode(r)]! : 0;
  const ends = [`${least < lo ? '≤ ' : ''}${formatValue(lo)}`, formatValue((lo + hi) / 2), `${max > hi ? '≥ ' : ''}${formatValue(hi)}`];
  const atSupport = r.maxVonMises.faces.some((f) => p.supports.includes(f)) || r.warnings.some((w) => w.includes('supported face'));
  const large = r.warnings.some((w) => w.startsWith('displacements are large'));
  const other = r.warnings.filter((w) => !w.includes('supported face') && !w.startsWith('displacements are large'));
  return (
    <div data-testid="fea-results">
    <EditorSection id="fea.results" title={t('fea.results')} help={`${t('fea.warn.peaks')} ${t('fea.note')}`}>
      <SegField name="view" value={p.view} choices={['stress', 'displacement']} text={(v) => (v === 'stress' ? t('fea.view.stress') : t('fea.view.displacement'))} onChange={(v) => p.onView(v as ResultView)} />
      <div class="fea-legend" role="img" aria-label={t('fea.view.' + p.view)}>
        <div class="fea-bar" style={{ background: rampCss(p.look.scale) }} />
        <div class="fea-row">{ends.map((v, i) => <span key={i}>{v}</span>)}</div>
        <div class="fea-row"><span /><span>{unit}</span><span /></div>
      </div>
      <SegField name="scale" label={t('fea.scale')} value={p.look.scale} choices={[...SCALES]} text={(c) => t(`fea.scale.${c as ScaleName}`)} onChange={(c) => p.onLook({ scale: c as ScaleName })} />
      <SegField name="limits" label={t('fea.limits')} value={lim.fixed ? 'fixed' : 'auto'} choices={['auto', 'fixed']} text={(c) => t(c === 'fixed' ? 'fea.limits.fixed' : 'fea.limits.auto')} onChange={(c) => p.onLimits({ fixed: c === 'fixed' })} />
      {lim.fixed ? (
        <>
          <NumField name="lo" label={t('fea.limits.lo')} unit={unit} plain allowEmpty value={lim.lo ?? ''} onChange={(v) => p.onLimits({ lo: v === '' ? null : Number(v) })} />
          <NumField name="hi" label={t('fea.limits.hi')} unit={unit} plain allowEmpty value={lim.hi ?? ''} onChange={(v) => p.onLimits({ hi: v === '' ? null : Number(v) })} />
          {hi <= lo ? <Warn id="limits">{t('fea.limits.order')}</Warn> : null}
        </>
      ) : null}
      <CheckField name="colours" label={t('fea.show.colours')} value={p.look.colours} onChange={(colours) => p.onLook({ colours })} />
      <CheckField name="edges" label={t('fea.show.mesh')} value={p.look.mesh} onChange={(mesh) => p.onLook({ mesh })} />
      <CheckField name="marks" label={t('fea.show.marks')} value={p.look.marks} onChange={(marks) => p.onLook({ marks })} />
      {p.onSave ? (
        <button type="button" class="btn" onClick={() => void p.onSave!({
          name: `${p.view}.png`, title: `${p.view === 'stress' ? t('fea.view.stress') : t('fea.view.displacement')} (${unit})`, ticks: p.look.colours ? ends : [],
          colours: p.look.colours ? [0, 0.25, 0.5, 0.75, 1].map((x) => css(ramp(x, p.look.scale))) : [], points: [],
          lines: [`${t('fea.max.stress')} ${formatValue(r.maxVonMises.value)} MPa`, `${t('fea.max.displacement')} ${formatValue(r.maxDisplacement.value)} mm`, ...(p.deform ? [moved] : [])],
        }, p.marks.flatMap((m) => (m.kind === 'peak' || m.kind === 'min' ? [m] : []))).then((ok) => setFailed(!ok))}>{t('fea.picture')}</button>
      ) : null}
      {failed ? <Warn error>{t('fea.picture.failed')}</Warn> : null}
      <CheckField name="deform" label={t('fea.deform')} value={p.deform} onChange={p.onDeform} />
      {p.deform ? <Note>{moved}</Note> : null}
      <Facts rows={[
        [t('fea.max.stress'), <span data-testid="fea-max-stress">{formatValue(r.maxVonMises.value)} MPa</span>],
        ...(r.vonMises.length ? [[t('fea.min.stress'), <span data-testid="fea-min-stress">{formatValue(r.vonMises[lowestStressNode(r)]!)} MPa</span>] as [string, JSX.Element]] : []),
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
