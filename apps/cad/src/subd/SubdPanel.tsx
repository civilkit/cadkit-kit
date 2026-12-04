// The Edit SubD card: pick mode, what is selected and the edits of the cage (move by a typed step along an axis, extrude faces, insert an edge loop,
// crease, smoothing level). Every button gives the feature one edit (one undo step); the maths is in edit.ts and the picking in the viewport.
import type { CageMode } from '@kit/viewport';
import { EditorSection, Icon } from '@kit/ui';
import { t } from '../i18n';

export interface SubdPanelProps {
  mode: CageMode; onMode(m: CageMode): void;
  selected: number; onClear(): void;
  step: string; onStep(v: string): void; onMove(axis: 0 | 1 | 2, sign: 1 | -1): void;
  dist: string; onDist(v: string): void; onExtrude(): void; canExtrude: boolean;
  onLoop(): void; canLoop: boolean;
  onCrease(on: boolean): void; canCrease: boolean;
  level: number; onLevel(n: number): void;
  problems: string[];
  onDone(): void;
}

const AXES = ['X', 'Y', 'Z'] as const;
const MODES: CageMode[] = ['point', 'edge', 'face'];
const modeLabel = (m: CageMode): string => (m === 'point' ? t('subd.mode.point') : m === 'edge' ? t('subd.mode.edge') : t('subd.mode.face'));
const hintFor = (m: CageMode): string => (m === 'point' ? t('subd.hint.point') : m === 'edge' ? t('subd.hint.edge') : t('subd.hint.face'));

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
        <button type="button" class="fedit-cancel" onClick={p.onDone} title={t('subd.done')} aria-label={t('subd.done')}><Icon name="close" size={20} /></button>
      </div>
      <EditorSection id="subd.selection" title={t('subd.sec.selection')} help={t('subd.help')}>
        <div class="subd-seg" role="radiogroup" aria-label={t('subd.mode')}>
          {MODES.map((m) => <button key={m} type="button" class={'fedit-card-btn' + (p.mode === m ? ' on' : '')} role="radio" aria-checked={p.mode === m} data-mode={m} onClick={() => p.onMode(m)}>{modeLabel(m)}</button>)}
        </div>
        <div class="subd-status" data-testid="subd-selected">
          <span>{p.selected ? t('subd.selected', { n: p.selected }) : hintFor(p.mode)}</span>
          {p.selected ? <button type="button" class="subd-clear" onClick={p.onClear}>{t('subd.clear')}</button> : null}
        </div>
      </EditorSection>
      <EditorSection id="subd.move" title={t('subd.sec.move')}>
        {num(p.step, p.onStep, t('subd.move.step'))}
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
          </EditorSection>
        </>
      ) : null}
      <EditorSection id="subd.smoothing" title={t('subd.sec.smoothing')} help={t('subd.level.tip')}>
        <div class="subd-smooth">
          <input type="range" min="1" max="4" step="1" value={p.level} onInput={(e) => p.onLevel(Number(e.currentTarget.value))} aria-label={t('subd.level')} />
          <span class="subd-smooth-val" data-testid="subd-level">{p.level}</span>
        </div>
      </EditorSection>
      {p.problems.length ? <div class="thread-fit bad" role="alert" data-testid="subd-problem">{t('subd.problem', { why: p.problems[0] })}</div> : null}
      <div class="prop-nav">
        <button type="button" class="fedit-card-btn prop-create" data-act="done" onClick={p.onDone}>{t('subd.done')}</button>
      </div>
    </div>
  );
}
