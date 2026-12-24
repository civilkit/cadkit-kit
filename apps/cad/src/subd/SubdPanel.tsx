// The Edit SubD card: pick mode, what is selected and the edits of the cage (move by a typed step along an axis, extrude faces, insert an edge loop,
// crease, smoothing level). Every button gives the feature one edit (one undo step); the maths is in edit.ts and the picking in the viewport.
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { CageMode } from '@kit/viewport';
import { EditorSection, Icon } from '@kit/ui';
import { t } from '../i18n';
import './subd.css';

/** What the panel tools of a body panel (an open sheet, a mirrored half, a skin) need; absent for a plain SubD solid. */
export interface PanelToolsProps {
  mirror: boolean; plane: 'xz' | 'yz' | 'xy'; onMirror(on: boolean): void; onPlane(p: 'xz' | 'yz' | 'xy'): void;
  /** why the mirror cannot be on or in that plane (a sentence), or null */
  mirrorProblem: string | null;
  /** the mirror is on but the half does not touch the plane: the image stands apart as a second panel (a note, not a refusal) */
  mirrorApart?: boolean;
  thickness: string; onThickness(v: string): void; side: 'back' | 'front'; onSide(s: 'back' | 'front'): void;
  /** soften sharp creases & tight bends and apply the typed thickness in one undo step */
  onRelaxThickness?(): void;
  /** the sections the panel was made from are known (Rebuild from sections is offered) */
  canRebuild: boolean;
  /** the cage differs from the one the sections give: a rebuild replaces hand edits, so it asks once more */
  edited: boolean; armed: boolean; onRebuild(): void; rebuildProblem: string | null;
  /** what is worth a look in the sections (ends that do not quite line up, a large miss of the section points); empty when the cage was edited by hand */
  sectionNotes?: string[];
  /** the largest distance (mm) of a section point from the smooth surface of the cage the sections give; null when the cage was edited by hand */
  residual?: number | null;
  /** the kernel's report of this feature, null until it has built */
  report: PanelReport | null;
}
export interface PanelReport { faces: number; exactFaces: number; normalDeviation?: number; thicknessMin?: number; thicknessMax?: number; thickness?: number; fromSections: boolean }

export type SubdDisplay = 'both' | 'cage' | 'skin';

export interface SubdPanelProps {
  panel?: PanelToolsProps;
  display?: SubdDisplay; onDisplay?(d: SubdDisplay): void;
  mode: CageMode; onMode(m: CageMode): void;
  selected: number; onClear(): void;
  step: string; onStep(v: string): void; onMove(axis: 0 | 1 | 2, sign: 1 | -1): void;
  softRadius?: string; onSoftRadius?(v: string): void;
  slideOnMesh?: boolean; onSlideOnMesh?(on: boolean): void;
  dist: string; onDist(v: string): void; onExtrude(): void; canExtrude: boolean;
  onLoop(): void; canLoop: boolean;
  onCrease(on: boolean): void; canCrease: boolean;
  /** Edges mode: grow the picked edges to their loops or rings */
  onGrow?(kind: 'loop' | 'ring'): void; canGrow?: boolean;
  /** select every creased edge */
  onCreased?(): void; canCreased?: boolean;
  /** Faces mode: delete the picked faces (the reason it was refused, if it was) */
  onDelete?(): void; canDelete?: boolean; deleteProblem?: string | null;
  /** the crease weight the picked edges share, 0 (smooth) to 1 (full crease); null when they differ or none is picked */
  weight?: number | null; onWeight?(w: number): void;
  /** a plain closed SubD solid: cut it in half at a plane and mirror the half back */
  half?: { plane: 'xz' | 'yz' | 'xy'; onPlane(p: 'xz' | 'yz' | 'xy'): void; onRun(): void; problem: string | null };
  level: number; onLevel(n: number): void;
  shrinkwrap?: { offset: string; onOffset(v: string): void; onRun(): void; busy?: boolean };
  problems: string[];
  onDone(): void;
}

const AXES = ['X', 'Y', 'Z'] as const;
const MODES: CageMode[] = ['point', 'edge', 'face'];
const DISPLAYS: SubdDisplay[] = ['both', 'cage', 'skin'];
const modeLabel = (m: CageMode): string => (m === 'point' ? t('subd.mode.point') : m === 'edge' ? t('subd.mode.edge') : t('subd.mode.face'));
const displayLabel = (d: SubdDisplay): string => (d === 'both' ? t('subd.view.both') : d === 'cage' ? t('subd.view.cage') : t('subd.view.skin'));
const hintFor = (m: CageMode): string => (m === 'point' ? t('subd.hint.point') : m === 'edge' ? t('subd.hint.edge') : t('subd.hint.face'));

/** Crease weight: drag shows the value, the release is one edit (one undo step); mixed edges show a dash until moved. */
function WeightRow(p: { weight: number | null; disabled: boolean; onWeight(w: number): void }) {
  const [draft, setDraft] = useState<number | null>(null);
  useEffect(() => setDraft(null), [p.weight]);
  const shown = draft ?? p.weight;
  return (
    <div class="subd-smooth subd-weight" title={t('subd.crease.weight.tip')}>
      <span class="fedit-fld-label">{t('subd.crease.weight')}</span>
      <input type="range" min="0" max="1" step="0.05" value={shown ?? 1} disabled={p.disabled} aria-label={t('subd.crease.weight')}
        onInput={(e) => setDraft(Number(e.currentTarget.value))} onChange={(e) => p.onWeight(Number(e.currentTarget.value))} />
      <span class="subd-smooth-val" data-testid="subd-weight">{shown === null ? '–' : shown.toFixed(2)}</span>
    </div>
  );
}

export function SubdPanel(p: SubdPanelProps) {
  const num = (v: string, on: (v: string) => void, label: string, unit = 'mm') => (
    <label class="fedit-fld"><span class="fedit-fld-label">{label}</span>
      <span class="fedit-num"><input type="text" inputMode="decimal" value={v} onInput={(e) => on(e.currentTarget.value)} aria-label={label} /><span class="fedit-unit">{unit}</span></span>
    </label>
  );
  return (
    <div class="fedit prop-wizard subd-panel" role="dialog" aria-label={t('subd.title')} data-testid="subd-panel" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') p.onDone(); }}>
      <div class="fedit-head">
        <Icon name="add-subd-box" size={22} class="fedit-icon" />
        <div class="fedit-title">{t('subd.title')}</div>
        <button type="button" class="fedit-confirm" onClick={p.onDone} title={t('subd.done')} aria-label={t('subd.done')}><Icon name="check" size={20} /></button>
      </div>
      {p.onDisplay ? (
        <EditorSection id="subd.view" title={t('subd.sec.view')}>
          <div class="fedit-seg subd-seg" role="radiogroup" aria-label={t('subd.view')}>
            {DISPLAYS.map((d) => <button key={d} type="button" class={'fedit-seg-btn' + ((p.display ?? 'both') === d ? ' on' : '')} role="radio" aria-checked={(p.display ?? 'both') === d} data-display={d} onClick={() => p.onDisplay!(d)}>{displayLabel(d)}</button>)}
          </div>
        </EditorSection>
      ) : null}
      <EditorSection id="subd.selection" title={t('subd.sec.selection')} help={t('subd.help')}>
        <div class="fedit-seg subd-seg" role="radiogroup" aria-label={t('subd.mode')}>
          {MODES.map((m) => <button key={m} type="button" class={'fedit-seg-btn' + (p.mode === m ? ' on' : '')} role="radio" aria-checked={p.mode === m} data-mode={m} onClick={() => p.onMode(m)}>{modeLabel(m)}</button>)}
        </div>
        <div class="subd-status" data-testid="subd-selected">
          <span>{p.selected ? t('subd.selected', { n: p.selected }) : hintFor(p.mode)}</span>
          {p.selected ? <button type="button" class="btn ghost" data-act="clear" onClick={p.onClear}>{t('subd.clear')}</button> : null}
        </div>
        {p.mode === 'edge' && p.onGrow ? (
          <div class="fedit-actions" data-testid="subd-grow">
            <button type="button" class="btn" disabled={!p.canGrow} data-act="grow-loop" title={p.canGrow ? t('subd.grow.loop.tip') : t('subd.crease.need')} onClick={() => p.onGrow!('loop')}>{t('subd.grow.loop')}</button>
            <button type="button" class="btn" disabled={!p.canGrow} data-act="grow-ring" title={p.canGrow ? t('subd.grow.ring.tip') : t('subd.crease.need')} onClick={() => p.onGrow!('ring')}>{t('subd.grow.ring')}</button>
            {p.onCreased ? <button type="button" class="btn" disabled={!p.canCreased} data-act="select-creased" title={p.canCreased ? t('subd.creased.tip') : t('subd.cmd.noCreases')} onClick={p.onCreased}>{t('subd.creased')}</button> : null}
          </div>
        ) : null}
      </EditorSection>
      <EditorSection id="subd.move" title={t('subd.sec.move')}>
        {!p.selected ? <div class="thread-hint" role="status" data-testid="subd-move-need">{t('subd.move.need')}</div> : null}
        {num(p.step, p.onStep, t('subd.move.step'))}
        {p.onSoftRadius ? num(p.softRadius ?? '0', p.onSoftRadius, t('subd.move.soft')) : null}
        {p.onSlideOnMesh ? (
          <label class="fedit-fld sk3d-check" data-path="slideOnMesh" title={t('subd.move.slideMesh.tip')}>
            <input type="checkbox" checked={!!p.slideOnMesh} data-act="slide-mesh" aria-label={t('subd.move.slideMesh')} onChange={(e) => p.onSlideOnMesh!(e.currentTarget.checked)} />
            <span>{t('subd.move.slideMesh')}</span>
          </label>
        ) : null}
        <div class="subd-axes" aria-label={t('subd.move')}>
          {AXES.map((a, i) => (
            <div key={a} class="subd-axis-row">
              <span class="subd-axis-name">{a}</span>
              <button type="button" class="fedit-card-btn" disabled={!p.selected} data-move={`-${a}`} title={t('subd.move.dir', { dir: `-${a}` })} onClick={() => p.onMove(i as 0 | 1 | 2, -1)}>&minus;</button>
              <button type="button" class="fedit-card-btn" disabled={!p.selected} data-move={`+${a}`} title={t('subd.move.dir', { dir: `+${a}` })} onClick={() => p.onMove(i as 0 | 1 | 2, 1)}>+</button>
            </div>
          ))}
        </div>
      </EditorSection>
      {p.mode === 'face' ? (
        <EditorSection id="subd.shape" title={t('subd.sec.shape')}>
          {num(p.dist, p.onDist, t('subd.extrude.dist'))}
          <button type="button" class="fedit-card-btn subd-wide" disabled={!p.canExtrude} title={p.canExtrude ? undefined : t('subd.extrude.need')} data-act="extrude" onClick={p.onExtrude}>{t('subd.extrude.go')}</button>
          {p.onDelete ? <button type="button" class="fedit-card-btn subd-wide" disabled={!p.canDelete} title={p.canDelete ? t('subd.delete.tip') : t('subd.delete.need')} data-act="delete-faces" onClick={p.onDelete}>{t('subd.delete.go')}</button> : null}
          {p.deleteProblem ? <div class="thread-hint" role="status" data-testid="subd-delete-problem">{p.deleteProblem}</div> : null}
        </EditorSection>
      ) : null}
      {p.mode === 'edge' ? (
        <>
          <EditorSection id="subd.shape" title={t('subd.sec.shape')}>
            <button type="button" class="fedit-card-btn subd-wide" disabled={!p.canLoop} title={p.canLoop ? undefined : t('subd.loop.need')} data-act="loop" onClick={p.onLoop}>{t('subd.loop')}</button>
          </EditorSection>
          <EditorSection id="subd.crease" title={t('subd.crease')}>
            <div class="subd-seg">
              <button type="button" class="fedit-card-btn" disabled={!p.canCrease} title={p.canCrease ? undefined : t('subd.crease.need')} data-act="crease" onClick={() => p.onCrease(true)}>{t('subd.crease.on')}</button>
              <button type="button" class="fedit-card-btn" disabled={!p.canCrease} data-act="uncrease" onClick={() => p.onCrease(false)}>{t('subd.crease.off')}</button>
            </div>
            {p.onWeight ? <WeightRow weight={p.canCrease ? p.weight ?? null : null} disabled={!p.canCrease} onWeight={p.onWeight} /> : null}
          </EditorSection>
        </>
      ) : null}
      {p.half && !p.panel?.mirror ? (
        <EditorSection id="subd.half" title={t('subd.half')} help={t('subd.half.tip')}>
          <label class="fedit-fld">
            <span class="fedit-fld-label">{t('subd.panel.plane')}</span>
            <select value={p.half.plane} aria-label={t('subd.panel.plane')} data-path="halfPlane" onChange={(e) => p.half!.onPlane(e.currentTarget.value as 'xz' | 'yz' | 'xy')}>
              <option value="xz">{t('subd.panel.plane.xz')}</option><option value="yz">{t('subd.panel.plane.yz')}</option><option value="xy">{t('subd.panel.plane.xy')}</option>
            </select>
          </label>
          <button type="button" class="fedit-card-btn subd-wide" data-act="halfmirror" onClick={p.half.onRun}>{t('subd.half.go')}</button>
          {p.half.problem ? <div class="thread-hint" role="status" data-testid="subd-half-problem">{p.half.problem}</div> : null}
        </EditorSection>
      ) : null}
      <EditorSection id="subd.smoothing" title={t('subd.sec.smoothing')} help={t('subd.level.tip')}>
        <div class="subd-smooth">
          <input type="range" min="1" max="4" step="1" value={p.level} onInput={(e) => p.onLevel(Number(e.currentTarget.value))} aria-label={t('subd.level')} />
          <span class="subd-smooth-val" data-testid="subd-level">{p.level}</span>
        </div>
      </EditorSection>
      {p.shrinkwrap ? (
        <EditorSection id="subd.shrinkwrap" title={t('subd.sec.shrinkwrap')}>
          {num(p.shrinkwrap.offset, p.shrinkwrap.onOffset, t('subd.shrinkwrap.offset'))}
          <button type="button" class="fedit-card-btn prop-create subd-wide" data-act="shrinkwrap" disabled={!!p.shrinkwrap.busy} title={t('subd.shrinkwrap.tip')} onClick={p.shrinkwrap.onRun}>{t('subd.shrinkwrap.go')}</button>
        </EditorSection>
      ) : null}
      {p.panel ? <PanelSection p={p.panel} num={num} /> : null}
      {p.problems.length ? <div class="thread-fit bad" role="alert" data-testid="subd-problem">{t('subd.problem', { why: p.problems[0] })}</div> : null}
      <div class="prop-nav">
        <button type="button" class="fedit-card-btn prop-create" data-act="done" onClick={p.onDone}>{t('subd.done')}</button>
      </div>
    </div>
  );
}

const PLANES: Array<['xz' | 'yz' | 'xy', () => string]> = [['xz', () => t('subd.panel.plane.xz')], ['yz', () => t('subd.panel.plane.yz')], ['xy', () => t('subd.panel.plane.xy')]];
const mm = (v: number): string => (v === 0 ? '0' : v >= 0.01 ? String(+v.toPrecision(3)) : v.toExponential(1));

/** The body-panel tools: mirror, thickness, the kernel's report with its plain limits, and Rebuild from sections. */
function PanelSection(props: { p: PanelToolsProps; num(v: string, on: (v: string) => void, label: string, unit?: string): JSX.Element }) {
  const { p, num } = props;
  const r = p.report;
  const thin = Number(p.thickness) > 0;
  return (
    <EditorSection id="subd.panel" title={t('subd.sec.panel')} help={t('subd.panel.help')}>
      <label class="fedit-fld" data-path="mirror">
        <span class="fedit-fld-label">{t('subd.panel.mirror')}</span>
        <input type="checkbox" checked={p.mirror} disabled={!p.mirror && !!p.mirrorProblem} aria-label={t('subd.panel.mirror')} data-act="mirror" onChange={(e) => p.onMirror(e.currentTarget.checked)} />
      </label>
      {p.mirror ? (
        <label class="fedit-fld" data-path="plane">
          <span class="fedit-fld-label">{t('subd.panel.plane')}</span>
          <select value={p.plane} aria-label={t('subd.panel.plane')} onChange={(e) => p.onPlane(e.currentTarget.value as 'xz' | 'yz' | 'xy')}>
            {PLANES.map(([id, label]) => <option key={id} value={id}>{label()}</option>)}
          </select>
        </label>
      ) : null}
      {p.mirrorProblem ? <div class="thread-hint" role="status" data-testid="subd-mirror-problem">{p.mirrorProblem}</div> : null}
      {p.mirror && p.mirrorApart ? <div class="thread-hint" role="status" data-testid="subd-mirror-apart">{t('subd.panel.mirrorApart')}</div> : null}
      {num(p.thickness, p.onThickness, t('subd.panel.thickness'))}
      {thin ? (
        <>
          <label class="fedit-fld" data-path="side">
            <span class="fedit-fld-label">{t('subd.panel.side')}</span>
            <select value={p.side} aria-label={t('subd.panel.side')} onChange={(e) => p.onSide(e.currentTarget.value as 'back' | 'front')}>
              <option value="back">{t('subd.panel.side.back')}</option>
              <option value="front">{t('subd.panel.side.front')}</option>
            </select>
          </label>
          {p.onRelaxThickness ? (
            <button type="button" class="fedit-card-btn subd-wide" data-act="relax-thickness" title={t('subd.panel.relaxThick.tip')} onClick={p.onRelaxThickness}>{t('subd.panel.relaxThick')}</button>
          ) : null}
        </>
      ) : <div class="thread-hint">{t('subd.panel.sheet')}</div>}
      {r ? (
        <div class="subd-report" data-testid="subd-report">
          <div>{t('subd.rep.faces', { faces: r.faces, exact: r.exactFaces })}</div>
          {r.normalDeviation !== undefined ? <div>{t('subd.rep.shape', { dev: mm(r.normalDeviation) })}</div> : null}
          {thin && r.thicknessMin !== undefined && r.thicknessMax !== undefined ? <div>{mm(r.thicknessMin) === mm(r.thicknessMax) ? t('subd.rep.thickOne', { v: mm(r.thicknessMin), t: mm(r.thickness ?? Number(p.thickness)) }) : t('subd.rep.thick', { min: mm(r.thicknessMin), max: mm(r.thicknessMax), t: mm(r.thickness ?? Number(p.thickness)) })}</div> : null}
          <div class="thread-hint">{t('subd.limit.measured')}</div>
          {r.fromSections ? <div class="thread-hint">{t('subd.limit.sections')}</div> : null}
          {p.residual != null ? <div data-testid="subd-residual">{t('subd.rep.residual', { v: p.residual >= 0.01 ? String(+p.residual.toPrecision(2)) : p.residual < 1e-9 ? '0' : p.residual.toExponential(1) })}</div> : null}
          {(p.sectionNotes ?? []).map((n, i) => <div key={i} class="thread-fit bad" role="status" data-testid="subd-section-note">{n}</div>)}
          {thin ? <div class="thread-hint">{t('subd.limit.thin')}</div> : null}
        </div>
      ) : null}
      {p.canRebuild ? (
        <>
          <button type="button" class={'fedit-card-btn subd-wide' + (p.armed ? ' on' : '')} data-act="rebuild" onClick={p.onRebuild}>{p.armed ? t('subd.panel.rebuildConfirm') : t('subd.panel.rebuild')}</button>
          <div class="thread-hint" data-testid="subd-rebuild-warning">{t(p.edited ? 'subd.panel.rebuildWarnEdited' : 'subd.panel.rebuildWarn')}</div>
        </>
      ) : null}
      {p.rebuildProblem ? <div class="thread-fit bad" role="alert" data-testid="subd-rebuild-problem">{p.rebuildProblem}</div> : null}
    </EditorSection>
  );
}
