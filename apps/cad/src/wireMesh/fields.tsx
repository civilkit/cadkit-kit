// What the three modes of the Wire mesh panel share: the body and wire fields, where the mesh is laid (side, angle, start point), the number
// formats, and numbers that take an expression (a variable or sum is worked out to a number when typed: these settings are not parametric).
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Button, EditorSection, NumField, SelectField, useScope, valueOf } from '@kit/ui';
import { t } from '../i18n';
import { MATERIALS, SIDES, type Material, type MeshSettings, type Side } from './settings';
import type { MeshHost } from './WireMeshPanel';

export const metres = (mm: number) => `${(mm / 1000).toFixed(mm < 10000 ? 2 : 1)} m`;
export const mass = (g: number) => (g < 1000 ? `${g.toFixed(g < 10 ? 1 : 0)} g` : `${(g / 1000).toFixed(2)} kg`);
export type Change = (p: Partial<MeshSettings>) => void;

/** A number field of the panel: `set` gets a finite number (an expression is worked out first); anything else is ignored. */
export function Num(p: { name: string; label: string; value: number; unit?: string; min?: number; integer?: boolean; set(v: number): void }): JSX.Element {
  const scope = useScope();
  return <NumField name={p.name} label={p.label} value={p.value} unit={p.unit} min={p.min} integer={p.integer} onChange={(v) => { const n = valueOf(v, scope); if (n !== null && Number.isFinite(n)) p.set(n); }} />;
}

export function BodyField(p: { bodies: Array<{ name: string }>; value: string; change: Change }): JSX.Element {
  return <SelectField name="body" label={t('wireMesh.body')} value={p.value} options={p.bodies.map((b) => [b.name, b.name])} onChange={(body) => p.change({ body, start: null })} />;
}

/** Wire gauge and what it is made of (the weight). */
export function WireFields({ s, change }: { s: MeshSettings; change: Change }): JSX.Element {
  return (
    <>
      <Num name="wire" label={t('wireMesh.wire')} unit="mm" value={s.wire} set={(wire) => change({ wire })} />
      <SelectField name="material" label={t('wireMesh.material')} value={s.material} options={Object.keys(MATERIALS).map((m) => [m, t(`wireMesh.material.${m}`)])} onChange={(m) => change({ material: m as Material })} />
    </>
  );
}

const sideName = (k: Side) => (k === 'view' ? t('wireMesh.side.view') : t('wireMesh.side.axis', { axis: k.replace('-', '−').toUpperCase() }));

/** Where a square mesh is laid: the side it covers, the angle of its wires and the crossing it starts from. */
export function Placement({ host, s, change }: { host: MeshHost; s: MeshSettings; change: Change }): JSX.Element {
  const [picking, setPicking] = useState(false);
  useEffect(() => () => { host.pick(null); }, []);
  const pick = () => {
    if (picking) { host.pick(null); setPicking(false); return; }
    setPicking(true);
    host.pick((point) => { if (!point) return; host.pick(null); setPicking(false); change({ start: point }); });
  };
  const summary = `${sideName(s.side)}, ${s.angle}°`;
  return (
    <EditorSection id="wm.place" title={t('wireMesh.sec.place')} summary={summary} help={t('wireMesh.help.place')}>
      <SelectField name="side" label={t('wireMesh.side')} value={s.side} options={SIDES.map((k) => [k, sideName(k)])}
        onChange={(v) => { const side = v as Side; change({ side, start: null, ...(side === 'view' ? { view: host.view().toViewer } : {}) }); }} />
      {s.side === 'view' ? (
        <div class="fedit-fld" data-path="reaim">
          <span />
          <span class="fedit-ctl"><Button kind="ghost" act="reaim" title={t('wireMesh.reaim.tip')} onClick={() => change({ view: host.view().toViewer, start: null })}>{t('wireMesh.reaim')}</Button></span>
        </div>
      ) : null}
      <Num name="angle" label={t('wireMesh.angle')} unit="°" value={s.angle} set={(angle) => change({ angle })} />
      <div class={'fedit-fld' + (picking ? ' picking' : '')} data-path="start">
        <span class="fedit-fld-label">{t('wireMesh.start')}</span>
        <span class="fedit-ctl fedit-actions">
          <Button act="pick" on={picking} title={t('wireMesh.pick.tip')} onClick={pick}>{picking ? t('wireMesh.picking') : s.start ? t('wireMesh.repick') : t('wireMesh.pick')}</Button>
          <Button kind="ghost" act="middle" disabled={!s.start} title={t('wireMesh.middle.tip')} onClick={() => change({ start: null })}>{t('wireMesh.middle')}</Button>
        </span>
      </div>
    </EditorSection>
  );
}
