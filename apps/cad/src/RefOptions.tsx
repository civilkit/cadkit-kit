// Controls for kernel options the generic fields cannot reach: a circular pattern's reverse, the plane of a mirror, the neutral plane of a draft.
import type { JSX } from 'preact';
import { EditorSection as Section } from '@kit/ui';
import type { PartDoc } from '@ck/part-model';
import { t } from './i18n';
import { Check, Num, Select } from './FeatureOptions';
import { PlaneSelect } from './PlaneSelect';
import { planeAxisChoices, planeAxisPatch, planeAxisValue, planeBaseChoices, planeBasePatch, planeBaseValue } from './optionRules';

type Wire = Record<string, unknown>;
interface Props { eff: Wire; change(patch: Wire): void; doc: PartDoc | null }

/** A plane of the feature (`field`), chosen as a plane's base is: a standard plane, an earlier Plane feature, or the face it is on now.
 *  Nothing is shown for a plane of any other kind, so a file's own frame is never replaced by accident. */
function PlaneRef(p: Props & { field: string; label: string }): JSX.Element | null {
  const cur = p.eff[p.field] as { kind?: string; id?: string } | undefined;
  if (!cur?.id || !['std', 'feature', 'face'].includes(cur.kind ?? '')) return null;
  return <PlaneSelect doc={p.doc} name={p.field} label={p.label} value={planeBaseValue(cur)} options={planeBaseChoices(p.doc, String(p.eff.id ?? ''), cur)} onChange={(v) => p.change({ [p.field]: planeBasePatch(v).base })} />;
}

/** A reference axis: along one line (a world axis, a sketch line, another axis, or the round face or edge it was picked from), or where two planes meet. */
function AxisRefs(p: Props): JSX.Element {
  const refs = (Array.isArray(p.eff.refs) ? p.eff.refs : []) as Array<{ kind?: string; id?: string }>;
  const two = refs.length === 2, id = String(p.eff.id ?? '');
  const face = !two && refs[0]?.kind === 'face' && refs[0].id ? refs[0].id : null;
  const along = face ? 'face:' + face : planeAxisValue(refs[0]);
  const lines = [...planeAxisChoices(p.doc, id, face ? null : refs[0]), ...(face ? [[along, t('opt.plane.face', { id: face })] as [string, string]] : [])];
  const plane = (i: number, name: string, label: string) => <PlaneSelect doc={p.doc} name={name} label={label} value={planeBaseValue(refs[i])} options={planeBaseChoices(p.doc, id, refs[i])} onChange={(v) => p.change({ refs: refs.map((r, k) => (k === i ? planeBasePatch(v).base : r)) })} />;
  return (
    <>
      <Select name="from" label={t('opt.axis.from')} value={two ? 'planes' : 'line'} options={[['line', t('opt.axis.from.line')], ['planes', t('opt.axis.from.planes')]]}
        onChange={(v) => { if ((v === 'planes') !== two) p.change({ refs: v === 'planes' ? [{ kind: 'std', id: 'front' }, { kind: 'std', id: 'top' }] : [{ kind: 'axis', axis: 'x' }] }); }} />
      {two ? <>{plane(0, 'planeA', t('opt.axis.planeA'))}{plane(1, 'planeB', t('opt.axis.planeB'))}</>
        : <Select name="along" label={t('opt.axis.along')} value={along} options={lines} onChange={(v) => { const ref = planeAxisPatch(v).axis; if (ref) p.change({ refs: [ref] }); }} />}
    </>
  );
}

export function RefOptions(p: Props): JSX.Element | null {
  const body = refBody(p);
  return body ? <Section id="refOptions" title={t('opt.section.reference')}>{body}</Section> : null;
}

function refBody(p: Props): JSX.Element | null {
  if (p.eff.type === 'axis') return <AxisRefs {...p} />;
  if (p.eff.type === 'mirror') return <PlaneRef {...p} field="plane" label={t('opt.mirror.plane')} />;
  if (p.eff.type === 'draft') return <PlaneRef {...p} field="neutral" label={t('opt.draft.neutral')} />;
  // a split face cut by a plane (a cut by a sketch has no plane, offset or flip)
  if (p.eff.type === 'splitLine') return p.eff.plane ? <>
    <PlaneRef {...p} field="plane" label={t('opt.splitFace.plane')} />
    <Num name="offset" label={t('opt.splitFace.offset')} value={p.eff.offset ?? 0} unit="mm" onChange={(v) => p.change({ offset: v })} />
    <Check name="flip" label={t('opt.splitFace.flip')} value={p.eff.flip} onChange={(v) => p.change({ flip: v ? true : null })} />
  </> : null;
  // a circular pattern's Reverse sits with its axis (PatternOptions), not in a Reference section of its own
  return null;
}
