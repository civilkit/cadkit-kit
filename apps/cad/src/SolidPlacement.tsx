// Where a parametric solid stands and what it does to the part: its centre and New body / Add / Cut (sphere, torus, coil), and how a coil's length is given.
import type { JSX } from 'preact';
import type { PartDoc } from '@ck/part-model';
import { EditorSection as Section } from '@kit/ui';
import { t } from './i18n';
import { opChoiceOf, opChoices, opPatch } from './extrudeOp';
import { BodyNameField, Num, Select, otherBodyNames } from './FeatureOptions';

type Wire = Record<string, unknown>;
interface Props { eff: Wire; change(patch: Wire): void; doc: PartDoc | null }

export function SolidPlacement(p: Props): JSX.Element {
  const { eff, change } = p;
  const c = Array.isArray(eff.center) ? eff.center : [0, 0, 0];
  const at = (i: number, v: number | string) => change({ center: [0, 1, 2].map((k) => (k === i ? v : c[k] ?? 0)) });
  return (
    <>
      {[t('opt.sphere.centerX'), t('opt.sphere.centerY'), t('opt.sphere.centerZ')].map((label, i) => <Num key={i} name={`center.${i}`} label={label} value={c[i] ?? 0} unit="mm" onChange={(v) => at(i, v)} />)}
      <Select name="op" label={t('opt.op')} value={opChoiceOf(eff.op)} options={opChoices().map((k) => [k, t('opt.op.' + k)] as [string, string])} onChange={(v) => change(opPatch(v as 'new' | 'add' | 'cut', eff, otherBodyNames(p.doc, eff)))} />
      {opChoiceOf(eff.op) === 'new' ? <BodyNameField eff={eff} change={change} /> : null}
    </>
  );
}

/** A coil is as long as its revolutions, or as its height when it has no revolutions (the kernel's rule): one of the two is shown. */
function CoilLength(p: Props): JSX.Element {
  const { eff, change } = p;
  const by = eff.revolutions === undefined && eff.height !== undefined ? 'height' : 'revolutions';
  const pitch = typeof eff.pitch === 'number' && eff.pitch > 0 ? eff.pitch : 0;
  const to = (v: string) => {
    if (v === by) return;
    if (v === 'height') change({ height: typeof eff.revolutions === 'number' && pitch ? eff.revolutions * pitch : 20, revolutions: null });
    else change({ revolutions: typeof eff.height === 'number' && pitch ? eff.height / pitch : 5, height: null });
  };
  return (
    <>
      <Select name="lengthBy" label={t('opt.coil.lengthBy')} value={by} options={[['revolutions', t('opt.coil.revolutions')], ['height', t('opt.coil.height')]]} onChange={to} />
      {by === 'height'
        ? <Num name="height" label={t('opt.coil.height')} value={eff.height} unit="mm" onChange={(v) => change({ height: v })} />
        : <Num name="revolutions" label={t('opt.coil.revolutions')} value={eff.revolutions} unit="" plain onChange={(v) => change({ revolutions: v })} />}
    </>
  );
}

export function SolidOptions(p: Props): JSX.Element {
  return (
    <Section id="placement" title={t('opt.section.placement')}>
      {p.eff.type === 'coil' ? <CoilLength {...p} /> : null}
      <SolidPlacement {...p} />
    </Section>
  );
}
