// The forms of the solids made from numbers (sphere, torus, coil) and of the Pipe: their size first, then where they stand
// (axis and centre), then the Operation as the same segmented control as Extrude. Every field the generic editor would show
// for these types is drawn here (managedPaths in optionRules.ts), so nothing is shown twice or under a wrong heading.
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import { EditorSection as Section, fmtNum } from '@kit/ui';
import { t } from './i18n';
import { Check, Num, OpField, RefText, Segmented, Select, bodyRefText, type ThinActions } from './FeatureOptions';
import { sketchInfos } from './surfaceRules';
import { sweepPathChoices, sweepPathPatch, sweepPathValue } from './procSurfaceRules';

type Wire = Record<string, unknown>;
interface Props { eff: Wire; change(patch: Wire): void; doc: PartDoc | null }

/** The centre (X, Y, Z) of a sphere, torus or coil. */
function Centre(p: Props): JSX.Element {
  const { eff, change } = p;
  const c = Array.isArray(eff.center) ? eff.center : [0, 0, 0];
  const at = (i: number, v: number | string) => change({ center: [0, 1, 2].map((k) => (k === i ? v : c[k] ?? 0)) });
  return <>{[t('opt.sphere.centerX'), t('opt.sphere.centerY'), t('opt.sphere.centerZ')].map((label, i) => <Num key={i} name={`center.${i}`} label={label} value={c[i] ?? 0} unit="mm" onChange={(v) => at(i, v)} />)}</>;
}

/** The axis of a torus or coil: X, Y or Z (default Z); a direction vector from a file or a script stays shown as text. */
function Axis(p: Props): JSX.Element {
  const a = p.eff.axis;
  if (Array.isArray(a)) return <RefText name="axis" label={t('opt.solid.axis')} text={a.map((x) => fmtNum(x)).join(', ')} />;
  const v = a === 'x' || a === 'y' ? a : 'z';
  return <Segmented<string> name="axis" label={t('opt.solid.axis')} value={v} choices={['x', 'y', 'z']} text={(c) => c.toUpperCase()} onChange={(c) => p.change({ axis: c })} />;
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
      <Segmented<string> name="lengthBy" label={t('opt.coil.lengthBy')} value={by} choices={['revolutions', 'height']} text={(c) => t('opt.coil.' + c)} onChange={to} />
      {by === 'height'
        ? <Num name="height" label={t('opt.coil.height')} value={eff.height} unit="mm" onChange={(v) => change({ height: v })} />
        : <Num name="revolutions" label={t('opt.coil.revolutions')} value={eff.revolutions} unit="" plain onChange={(v) => change({ revolutions: v })} />}
    </>
  );
}

/** Sphere, torus and coil. */
export function SolidOptions(p: Props): JSX.Element {
  const { eff, change } = p;
  const type = eff.type;
  return (
    <>
      <Section id={'size.' + String(type)} title={t('opt.section.size')}>
        {type === 'sphere' ? <Num name="radius" label={t('opt.sphere.radius')} value={eff.radius} unit="mm" onChange={(v) => change({ radius: v })} /> : null}
        {type === 'torus' ? <>
          <Num name="majorRadius" label={t('opt.torus.major')} value={eff.majorRadius} unit="mm" onChange={(v) => change({ majorRadius: v })} />
          <Num name="minorRadius" label={t('opt.torus.minor')} value={eff.minorRadius} unit="mm" onChange={(v) => change({ minorRadius: v })} />
        </> : null}
        {type === 'coil' ? <>
          <Num name="radius" label={t('opt.coil.radius')} value={eff.radius} unit="mm" onChange={(v) => change({ radius: v })} />
          <Num name="wireRadius" label={t('opt.coil.wireRadius')} value={eff.wireRadius} unit="mm" onChange={(v) => change({ wireRadius: v })} />
          <Num name="pitch" label={t('opt.coil.pitch')} value={eff.pitch} unit="mm" onChange={(v) => change({ pitch: v })} />
          <CoilLength {...p} />
          <Segmented<string> name="leftHand" label={t('opt.coil.hand')} value={eff.leftHand ? 'left' : 'right'} choices={['right', 'left']} text={(c) => t('opt.coil.hand.' + c)} onChange={(c) => change({ leftHand: c === 'left' ? true : null })} />
        </> : null}
      </Section>
      <Section id="placement" title={t('opt.section.placement')}>
        {type !== 'sphere' ? <Axis {...p} /> : null}
        <Centre {...p} />
      </Section>
      <Section id="op" title={t('opt.op')}>
        <OpField eff={eff} change={change} doc={p.doc} />
      </Section>
    </>
  );
}

/** Pipe: the path it runs along (an open sketch or a curve feature), its radius and wall (blank: solid), and the Operation. */
export function PipeOptions(p: Props): JSX.Element {
  const { eff, change } = p;
  const open = sketchInfos(p.doc).filter((s) => !s.closed && (s.open || s.id === sweepPathValue(eff)));
  const choices = sweepPathChoices(p.doc, String(eff.id ?? ''), eff, open);
  const wall = eff.wall;
  return (
    <>
      <Section id="pipe.path" title={t('opt.pipe.path')}>
        <Select name="path" label={t('opt.pipe.path')} value={sweepPathValue(eff)} options={choices} onChange={(v) => change(sweepPathPatch(v))} />
      </Section>
      <Section id="size.pipe" title={t('opt.section.size')}>
        <Num name="radius" label={t('opt.pipe.radius')} value={eff.radius} unit="mm" onChange={(v) => change({ radius: v })} />
        <Num name="wall" label={t('opt.pipe.wall')} value={wall === undefined || wall === null ? '' : wall} unit="mm" allowEmpty onChange={(v) => change({ wall: v === '' || v === 0 ? null : v })} />
        {wall === undefined || wall === null ? <div class="fedit-note" data-note="pipe-solid">{t('opt.pipe.solidNote')}</div> : null}
      </Section>
      <Section id="op" title={t('opt.op')}>
        <OpField eff={eff} change={change} doc={p.doc} />
      </Section>
    </>
  );
}

/**
 * Dome: the height, the shape, and the two options the kernel reads only for a smooth dome. On a round face the choice is the
 * spherical cap or an elliptical dome (tangent and reverse are ignored there); a negative height cuts a dish.
 */
export function DomeOptions(p: { eff: Wire; change(patch: Wire): void; actions?: ThinActions }): JSX.Element {
  const [round, setRound] = useState(false);
  const face = typeof p.eff.face === 'string' ? p.eff.face : '';
  const id = typeof p.eff.id === 'string' ? p.eff.id : '';
  useEffect(() => {
    let live = true;
    void p.actions?.roundFace?.(face, id).then((r) => { if (live) setRound(r === true); }).catch(() => {});
    return () => { live = false; };
  }, [face, id, !!p.actions?.roundFace]);
  const elliptical = p.eff.elliptical === true;
  const shape = elliptical ? 'elliptical' : !round && p.eff.elliptical === false ? 'smooth' : 'auto';
  const smooth = !round && !elliptical;
  const dish = (Number(p.eff.height) < 0) !== (smooth && Boolean(p.eff.flip));
  const shapes: Array<[string, string]> = round
    ? [['auto', t('opt.dome.shape.cap')], ['elliptical', t('opt.dome.shape.elliptical')]]
    : [['auto', t('opt.dome.shape.auto')], ['elliptical', t('opt.dome.shape.elliptical')], ['smooth', t('opt.dome.shape.smooth')]];
  return (
    <Section id="dome" title={t('opt.section.dome')} help={t('opt.dome.help')}>
      <Num name="height" label={t('opt.dome.height')} value={p.eff.height} unit="mm" onChange={(v) => p.change({ height: v })} />
      <Select name="domeShape" label={t('opt.dome.shape')} value={shape} options={shapes} onChange={(v) => p.change(v === 'elliptical' ? { elliptical: true, flip: undefined } : { elliptical: v === 'smooth' ? false : undefined })} />
      {smooth ? <>
        <Check name="tangent" label={t('opt.dome.tangent')} value={p.eff.tangent ?? true} onChange={(v) => p.change({ tangent: v ? undefined : false })} />
        <Check name="flip" label={t('opt.dome.flip')} value={Boolean(p.eff.flip)} onChange={(v) => p.change({ flip: v || undefined })} />
      </> : null}
      <div class="fedit-note" data-note="dome-kind">{t(dish ? elliptical ? 'opt.dome.elliptical.down' : 'opt.dome.dimple' : 'opt.dome.cap')}</div>
    </Section>
  );
}

/** Bounding solid: the bodies it surrounds (all solids when none are named) and the padding on every side. Always a new body. */
export function BoundingSolidOptions(p: { eff: Wire; change(patch: Wire): void }): JSX.Element {
  const bodies = Array.isArray(p.eff.bodies) ? p.eff.bodies : [];
  return (
    <Section id="boundingSolid" title={t('opt.section.boundingSolid')}>
      <RefText name="bodies" label={t('opt.boundingSolid.around')} text={bodies.length ? bodies.map(bodyRefText).join(', ') : t('opt.boundingSolid.all')} />
      <Num name="padding" label={t('opt.boundingSolid.padding')} value={p.eff.padding ?? 0} unit="mm" onChange={(v) => p.change({ padding: v })} />
    </Section>
  );
}
