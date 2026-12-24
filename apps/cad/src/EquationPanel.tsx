import { useEffect, useRef, useState } from 'preact/hooks';
import { EQUATION_PRESETS, equationNotes, type EquationFields, type EquationResult } from '@kit/sketch';
import { t } from './i18n';
import { Button, EditorSection, Note, PanelCard, Warn, numberAttrs, textAttrs } from '@kit/ui';

/** What the Equation panel needs: the curve's fields, the kernel's answer for what is typed (null while it is asked) and the callbacks. */
export interface EquationPanelProps {
  fields: EquationFields;
  /** the `equationCurve` reply for the fields being typed: the point count, warnings, or the refusal */
  result: EquationResult | null;
  /** an edit (debounced while typing): the app asks the kernel and applies it to the sketch when it fits */
  onChange(fields: EquationFields): void;
  onDone(): void;
  onDelete(): void;
}

const DEBOUNCE_MS = 250;

/** The Equation curve panel of the sketch editor: x(t), y(t), the range of t and the tolerance, with the kernel's verdict under them. */
export function EquationPanel(p: EquationPanelProps) {
  const [f, setF] = useState<EquationFields>(p.fields);
  const [tolText, setTolText] = useState(String(p.fields.tol));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editing = useRef(false);
  // another curve picked, or the sketch changed under the panel: show its fields unless the user is typing
  useEffect(() => { if (!editing.current) { setF(p.fields); setTolText(String(p.fields.tol)); } }, [p.fields.x, p.fields.y, p.fields.t0, p.fields.t1, p.fields.tol]);
  const send = (next: EquationFields, now = false) => {
    if (timer.current) clearTimeout(timer.current);
    if (now) { p.onChange(next); return; }
    timer.current = setTimeout(() => p.onChange(next), DEBOUNCE_MS);
  };
  const set = (k: 'x' | 'y' | 't0' | 't1', v: string) => { const next = { ...f, [k]: v }; setF(next); send(next); };
  const setTol = (s: string) => {
    setTolText(s);
    const v = Number(s.trim().replace(',', '.'));
    if (s.trim() !== '' && Number.isFinite(v) && v > 0) { const next = { ...f, tol: v }; setF(next); send(next); }
  };
  const field = (k: 'x' | 'y' | 't0' | 't1') => (
    <label class="fedit-fld" data-field={k}>
      <span class="fedit-fld-label">{t('app.sketch.equation.' + k)}</span>
      <input {...textAttrs} type="text" value={f[k]} aria-label={t('app.sketch.equation.' + k)}
        onFocus={() => { editing.current = true; }}
        onBlur={() => { editing.current = false; }}
        onInput={(e) => set(k, (e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') send({ ...f, [k]: (e.target as HTMLInputElement).value }, true); }} />
    </label>
  );
  const notes = equationNotes(p.result);
  return (
    <div class="sk-panel equation-panel" role="group" aria-label={t('app.sketch.equation.title')} data-testid="equation-panel" onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <PanelCard id="equation-card" icon="equation" title={t('app.sketch.equation.title')} onClose={p.onDone}
        footer={<Button kind="danger" act="delete" onClick={p.onDelete}>{t('app.sketch.equation.delete')}</Button>}>
        <EditorSection id="sk.equation.curve" title={t('app.sketch.equation.formulas')} help={t('app.sketch.equation.about')}>
          <label class="fedit-fld" data-field="preset"><span class="fedit-fld-label">{t('app.sketch.equation.preset')}</span>
            <select aria-label={t('app.sketch.equation.preset')} value="" onChange={(e) => {
              const pr = EQUATION_PRESETS.find((x) => x.id === (e.target as HTMLSelectElement).value);
              if (!pr) return;
              const next = { ...pr.fields }; setF(next); setTolText(String(next.tol)); send(next, true);
            }}>
              <option value="">{t('app.sketch.equation.preset.none')}</option>
              {EQUATION_PRESETS.map((x) => <option value={x.id}>{t('app.sketch.equation.preset.' + x.id)}</option>)}
            </select></label>
          {field('x')}
          {field('y')}
          {field('t0')}
          {field('t1')}
          <label class="fedit-fld" data-field="tol"><span class="fedit-fld-label">{t('app.sketch.equation.tol')}</span>
            <span class="fedit-num">
              <input {...numberAttrs('positive')} type="text" value={tolText} aria-label={t('app.sketch.equation.tol')}
                onInput={(e) => setTol((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.stopPropagation()} />
              <span class="fedit-unit">mm</span>
            </span></label>
          {p.result === null ? <Note id="checking">{t('app.sketch.equation.checking')}</Note> : null}
          {notes.map((n) => n.key.includes('.err.') ? <div data-note={n.key} class="err"><Warn error>{t(n.key, n.params ?? {})}</Warn></div>
            : n.key.includes('.warn.') ? <div data-note={n.key}><Warn>{t(n.key, n.params ?? {})}</Warn></div>
            : <Note id={n.key}>{t(n.key, n.params ?? {})}</Note>)}
        </EditorSection>
      </PanelCard>
    </div>
  );
}
