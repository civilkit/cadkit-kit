// The Fillet and Delete face forms of the feature editor (the Modify panels); the field pieces come from FeatureOptions.
import type { JSX } from 'preact';
import { EditorSection as Section, fmtNum } from '@kit/ui';
import { t } from './i18n';
import { BlendExtras } from './BlendExtras';
import { VariableRadii } from './RadiusPoints';
import { Check, FaceField, Num, Segmented, Select, TangentChain, useBlendOptions, type ThinActions } from './FeatureOptions';
import {
  CORNER_STYLES, FILLET_KINDS, FILLET_PROFILES, FULL_ROUND_FACES, cornerStyleOf, cornerStylePatch, cornerStyleRefusal, distancesOf, filletKindOf, filletKindRefusal, filletProfileOf,
  patchDistance, patchFilletKind, patchFilletProfile, profileRefusal, type FilletKind, type FilletProfile, type FullRoundFace,
} from './optionRules';

type Wire = Record<string, unknown>;
type Change = (patch: Wire) => void;

/** Fillet: the type first (constant, variable, two distances, full round; a type the kernel refuses for the picked edges is greyed with its reason),
 *  then its sizes, the profile and the tangent chain. The rarely used corner and partial-edge settings sit in a section that starts closed. */
export function FilletOptions(p: { eff: Wire; change: Change; actions?: ThinActions; pickingPath?: string | null; onPick?(path: string): void }): JSX.Element {
  const { eff, change } = p;
  const kind = filletKindOf(eff);
  const blend = useBlendOptions(eff, 'fillet', p.actions);
  const dists = distancesOf(eff);
  const profile = filletProfileOf(eff);
  const chord = profile === 'chord';
  const cornerWhy = cornerStyleRefusal(blend);
  const smooth = cornerStyleOf(eff) === 'smooth';
  const round = kind !== 'fullRound';
  const help = kind === 'variable' ? t('opt.fillet.points.note') : kind === 'distances' ? t('opt.fillet.distances.note') : kind === 'fullRound' ? t('opt.fillet.fullRoundNote') : undefined;
  const why = round ? [profileRefusal(blend, profile), filletKindRefusal(blend, kind)].find(Boolean) ?? '' : '';
  const n = (v: unknown): string => (typeof v === 'number' ? fmtNum(v) : typeof v === 'string' && v ? v : '0');
  const extras = [eff.startOffset || eff.endOffset ? t('opt.blend.sum.offsets', { a: n(eff.startOffset), b: n(eff.endOffset) }) : '', eff.setback ? t('opt.blend.sum.setback', { s: n(eff.setback) }) : '', smooth ? t('opt.fillet.cornerStyle.smooth') : ''].filter(Boolean).join(' · ');
  return (
    <>
      <Section id="fillet" title={t('opt.section.fillet')} help={help}>
        <Segmented<FilletKind> name="filletType" label={t('opt.fillet.type')} value={kind} choices={FILLET_KINDS} text={(k) => t('opt.fillet.type.' + k)} disabled={(k) => filletKindRefusal(blend, k)} onChange={(k) => { const patch = patchFilletKind(eff, k); if (patch) change(patch); }} />
        {kind === 'fullRound' ? FULL_ROUND_FACES.map((k: FullRoundFace) => <FaceField key={k} name={k} label={t('opt.fillet.' + k)} value={eff[k]} picking={p.pickingPath === k} onPick={p.onPick} />) : null}
        {kind === 'distances' ? <>
          <Num name="distance" label={t('opt.fillet.distance1')} value={dists[0]} unit="mm" onChange={(v) => change(patchDistance(eff, 0, Number(v)))} />
          <Num name="distance2" label={t('opt.fillet.distance2')} value={dists[1]} unit="mm" onChange={(v) => change(patchDistance(eff, 1, Number(v)))} />
          <div class="fedit-actions"><button type="button" class="btn" data-act="swap-distances" disabled={dists[0] === dists[1]} onClick={() => change({ distance: dists[1], distance2: dists[0] })}>{t('opt.fillet.swap')}</button></div>
        </> : null}
        {kind === 'variable' ? <VariableRadii eff={eff} change={change} chord={chord} /> : null}
        {kind === 'constant' ? <Num name="radius" label={t(chord ? 'opt.fillet.chord' : 'opt.fillet.radius')} value={eff.radius} unit="mm" onChange={(v) => change({ radius: v })} /> : null}
        {kind === 'constant' && profile === 'circular' && typeof blend?.largestSmoothRadius === 'number' ? (
          <div class="fedit-note" data-path="largestSmoothRadius">{t('opt.fillet.largestSmoothRadius', { r: fmtNum(blend.largestSmoothRadius) })}</div>
        ) : null}
        {kind === 'constant' && profile === 'circular' && (typeof blend?.largestSmoothRadius === 'number' || eff.holdEdge) ? (
          <Check name="holdEdge" label={t('opt.fillet.holdEdge')} value={Boolean(eff.holdEdge)} onChange={(v) => change({ holdEdge: v || undefined })} />
        ) : null}
        {kind === 'constant' || kind === 'variable' ? <>
          <Select name="profile" label={t('opt.fillet.profile')} value={profile} options={FILLET_PROFILES.map((f): [string, string] | [string, string, string] => { const no = profileRefusal(blend, f); return no ? [f, t('opt.fillet.profile.' + f), no] : [f, t('opt.fillet.profile.' + f)]; })} onChange={(v) => change(patchFilletProfile(eff, v as FilletProfile))} />
          {profile === 'conic' ? <Num name="rho" label={t('opt.fillet.rho')} value={eff.rho ?? 0.5} unit="" onChange={(v) => change({ rho: v })} /> : null}
          {profile === 'curvature' ? <Num name="shape" label={t('opt.fillet.shape')} value={eff.shape ?? 0.5} unit="" onChange={(v) => change({ shape: v })} /> : null}
        </> : null}
        {why ? <div class="fedit-note" data-path="blendWhy">{why}</div> : null}
        {round ? <TangentChain eff={eff} change={change} actions={p.actions} /> : null}
      </Section>
      {round ? (
        <Section id="fillet.corners" title={t('opt.section.blendCorners')} summary={extras || t('opt.blend.sum.none')} defaultClosed>
          {!cornerWhy || smooth ? <Select name="cornerStyle" label={t('opt.fillet.cornerStyle')} value={cornerStyleOf(eff)} why={cornerWhy} options={CORNER_STYLES.map((c): [string, string] => [c, t('opt.fillet.cornerStyle.' + c)])} onChange={(v) => change(cornerStylePatch(v))} /> : null}
          {cornerWhy && smooth ? <div class="fedit-note" data-path="cornerWhy">{cornerWhy}</div> : null}
          <BlendExtras eff={eff} change={change} setback />
        </Section>
      ) : null}
    </>
  );
}

/** Delete face: leave the gap open (a surface body) or heal it from the faces round it (the body stays solid). A file that holds another mode keeps it listed. */
const DELETE_FACE_MODES = ['delete', 'heal'];
export function DeleteFaceOptions(p: { eff: Wire; change: Change }): JSX.Element {
  const mode = typeof p.eff.mode === 'string' && p.eff.mode ? p.eff.mode : 'delete';
  const modes = DELETE_FACE_MODES.includes(mode) ? DELETE_FACE_MODES : [...DELETE_FACE_MODES, mode];
  return (
    <Section id="deleteFace" title={t('opt.section.deleteFace')} help={t('opt.deleteFace.help')}>
      <Segmented<string> name="mode" label={t('opt.deleteFace.mode')} value={mode} choices={modes} text={(m) => t('opt.deleteFace.mode.' + m, undefined, m)} onChange={(m) => p.change({ mode: m })} />
    </Section>
  );
}
