// The Freeform feature's form (a face rebuilt as a B-spline control net whose points are moved): the net (face, degree and spans as U / V
// pairs) and the list of point moves, each a compact group. Split out of FeatureOptions.tsx, which draws it for type 'freeform'.
import type { JSX } from 'preact';
import type { PartDoc } from '@ck/part-model';
import { CheckField, EditorSection as Section, ExprInput, Icon, SelectField, textAttrs } from '@kit/ui';
import { t } from './i18n';
import { PlaneSelect } from './PlaneSelect';
import { FREEFORM_FRAMES, edits as ffEdits, editsNeedOneFace, frameOf, netSize, newEdit, parsePoints, patchEntry, patchFrame, planeChoices, planeRef, planeValue, pointsText } from './curveRules';

type Wire = Record<string, unknown>;
type Change = (patch: Wire) => void;

/** `faces` is the face pick field, drawn by FeatureOptions (the chip list every face pick uses). */
export function FreeformOptions(p: { eff: Wire; change: Change; doc: PartDoc | null; faces: JSX.Element }): JSX.Element {
  const { eff, change, doc } = p;
  const list = ffEdits(eff);
  const [nu, nv] = netSize(eff);
  const setEdits = (next: Wire[]) => change({ edits: next });
  const patch = (i: number, q: Wire) => setEdits(patchEntry(list, i, q));
  const dU = Number(eff.degreeU ?? 3), dV = Number(eff.degreeV ?? 3);
  /** U and V of one setting side by side (degree, spans): two whole-number boxes under one label */
  const pair = (name: string, label: string, u: 'degreeU' | 'spansU', v: 'degreeV' | 'spansV', dflt: number): JSX.Element => (
    <div class="fedit-fld ff-pair" data-path={name} role="group" aria-label={label}>
      <span class="fedit-fld-label">{label}</span>
      <span class="ff-pair-ctl">
        {([[u, 'U'], [v, 'V']] as const).map(([k, axis]) => (
          <label key={k} class="ff-pair-box" data-path={k}><span class="ff-axis">{axis}</span>
            <span class="fedit-num"><ExprInput value={(eff[k] as number | undefined) ?? dflt} label={`${label} ${axis}`} plain integer min={1} onValue={(x) => change({ [k]: x })} /></span>
          </label>
        ))}
      </span>
    </div>
  );
  return (
    <>
      <Section id="freeformNet" title={t('opt.freeform.net')} summary={t('opt.freeform.netSummary', { nu: String(nu), nv: String(nv), du: String(dU), dv: String(dV) })} help={t('opt.freeform.netHelp')}>
        {p.faces}
        {pair('degree', t('opt.freeform.degree'), 'degreeU', 'degreeV', 3)}
        {pair('spans', t('opt.freeform.spans'), 'spansU', 'spansV', 2)}
        <div class="fedit-note" data-note="net">{t('opt.freeform.netNote', { nu: String(nu), nv: String(nv) })}</div>
        {editsNeedOneFace(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="oneFace">{t('opt.freeform.oneFace')}</div> : null}
      </Section>
      <Section id="freeformEdits" title={t('opt.freeform.edits')} summary={String(list.length)} help={t('opt.freeform.editsNote')}>
        <div class="fedit-order" data-path="edits">
          {list.map((e, i) => {
            const frame = frameOf(e);
            const sym = planeValue(e.symmetric);
            return (
              <div class={'fedit-edit ff-move' + (e.disabled ? ' off' : '')} key={i} data-index={i}>
                <div class="fedit-order-row ff-move-head">
                  <span class="fedit-order-n">{i + 1}</span>
                  <label class="fedit-fld" data-path={`edits.${i}.points`} title={t('opt.freeform.pointsTip')}>
                    <span class="fedit-fld-label">{t('opt.freeform.points')}</span>
                    <input {...textAttrs} type="text" value={pointsText(e.points)} placeholder="2,2; 2,3" onChange={(ev) => { const pts = parsePoints((ev.currentTarget as HTMLInputElement).value); if (pts) patch(i, { points: pts }); }} />
                  </label>
                  <button type="button" class="fedit-mini" data-act="remove" title={t('opt.order.remove')} aria-label={t('opt.order.remove')} onClick={() => setEdits(list.filter((_, k) => k !== i))}><Icon name="close" size={12} /></button>
                </div>
                <div class="wiz-xyz ff-move-xyz">
                  {(['dx', 'dy', 'dz'] as const).map((k) => (
                    <label key={k} class="wiz-xyz-fld" data-path={`edits.${i}.${k}`}>
                      <span class="fedit-fld-label">{k.slice(1).toUpperCase()} <span class="wiz-xyz-unit">mm</span></span>
                      <span class="fedit-num"><ExprInput value={(e[k] as number | string | undefined) ?? 0} label={t('opt.editCurve.' + k)} onValue={(v) => patch(i, { [k]: v })} /></span>
                    </label>
                  ))}
                </div>
                <SelectField name={`edits.${i}.frame`} label={t('opt.freeform.frame')} value={frame} options={FREEFORM_FRAMES.map((f): [string, string] => [f, t('opt.freeform.frame.' + f)])} onChange={(v) => patch(i, patchFrame(e, v as 'world' | 'surface' | 'plane'))} />
                {frame === 'plane' ? <PlaneSelect doc={doc} name={`edits.${i}.plane`} label={t('opt.freeform.plane')} value={planeValue(e.plane)} options={planeChoices(doc, String(eff.id ?? ''), e.plane)} onChange={(v) => patch(i, { plane: planeRef(v) })} /> : null}
                <label class="fedit-fld" data-path={`edits.${i}.proportional`} title={t('opt.freeform.proportionalTip')}>
                  <span class="fedit-fld-label">{t('opt.freeform.proportional')}</span>
                  <span class="fedit-num"><ExprInput value={(e.proportional as number | undefined) ?? 0} unit={t('opt.freeform.rows')} label={t('opt.freeform.proportional')} plain min={0} onValue={(v) => patch(i, { proportional: Number(v) > 0 ? v : null })} /></span>
                </label>
                <PlaneSelect doc={doc} name={`edits.${i}.symmetric`} label={t('opt.freeform.symmetric')} value={sym} options={[['', t('opt.none')], ...planeChoices(doc, String(eff.id ?? ''), e.symmetric)]} onChange={(v) => patch(i, { symmetric: v ? planeRef(v) : null })} />
                <CheckField name={`edits.${i}.disabled`} label={t('opt.editCurve.disabled')} value={Boolean(e.disabled)} onChange={(v) => patch(i, { disabled: v ? true : null })} />
              </div>
            );
          })}
          <div class="fedit-actions"><button type="button" class="btn" data-act="add-edit" onClick={() => setEdits([...list, newEdit(eff)])}>{t('opt.freeform.addEdit')}</button></div>
        </div>
      </Section>
    </>
  );
}
