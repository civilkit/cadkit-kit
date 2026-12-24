// The Tray wizard: one panel over the gridTray() helper of the Script tab. Size in grid units (or the inside size of a drawer, which says how many units it takes and can fill the
// length), the scoop radius, the end walls, wall and floor, magnet holes, the printer bed (the part is checked against it) and where the tray stands. Every change goes to onDraft with
// the whole record (the app previews it live in the viewport, debounced by the controller); Add tray commits the features as one tree folder, Escape / the cross cancels. Rules: tray.ts.
import { useEffect, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { PanelHint } from '@kit/ui';
import { t } from './i18n';
import { WizardCard, WizMode, WizSection, WizNum, WizSelect, WizSeg, WizCheck, WizNote, WizFacts, WizIssue, WizPlacement } from './wizards/WizardKit';
import { PRINTERS, TRAY_ENDS, TRAY_KINDS, drawerFit, fillDrawerLength, trayIssue, traySummary, withChange, type TrayParams } from './tray';

export interface TrayWizardProps {
  params: TrayParams;
  /** The document already holds features: the new tray is kept apart from them (shown as a note). */
  hasOthers?: boolean;
  onDraft(next: TrayParams): void;
  onApply(next: TrayParams): void;
  onCancel(): void;
  /** The live preview's failure, or null when it is current. */
  hint?: string | null;
}

export function TrayWizard(p: TrayWizardProps): JSX.Element {
  const [draft, setDraft] = useState<TrayParams>(p.params);
  useEffect(() => { p.onDraft(draft); }, []);
  const issue = trayIssue(draft);
  const change = (patch: Partial<TrayParams>): void => {
    const next = withChange(draft, patch);
    setDraft(next);
    if (!trayIssue(next)) p.onDraft(next);
  };
  const apply = (): void => { if (!issue) p.onApply(draft); };
  const isTray = draft.kind === 'tray';
  const s = issue ? null : traySummary(draft);
  const fit = drawerFit(draft);
  const filled = fillDrawerLength(draft);
  const canFill = !!fit && (filled.lengthUnits !== draft.lengthUnits || filled.heightUnits !== draft.heightUnits);
  const yesNo = (on: boolean, label: string) => (on ? label : '');
  return (
    <WizardCard name="tray" icon="add-tray" title={t('tray.title')} help="wizard:tray" applyLabel={t('tray.apply')} blocked={issue ? t('tray.blockedTip') : null} onApply={apply} onCancel={p.onCancel}>
      <WizMode>
        <WizSeg name="kind" label={t('tray.kind')} tip={t('tray.kindTip')} value={draft.kind} options={TRAY_KINDS.map((v) => [v, t('tray.kind.' + v)] as const)} onChange={(v) => change({ kind: v as TrayParams['kind'] })} />
      </WizMode>
      <WizSection id="tray.size" title={t('tray.size')} summary={`${draft.widthUnits} x ${draft.lengthUnits}${isTray ? ' x ' + draft.heightUnits : ''}`} help={t('tray.unitsTip')}>
        <WizNum name="widthUnits" cap={20} label={t('tray.widthUnits')} min={0.5} value={draft.widthUnits} tip={t('tray.unitsTip')} onChange={(v) => change({ widthUnits: v })} />
        <WizNum name="lengthUnits" cap={20} label={t('tray.lengthUnits')} min={0.5} value={draft.lengthUnits} tip={t('tray.unitsTip')} onChange={(v) => change({ lengthUnits: v })} />
        {isTray ? <WizNum name="heightUnits" cap={30} label={t('tray.heightUnits')} min={1} integer value={draft.heightUnits} tip={t('tray.heightTip')} onChange={(v) => change({ heightUnits: v })} /> : null}
        {s ? (isTray
          ? <WizFacts testid="tray-summary" rows={[[t('tray.fact.outside'), `${s.width} x ${s.length} x ${s.height} mm`], [t('tray.fact.cavity'), `${s.inner} wide, ${s.depth} deep`], [t('tray.fact.plastic'), `${s.volume} mm³`]]} />
          : <WizFacts testid="tray-summary" rows={[[t('tray.fact.outside'), `${s.width} x ${s.length} x ${s.height} mm`]]} />) : null}
      </WizSection>
      <WizSection id="tray.shape" title={t('tray.section.shape')} help={isTray ? t('tray.notIncluded') : t('tray.splitTip')}
        summary={isTray ? [t('tray.endWalls.' + draft.endWalls), yesNo(draft.foot, t('tray.foot')), yesNo(draft.magnets, t('tray.magnets'))].filter(Boolean).join(', ') : `${draft.base} mm`}>
        {isTray ? <WizNum name="scoopRadius" label={t('tray.scoopRadius')} unit="mm" min={0} value={draft.scoopRadius} tip={t('tray.scoopRadiusTip')} onChange={(v) => change({ scoopRadius: v })} /> : null}
        {isTray ? <WizSelect name="endWalls" label={t('tray.endWalls')} tip={t('tray.endWallsTip')} value={draft.endWalls} options={TRAY_ENDS.map((v) => [v, t('tray.endWalls.' + v)] as const)} onChange={(v) => change({ endWalls: v as TrayParams['endWalls'] })} /> : null}
        {isTray ? <WizNum name="wall" label={t('tray.wall')} unit="mm" min={0.4} value={draft.wall} tip={t('tray.wallTip')} onChange={(v) => change({ wall: v })} /> : null}
        {isTray ? <WizNum name="floor" label={t('tray.floor')} unit="mm" min={0.4} value={draft.floor} tip={t('tray.floorTip')} onChange={(v) => change({ floor: v })} /> : null}
        {!isTray ? <WizNum name="base" label={t('tray.base')} unit="mm" min={0.4} value={draft.base} tip={t('tray.baseTip')} onChange={(v) => change({ base: v })} /> : null}
        {!isTray ? <WizNum name="clearance" label={t('tray.clearance')} unit="mm" min={0} max={0.5} value={draft.clearance} tip={t('tray.clearanceTip')} onChange={(v) => change({ clearance: v })} /> : null}
        <WizNum name="cornerRadius" label={t('tray.cornerRadius')} unit="mm" min={0} value={draft.cornerRadius} tip={t('tray.cornerRadiusTip')} onChange={(v) => change({ cornerRadius: v })} />
        {isTray ? <WizCheck name="foot" label={t('tray.foot')} tip={t('tray.footTip')} value={draft.foot} onChange={(v) => change({ foot: v })} /> : null}
        {isTray ? <WizCheck name="magnets" label={t('tray.magnets')} tip={t('tray.magnetsTip')} value={draft.magnets} onChange={(v) => change({ magnets: v })} /> : null}
        {isTray ? <WizNote testid="tray-not-included" tip={t('tray.notIncluded')}>{t('tray.notIncludedShort')}</WizNote> : null}
        {!isTray ? <WizCheck name="split" label={t('tray.split')} tip={t('tray.splitTip')} value={draft.split} onChange={(v) => change({ split: v })} /> : null}
      </WizSection>
      <WizSection id="tray.drawer" title={t('tray.drawer')} defaultClosed summary={draft.drawerWidth || draft.drawerDepth ? `${draft.drawerWidth} x ${draft.drawerDepth}${draft.drawerHeight ? ' x ' + draft.drawerHeight : ''} mm` : t('tray.drawerNone')} help={t('tray.drawerTip')}>
        <WizNum name="drawerWidth" label={t('tray.drawerWidth')} unit="mm" min={0} value={draft.drawerWidth} tip={t('tray.drawerTip')} onChange={(v) => change({ drawerWidth: v })} />
        <WizNum name="drawerDepth" label={t('tray.drawerDepth')} unit="mm" min={0} value={draft.drawerDepth} tip={t('tray.drawerTip')} onChange={(v) => change({ drawerDepth: v })} />
        <WizNum name="drawerHeight" label={t('tray.drawerHeight')} unit="mm" min={0} value={draft.drawerHeight} tip={t('tray.drawerTip')} onChange={(v) => change({ drawerHeight: v })} />
        <WizCheck name="halfUnits" label={t('tray.halfUnits')} value={draft.halfUnits} onChange={(v) => change({ halfUnits: v })} />
        {fit ? (
          <WizNote testid="tray-fit">
            {t('tray.fit', {
              widthUnits: fit.widthUnits, lengthUnits: fit.lengthUnits, leftWidth: fit.leftWidth, leftDepth: fit.leftDepth,
              height: fit.heightUnits > 0 ? t('tray.fitHeight', { heightUnits: fit.heightUnits }) : '', leftHeight: fit.heightUnits > 0 ? t('tray.fitLeftHeight', { leftHeight: fit.leftHeight }) : '',
            })}
          </WizNote>
        ) : null}
        {fit ? <button type="button" class="btn" data-testid="tray-fill" disabled={!canFill} title={t('tray.fillLengthTip')} onClick={() => change({ lengthUnits: filled.lengthUnits, heightUnits: filled.heightUnits })}>{t('tray.fillLength')}</button> : null}
        {s && s.fitsDrawer !== null ? <div class={s.fitsDrawer ? 'thread-hint wiz-note' : 'thread-fit warn'} data-testid="tray-fits">{t(s.fitsDrawer ? 'tray.fitsYes' : 'tray.fitsNo')}</div> : null}
      </WizSection>
      <WizSection id="tray.printer" title={t('tray.section.printer')} summary={s && draft.bed > 0 ? (s.tooLong ? t('tray.bedTooLongShort') : t('tray.bedFitsShort', { bed: draft.bed })) : undefined}>
        <WizSelect name="printer" label={t('tray.printer')} value={draft.printer} options={PRINTERS.map((x) => [x.id, x.id === 'custom' ? t('tray.printer.custom', undefined, x.name) : `${x.name} (${x.bed} mm)`] as const)} onChange={(v) => change({ printer: v as TrayParams['printer'] })} />
        <WizNum name="bed" label={t('tray.bed')} unit="mm" min={0} value={draft.bed} tip={t('tray.bedTip')} onChange={(v) => change({ bed: v })} />
        {s && !isTray && s.pieces > 1 ? <WizNote testid="tray-pieces">{t('tray.pieces', { pieces: s.pieces, pieceWidth: s.pieceWidth, pieceLength: s.pieceLength })}</WizNote> : null}
        {s && draft.bed > 0 ? <div class={s.tooLong ? 'thread-fit warn' : 'thread-hint wiz-note'} data-testid="tray-bed">{t(s.tooLong ? 'tray.bedTooLong' : 'tray.bedFits', { longest: s.longest, bed: draft.bed })}</div> : null}
      </WizSection>
      <WizSection id="tray.grid" title={t('tray.grid')} defaultClosed summary={`${draft.pitch} mm${isTray ? ' / ' + draft.unitHeight + ' mm' : ''}`} help={t('tray.gridTip')}>
        <WizNum name="pitch" label={t('tray.pitch')} unit="mm" min={1} value={draft.pitch} onChange={(v) => change({ pitch: v })} />
        {isTray ? <WizNum name="unitHeight" label={t('tray.unitHeight')} unit="mm" min={0.5} value={draft.unitHeight} onChange={(v) => change({ unitHeight: v })} /> : null}
        {isTray ? <WizNum name="tolerance" label={t('tray.tolerance')} unit="mm" min={0} value={draft.tolerance} tip={t('tray.toleranceTip')} onChange={(v) => change({ tolerance: v })} /> : null}
      </WizSection>
      <WizPlacement id="tray" title={t('tray.position')} tip={t('tray.positionTip')} origin={draft.origin} onOrigin={(o) => change({ origin: o })}>
        <label class="fedit-fld" data-path="name">
          <span class="fedit-fld-label">{t('tray.name')}</span>
          <input type="text" value={draft.name} aria-label={t('tray.name')} onInput={(e) => change({ name: (e.currentTarget as HTMLInputElement).value })} />
        </label>
        {p.hasOthers ? <WizNote testid="tray-others">{t('tray.otherBodies')}</WizNote> : null}
      </WizPlacement>
      {issue ? <WizIssue code={issue.code}>{issue.code === 'kernel' ? issue.message : t('tray.issue.' + issue.code, issue.params, issue.message)}</WizIssue> : null}
      <PanelHint hint={p.hint} testid="tray-hint" />
    </WizardCard>
  );
}
