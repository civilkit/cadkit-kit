// Split body options (and the plane / names fields a lip joint shares): which plane, its offset, Swap the sides, the half names, which half to keep.
import type { JSX } from 'preact';
import { useContext } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import { EditorSection as Section, ListSelect, textAttrs } from '@kit/ui';
import { PlaneHoverContext, hoverRefOf, planeListOptions } from './PlaneSelect';
import { t } from './i18n';
import { Check, Num, Select, targetName } from './FeatureOptions';
import { splitFlipPatch } from './optionRules';
import { newNames, targetChoices } from './splitRules';
import { planeChoices, planeRef, planeValue } from './curveRules';

type Wire = Record<string, unknown>;
type Change = (patch: Wire) => void;
type PickArgs = { pickingPath?: string | null; onPick?(path: string): void };

/** The two body names of a split or lip joint: [below, above]. */
export function NamesFields(p: { eff: Wire; change: Change }): JSX.Element {
  const [below, above] = Array.isArray(p.eff.names) ? (p.eff.names as unknown[]).map(String) : ['', ''];
  const set = (i: 0 | 1, v: string) => p.change({ names: newNames(p.eff.names, i, v) });
  return (
    <>
      <label class="fedit-fld" data-path="names.0">
        <span class="fedit-fld-label">{t('opt.split.below')}</span>
        <input {...textAttrs} type="text" value={below ?? ''} onChange={(e) => set(0, (e.currentTarget as HTMLInputElement).value)} />
      </label>
      <label class="fedit-fld" data-path="names.1">
        <span class="fedit-fld-label">{t('opt.split.above')}</span>
        <input {...textAttrs} type="text" value={above ?? ''} onChange={(e) => set(1, (e.currentTarget as HTMLInputElement).value)} />
      </label>
    </>
  );
}

/** Where the plane is: one of the standard planes or a reference plane here (a picked face is set with Pick in the Plane section), its offset along the normal and its direction; and which body is cut. */
export function PlaneFields(p: { eff: Wire; change: Change; doc: PartDoc | null } & PickArgs): JSX.Element {
  const { eff, change } = p;
  const bodies = targetChoices(p.doc, String(eff.id ?? ''), eff.target);
  const picking = p.pickingPath === 'plane';
  const hover = useContext(PlaneHoverContext);
  const select = <ListSelect name="planeChoice" label={t('opt.split.plane')} value={planeValue(eff.plane)} options={planeListOptions(p.doc, planeChoices(p.doc, String(eff.id ?? ''), eff.plane))} onChange={(v) => change({ plane: planeRef(v) })} onHover={hover ? (v) => hover(hoverRefOf(v)) : undefined} />;
  return (
    <>
      {p.onPick ? (
        // one Plane control: the list, and Pick for a flat face in the view (the generic text field that held the Pick is not shown)
        <div class={'fedit-fld ref' + (picking ? ' picking' : '')} data-path="planeChoice">
          <span class="fedit-fld-label">{t('opt.split.plane')}</span>
          <span class="fedit-ref">
            {select}
            <button type="button" class={'fedit-pick' + (picking ? ' on' : '')} aria-pressed={picking} title={t('opt.split.planePick')} onClick={() => p.onPick!('plane')}>{picking ? t('ui.editor.pickDone') : t('ui.editor.pick', undefined, 'Pick')}</button>
          </span>
        </div>
      ) : <div class="fedit-fld" data-path="planeChoice"><span class="fedit-fld-label">{t('opt.split.plane')}</span>{select}</div>}
      <Num name="offset" label={t('opt.split.offset')} value={eff.offset ?? 0} unit="mm" onChange={(v) => change({ offset: v === 0 || v === '' ? null : v })} />
      <Check name="flip" label={t('opt.split.flip')} value={eff.flip} onChange={(v) => change(splitFlipPatch(eff, v))} />
      {bodies.length > 1 ? <Select name="target" label={t('opt.split.target')} value={bodies.find(([v]) => v === targetName(eff.target))?.[0] ?? ''} options={bodies} onChange={(v) => change({ target: v ? { body: v } : null })} /> : null}
    </>
  );
}

/** Split a body by a plane: the plane, the names of the halves and which half to keep. */
export function SplitOptions(p: { eff: Wire; change: Change; doc: PartDoc | null } & PickArgs): JSX.Element {
  const { eff, change } = p;
  return (
    <Section id="split" title={t('opt.split.title')}>
      <PlaneFields {...p} />
      <NamesFields eff={eff} change={change} />
      <Select name="keep" label={t('opt.split.keep')} value={eff.keep === 'below' || eff.keep === 'above' ? String(eff.keep) : 'both'} options={[['both', t('opt.split.keep.both')], ['below', t('opt.split.keep.below')], ['above', t('opt.split.keep.above')]]} onChange={(v) => change({ keep: v === 'both' ? null : v })} />
    </Section>
  );
}
