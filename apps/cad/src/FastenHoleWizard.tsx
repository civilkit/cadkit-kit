// "Fasten this hole": the panel. The hole is read off the part (fastenHole.ts); type, size and length start from it (fasten.ts) and the panel says how they were
// matched. Washer and nut choices, the head end of a plain through hole, and which of the other holes are fastened too (identical holes on the same plane, other
// selected holes, the holes of the pattern). Every change goes to onDraft with the resolved targets (the app previews them live, debounced by the controller);
// Add fasteners commits them as one folder and one undo step, Escape / the cross cancels.
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { PanelHint } from '@kit/ui';
import { t } from './i18n';
import type { FastenHole } from './fastenHole';
import {
  autoLength, BOLT_SIZES, BOLT_TYPES, defaultParams, effectiveParams, groupsFor, matchSize, nutAllowed, planHole, resolveTargets, STANDARD_LENGTHS,
  type FastenParams, type FastenScope, type FastenTarget, type WasherChoice,
} from './fasten';
import { planNutPocket } from './nutPocket';
import { WizardCard, WizSection, WizSelect, WizCheck, WizNote, WizIssue } from './wizards/WizardKit';

export interface FastenHoleWizardProps {
  /** the face of the picked hole (any wall of it) */
  pick: string;
  /** every hole of the part, read with its default head end */
  all: FastenHole[];
  /** read a hole again with the head on the other end (a plain through hole); null when the face is no hole */
  read(face: string, flip: boolean): FastenHole | null;
  /** the other holes selected in the view, and the holes of the pattern the picked one belongs to */
  selected?: FastenHole[];
  pattern?: FastenHole[];
  onDraft(targets: FastenTarget[]): void;
  onApply(targets: FastenTarget[]): void;
  onCancel(): void;
  /** Fit a heat-set insert in this hole instead (blind holes): the Heat-set insert panel opens on it */
  onInsert?(face: string): void;
  /** The live preview's failure, or null when it is current. */
  hint?: string | null;
}

const g = (n: number): string => String(Math.round(n * 100) / 100);

export function FastenHoleWizard(p: FastenHoleWizardProps): JSX.Element {
  const first = useMemo(() => p.read(p.pick, false) ?? p.all.find((h) => h.face === p.pick) ?? p.all[0], [p.pick]);
  const [flip, setFlip] = useState(false);
  const ref = useMemo(() => (flip ? p.read(p.pick, true) ?? first : first), [flip, p.pick]);
  const [params, setParams] = useState<FastenParams>(() => defaultParams(first));
  const all = useMemo(() => (flip ? p.all.map((h) => (h.bothOpen ? p.read(h.face, true) ?? h : h)) : p.all), [flip, p.all]);
  const groups = useMemo(() => groupsFor(ref, all, p.selected ?? [], p.pattern ?? []), [ref, all, p.selected, p.pattern]);
  const [scope, setScope] = useState<FastenScope>({ identical: groups.identical.length > 0, selected: true, pattern: true });

  const match = matchSize(ref.diameter);
  const nutWhy = nutAllowed(ref);
  const eff = effectiveParams(ref, params);
  const auto = autoLength(ref, eff);
  const pk = eff.nut && eff.pocket ? planNutPocket(ref, eff.size) : null;
  const pocket = pk && pk.ok ? pk.plan : null;
  const targets = useMemo(() => resolveTargets(ref, eff, groups, scope), [ref, JSON.stringify(eff), groups, scope.identical, scope.selected, scope.pattern]);
  const issues = targets.flatMap((x, i) => planHole(x.hole, x.params).issues.map((is) => ({ ...is, i })));
  const issue = issues[0] ?? null;
  const key = JSON.stringify([targets.map((x) => [x.hole.face, x.hole.seat, x.hole.out, x.params])]);
  useEffect(() => { if (!issue) p.onDraft(targets); }, [key]);

  const change = (patch: Partial<FastenParams>): void => setParams({ ...params, ...patch });
  const apply = (): void => { if (!issue) p.onApply(targets); };
  const count = targets.length;
  const matchText = match.exact
    ? t(match.fit === 'tap' ? 'fasten.match.tap' : 'fasten.match.clearance', { size: match.size, diameter: g(match.diameter), reference: g(match.reference) })
    : t('fasten.match.nearest', { size: match.size, fit: t('fasten.fit.' + match.fit), diameter: g(match.diameter), delta: g(Math.abs(match.diameter - match.reference)) });
  const holeLine = t('fasten.holeLine', { kind: t('fasten.kind.' + ref.kind), diameter: g(ref.diameter), depth: ref.through ? t('fasten.depth.through', { thickness: g(ref.thickness) }) : t('fasten.depth.blind', { depth: g(ref.thickness) }) });
  const field = (path: string, label: string, body: JSX.Element, tip?: string): JSX.Element => (
    <label class="fedit-fld" data-path={path} title={tip}><span class="fedit-fld-label">{label}</span>{body}</label>
  );
  const check = (path: string, label: string, on: boolean, set: (v: boolean) => void, tip?: string): JSX.Element => <WizCheck name={path} label={label} value={on} tip={tip} onChange={set} />;
  const nIdent = groups.identical.length, nSel = groups.selected.length, nPat = groups.pattern.length;
  return (
    <WizardCard name="fasten" icon="fasten-hole" title={t('fasten.title')} help="wizard:fasten" applyLabel={t('fasten.apply')} blocked={issue ? t('fasten.blockedTip') : null} onApply={apply} onCancel={p.onCancel}>
      <WizSection id="fasten.hole" title={t('fasten.section.hole')} summary={holeLine}>
        <WizNote testid="fasten-hole">{holeLine}</WizNote>
        {ref.bothOpen ? check('flip', t('fasten.flip'), flip, setFlip, t('fasten.flipTip')) : null}
        {nIdent + nSel + nPat > 0 ? (
          <>
            {nIdent > 0 ? check('identical', t(nIdent === 1 ? 'fasten.scope.identical1' : 'fasten.scope.identical', { count: nIdent }), scope.identical, (v) => setScope({ ...scope, identical: v }), t('fasten.scope.identicalTip')) : null}
            {nSel > 0 ? check('selected', t(nSel === 1 ? 'fasten.scope.selected1' : 'fasten.scope.selected', { count: nSel }), scope.selected, (v) => setScope({ ...scope, selected: v })) : null}
            {nPat > 0 ? check('pattern', t(nPat === 1 ? 'fasten.scope.pattern1' : 'fasten.scope.pattern', { count: nPat }), scope.pattern, (v) => setScope({ ...scope, pattern: v })) : null}
          </>
        ) : null}
        <div class="thread-hint wiz-note" data-testid="fasten-count" data-count={count}>{count > 1 ? t('fasten.scope.total', { count }) : t('fasten.scope.one')}</div>
      </WizSection>
      <WizSection id="fasten.bolt" title={t('fasten.section.bolt')} summary={`${t('fasten.type.' + params.type)} ${params.size} x ${params.length ?? auto}`}>
        <WizSelect name="type" label={t('fasten.type')} tip={t('fasten.typeFrom.' + ref.kind)} value={params.type} options={BOLT_TYPES.map((v) => [v, t('fasten.type.' + v)] as const)} onChange={(v) => change({ type: v as FastenParams['type'] })} />
        <WizNote testid="fasten-type-why">{t('fasten.typeFrom.' + ref.kind)}</WizNote>
        <WizSelect name="size" label={t('fasten.size')} value={params.size} options={BOLT_SIZES.map((v) => [v, v] as const)} onChange={(v) => change({ size: v })} />
        <div class={match.exact ? 'thread-hint wiz-note' : 'thread-fit warn'} data-testid="fasten-match" data-fit={match.fit}>{matchText}</div>
        {field('length', t('fasten.length'), (
          <span class="fedit-num">
            <input type="number" inputMode="decimal" enterKeyHint="done" step="any" min={1} list="fasten-lengths" value={String(params.length ?? auto)} aria-label={t('fasten.length')}
              onChange={(e) => { const raw = (e.currentTarget as HTMLInputElement).value; const v = Number(raw); if (raw.trim() !== '' && Number.isFinite(v) && v > 0) change({ length: v === auto ? null : v }); }} />
            <datalist id="fasten-lengths">{STANDARD_LENGTHS.map((l) => <option key={l} value={l} />)}</datalist>
            <span class="fedit-unit">mm</span>
            {params.length !== null ? <button type="button" class="btn ghost" data-testid="fasten-length-auto" onClick={() => change({ length: null })}>{t('fasten.lengthReset')}</button> : null}
          </span>
        ))}
        <WizNote testid="fasten-length-why">{params.length === null ? t(ref.through ? 'fasten.lengthAuto' : 'fasten.lengthAutoBlind', { length: auto, grip: g(ref.grip) }) : t('fasten.lengthCustom', { length: auto })}</WizNote>
        {!ref.through && p.onInsert ? (
          <div class="fedit-fld fasten-insert" data-path="insert" title={t('fasten.insertWhy')}>
            <span class="fedit-fld-label">{t('fasten.insertLabel')}</span>
            <button type="button" class="btn" data-testid="fasten-insert" title={t('fasten.insertTip')} onClick={() => p.onInsert!(ref.face)}>{t('fasten.insert')}</button>
          </div>
        ) : null}
      </WizSection>
      <WizSection id="fasten.nut" title={t('fasten.section.nut')} summary={[eff.washer === 'none' ? t('fasten.washer.none') : eff.washer === 'head' ? t('fasten.washer.head') : t('fasten.washer.both'), eff.nut ? t('fasten.nut.hex') : t('fasten.nut.none')].join(', ')}>
        {field('washer', t('fasten.washer'), (
          <select value={eff.washer} aria-label={t('fasten.washer')} disabled={ref.kind === 'csink'} onChange={(e) => change({ washer: (e.currentTarget as HTMLSelectElement).value as WasherChoice })}>
            <option value="none">{t('fasten.washer.none')}</option>
            <option value="head">{t('fasten.washer.head')}</option>
            <option value="both" disabled={!eff.nut}>{t('fasten.washer.both')}</option>
          </select>
        ), ref.kind === 'csink' ? t('fasten.washerCsink') : undefined)}
        {field('nut', t('fasten.nut'), (
          <select value={eff.nut ? 'hex' : 'none'} aria-label={t('fasten.nut')} disabled={nutWhy !== null} onChange={(e) => change({ nut: (e.currentTarget as HTMLSelectElement).value === 'hex' })}>
            <option value="none">{t('fasten.nut.none')}</option>
            <option value="hex">{t('fasten.nut.hex')}</option>
          </select>
        ), nutWhy ? t(nutWhy === 'blind' ? 'fasten.nutWhy.blind' : 'fasten.nutWhy.tap') : undefined)}
        {nutWhy ? <WizNote testid="fasten-nut-why">{t(nutWhy === 'blind' ? 'fasten.nutWhy.blind' : 'fasten.nutWhy.tap')}</WizNote> : null}
        {eff.nut && !ref.farRecess ? check('pocket', t('fasten.pocket'), !!params.pocket, (v) => change({ pocket: v }), t('fasten.pocketTip')) : null}
        {eff.nut && ref.farRecess ? <WizNote testid="fasten-pocket-far">{t('fasten.pocketFar')}</WizNote> : null}
        {eff.nut && eff.pocket && params.washer === 'both' ? <WizNote testid="fasten-pocket-washer">{t('fasten.pocketNoWasher')}</WizNote> : null}
        {eff.nut && eff.pocket && pocket ? <WizNote testid="fasten-pocket-why">{t('fasten.pocketWhy', { flats: g(pocket.flats), depth: g(pocket.depth) })}</WizNote> : null}
      </WizSection>
      {issue ? <WizIssue code={issue.code}>{t('fasten.issue.' + issue.code, { ...issue.params, message: issue.message }, issue.message)}</WizIssue> : null}
      <PanelHint hint={p.hint} testid="fasten-hint" />
    </WizardCard>
  );
}
