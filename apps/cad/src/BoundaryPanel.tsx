// The Boundary surface panel: two "U curves" (required) and two "V curves" (optional), each row picked in the view or cleared.
import { Fragment, type JSX } from 'preact';
import { useContext, useEffect } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import { RefHoverContext, EditorSection as Section } from '@kit/ui';
import { SideName, SideTags } from './BoundarySides';
import { BOUNDARY_CONTINUITIES, BOUNDARY_DEFAULTS, boundaryReadout, readoutNumber, type BoundaryContinuity } from './boundaryRules';
import { boundaryStateFor, isSheetEdge, nextSlot, notePick, setSlot, slotName, slotRows, toSlots, toWire, type Slots } from './boundarySlots';
import { Num, type ThinActions } from './FeatureOptions';
import { t } from './i18n';

type Wire = Record<string, unknown>;

export function BoundarySurfaceOptions(p: { eff: Wire; change: (patch: Wire) => void; doc: PartDoc | null; actions?: ThinActions; pickingPath?: string | null; onPick?(path: string): void }): JSX.Element {
  const { eff } = p;
  const id = String(eff.id ?? '');
  const s = toSlots(eff);
  const st = boundaryStateFor(id);
  const rh = useContext(RefHoverContext);
  const change = (next: Slots) => p.change({ ...next });
  const put = <K extends keyof Slots>(key: K, k: number, v: Slots[K][number]) => change({ ...s, [key]: (s[key] as unknown[]).map((x, i) => (i === k ? v : x)) } as Slots);
  // a panel opened with an empty row asks for it at once
  useEffect(() => { const k = nextSlot(s.boundaries); if (eff.draftNew && k !== null && !p.pickingPath) p.onPick?.(`boundaries.${k}`); }, [id]);
  const readout = toWire(s) ? boundaryReadout(p.actions?.marker?.(id)) : null;
  const angle = (k: number): number | null => { if (!readout) return null; const i = readout.angles.findIndex((_, n) => slotRows(s, [n])[0] === k); return i < 0 ? null : readout.angles[i]; };
  const row = (k: number) => {
    const r = s.boundaries[k], path = `boundaries.${k}`, picking = p.pickingPath === path, deg = angle(k);
    return (
      <Fragment key={k}>
        <div class={'fedit-order-row' + (st.fault?.rows.includes(k) ? ' bad' : '')} data-index={k} data-slot={slotName(k)}>
          <span class="fedit-order-n">{slotName(k)}</span>
          {r ? <SideName doc={p.doc} r={r} i={k} /> : <span class="fedit-ref-text empty">{t(picking ? 'opt.boundary.clickCurve' : k % 2 ? 'opt.boundary.auto' : 'opt.boundary.needed')}</span>}
          {p.onPick ? <button type="button" class={'fedit-pick' + (picking ? ' on' : '')} data-act={`pick-${k}`} aria-pressed={picking} onClick={() => p.onPick!(path)}>{picking ? t('ui.editor.pickDone') : t('ui.editor.pick', undefined, 'Pick')}</button> : null}
          {r ? <button type="button" class="fedit-pick" data-act={`clear-${k}`} onClick={() => { notePick(id, k, null); rh?.hover?.(path, null); change(setSlot(s, k, null)); }}>{t('opt.boundary.clear')}</button> : null}
        </div>
        {r ? (
          <div class="fedit-order-row" data-index={k} data-sub="continuity">
            <span class="fedit-order-n" />
            <select data-path={`continuity.${k}`} title={t('opt.boundary.continuity')} value={s.continuity[k]} onChange={(e) => { st.auto.delete(k); st.fell.delete(k); put('continuity', k, (e.currentTarget as HTMLSelectElement).value as BoundaryContinuity); }}>
              {BOUNDARY_CONTINUITIES.map((c) => <option key={c} value={c}>{t(c === 'G0' ? 'opt.boundary.G0' : 'opt.boundary.G1')}</option>)}
            </select>
          </div>
        ) : null}
        {r && st.fell.has(k) ? <div class="fedit-hint-line" data-note={`fell.${k}`}>{t('opt.boundary.fell')}</div> : null}
        {r && s.continuity[k] === 'G1' ? <Num name={`magnitude.${k}`} label={t('opt.boundary.magnitude')} value={s.magnitude[k]} unit="" plain onChange={(v) => put('magnitude', k, v as number | string)} /> : null}
        {r && s.continuity[k] === 'G1' && !isSheetEdge(r) ? (
          <div class="fedit-order-row" data-index={k} data-sub="neighbour">
            <span class="fedit-order-n" /><input type="text" data-path={`neighbours.${k}`} placeholder={t('opt.boundary.neighbour')} title={t('opt.boundary.neighbourNote')} value={s.neighbours[k] ?? ''} onChange={(e) => put('neighbours', k, (e.currentTarget as HTMLInputElement).value.trim() || null)} />
          </div>
        ) : null}
        {r && s.continuity[k] === 'G1' && deg !== null ? <div class="fedit-hint-line fedit-readout" data-readout={`angle.${k}`}>{t('opt.boundary.angle', { deg: readoutNumber(deg) })}</div> : null}
      </Fragment>
    );
  };
  const num = (key: 'tolerance' | 'gapTolerance' | 'angleTolerance', unit: string) =>
    <Num name={key} label={key === 'tolerance' ? t('opt.boundary.tolerance') : key === 'gapTolerance' ? t('opt.boundary.gapTolerance') : t('opt.boundary.angleTolerance')} value={eff[key] ?? BOUNDARY_DEFAULTS[key]} unit={unit} plain onChange={(v) => p.change({ [key]: v })} />;
  return (
    <>
      <Section id="boundaryU" title={t('opt.section.boundaryU')}>
        <div class="fedit-order" data-path="boundaries"><SideTags refs={s.boundaries} view={p.actions?.view} bad={st.fault?.at} />{row(0)}{row(2)}</div>
      </Section>
      <Section id="boundaryV" title={t('opt.section.boundaryV')}>
        <div class="fedit-order">{row(1)}{row(3)}</div>
        {s.boundaries[0] && s.boundaries[2] && !s.boundaries[1] !== !s.boundaries[3] ? <div class="fedit-note fedit-warn" role="alert" data-note="oneV">{t('opt.boundary.oneV')}</div> : null}
        <div class="fedit-hint-line">{t('opt.boundary.note')}</div>
      </Section>
      {readout && readout.deviation !== null ? (
        <Section id="boundaryResult" title={t('opt.section.boundaryResult')}>
          <div class="fedit-hint-line" data-readout="deviation">{t('opt.boundary.deviation', { mm: readoutNumber(readout.deviation) })}</div>
        </Section>
      ) : null}
      <Section id="boundaryTol" title={t('opt.section.boundaryTol')}>
        {num('tolerance', 'mm')}
        {num('gapTolerance', 'mm')}
        {num('angleTolerance', '°')}
      </Section>
    </>
  );
}
