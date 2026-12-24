import { useEffect, useRef, useState } from 'preact/hooks';
import { TEXT_FONTS, TEXT_H, TEXT_V, TEXT_MIN_HEIGHT, type TextFields, type TextPatch } from '@kit/sketch';
import { t } from './i18n';
import { FontPicker, type FontsApi } from './FontPicker';
import { Button, EditorSection, Note, PanelCard, Warn, kindForMin, numberAttrs, textAttrs } from '@kit/ui';

/** What the Text panel needs: the entity's fields, the kernel's notes about it (warnings, a failed outline) and the callbacks. */
export interface TextPanelProps {
  fields: TextFields;
  notes: Array<{ key: string; params?: Record<string, string> }>;
  /** an edit: applied to the sketch (the preview follows) */
  onPatch(patch: TextPatch): void;
  /** the text is drawn: leave the panel (Select mode, nothing selected) */
  onDone(): void;
  onDelete(): void;
  /** ask the sketch for the next click as the arc centre */
  onPickCentre(): void;
  picking: boolean;
  /** ask the sketch for the next click as the curve the letters follow (a line, arc, circle or spline) */
  onPickPath?(): void;
  pickingPath?: boolean;
  /** the font picker's connection to the app; without it only the two built-in fonts are offered */
  fonts?: FontsApi;
}

const DEBOUNCE_MS = 160;

/** A number input that applies while typing (debounced) and on Enter / blur; an empty or invalid entry is not applied. */
function NumField(p: { id: string; label: string; value: number; min?: number; step?: number; onValue(v: number): void; unit?: string }) {
  const [text, setText] = useState(String(round(p.value)));
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { if (!focused.current) setText(String(round(p.value))); }, [p.value]);
  const flush = (s: string) => { const n = Number(s.trim().replace(',', '.')); if (s.trim() !== '' && Number.isFinite(n) && (p.min === undefined || n >= p.min)) p.onValue(n); };
  return (
    <label class="fedit-fld" data-field={p.id}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-num">
        <input {...numberAttrs(kindForMin(p.min))} type="text" value={text} aria-label={p.label}
          onFocus={(e) => { focused.current = true; (e.target as HTMLInputElement).select(); }}
          onInput={(e) => { const v = (e.target as HTMLInputElement).value; setText(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => flush(v), DEBOUNCE_MS); }}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { if (timer.current) clearTimeout(timer.current); flush((e.target as HTMLInputElement).value); (e.target as HTMLInputElement).blur(); } }}
          onBlur={(e) => { focused.current = false; if (timer.current) clearTimeout(timer.current); flush((e.target as HTMLInputElement).value); setText(String(round(p.value))); }} />
        {p.unit ? <span class="fedit-unit">{p.unit}</span> : null}
      </span>
    </label>
  );
}
/** A checkbox row in the feature editor's markup (CheckField's), keeping the `data-field` the tests and clips use. */
function Check(p: { id: string; label: string; value: boolean; onChange(v: boolean): void }) {
  return (
    <label class="fedit-fld bool" data-field={p.id}>
      <input type="checkbox" checked={p.value} onChange={(e) => p.onChange((e.target as HTMLInputElement).checked)} />
      <span class="fedit-fld-label">{p.label}</span>
    </label>
  );
}
const round = (v: number) => Math.round(v * 1000) / 1000;

/** The Text panel of the sketch editor: edits one text entity. Every change goes to the sketch at once (the outlines redraw when the kernel answers). */
export function TextPanel(p: TextPanelProps) {
  const f = p.fields;
  const [str, setStr] = useState(f.string);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { if (document.activeElement?.getAttribute('data-text-string') !== '1') setStr(f.string); }, [f.string]);
  const apply = (s: string) => { if (s.trim() !== '') p.onPatch({ string: s }); };
  const emptyNote: Array<{ key: string; params?: Record<string, string> }> = str.trim() === '' ? [{ key: 'app.sketch.text.err.Empty' }] : [];
  const small = f.height < TEXT_MIN_HEIGHT;
  const notes = [...emptyNote, ...p.notes];
  const note = (n: { key: string; params?: Record<string, string> }) => (
    <div data-note={n.key} class={n.key.includes('.err.') ? 'err' : 'warn'}><Warn error={n.key.includes('.err.')}>{t(n.key, n.params ?? {})}</Warn></div>
  );
  return (
    <div class="sk-panel text-panel" role="group" aria-label={t('app.sketch.text.title')} data-testid="text-panel" onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <PanelCard id="text-card" icon="text" title={t('app.sketch.text.title')} onClose={p.onDone}
        footer={<Button kind="danger" act="delete" onClick={p.onDelete}>{t('app.sketch.text.delete')}</Button>}>
        <EditorSection id="sk.text.text" title={t('app.sketch.text.sec.text')}>
          <label class="fedit-fld" data-field="string">
            <span class="fedit-fld-label">{t('app.sketch.text.string')}</span>
            <input {...textAttrs} type="text" value={str} data-text-string="1" aria-label={t('app.sketch.text.string')} maxLength={500}
              onInput={(e) => { const v = (e.target as HTMLInputElement).value; setStr(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => apply(v), DEBOUNCE_MS); }}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { if (timer.current) clearTimeout(timer.current); apply((e.target as HTMLInputElement).value); (e.target as HTMLInputElement).blur(); p.onDone(); } }}
              onBlur={(e) => { if (timer.current) clearTimeout(timer.current); apply((e.target as HTMLInputElement).value); }} />
          </label>
          <NumField id="height" label={t('app.sketch.text.height')} value={f.height} min={0.01} unit="mm" onValue={(v) => p.onPatch({ height: v })} />
          {p.fonts ? <FontPicker value={f.font} fonts={p.fonts} onBuiltin={(name) => p.onPatch({ font: name })} /> : (
            <label class="fedit-fld" data-field="font"><span class="fedit-fld-label">{t('app.sketch.text.font')}</span>
              <select value={f.font} aria-label={t('app.sketch.text.font')} onChange={(e) => p.onPatch({ font: (e.target as HTMLSelectElement).value })}>
                {TEXT_FONTS.map((x) => <option value={x} selected={f.font === x}>{t('app.sketch.text.font.' + x)}</option>)}
              </select></label>
          )}
          {small && !notes.some((n) => n.key === 'app.sketch.text.warn.TooSmall') ? note({ key: 'app.sketch.text.warn.TooSmall', params: { detail: '' } }) : null}
          {notes.map(note)}
        </EditorSection>
        <EditorSection id="sk.text.place" title={t('app.sketch.text.sec.place')}>
          <div class="fedit-fld" data-field="anchor"><span class="fedit-fld-label">{t('app.sketch.text.anchor')}</span>
            <div class="tp-grid" role="radiogroup" aria-label={t('app.sketch.text.anchor')}>
              {TEXT_V.map((v) => TEXT_H.map((h) => {
                const on = f.anchor[0] === h && f.anchor[1] === v;
                return <button type="button" role="radio" aria-checked={on} class={'tp-cell' + (on ? ' on' : '')} data-anchor={h + ' ' + v} title={t('app.sketch.text.anchor.' + h) + ', ' + t('app.sketch.text.anchor.' + v)}
                  aria-label={t('app.sketch.text.anchor.' + h) + ', ' + t('app.sketch.text.anchor.' + v)} onClick={() => p.onPatch({ anchor: [h, v] })} />;
              }))}
            </div></div>
          <NumField id="angle" label={t('app.sketch.text.angle')} value={f.angle} unit="°" onValue={(v) => p.onPatch({ angle: v })} />
          <NumField id="spacing" label={t('app.sketch.text.spacing')} value={f.spacing} min={0.01} step={0.05} unit="×" onValue={(v) => { if (v < 20) p.onPatch({ spacing: v }); }} />
          <Check id="mirror" label={t('app.sketch.text.mirror')} value={f.mirror} onChange={(v) => p.onPatch({ mirror: v })} />
        </EditorSection>
        <EditorSection id="sk.text.follow" title={t('app.sketch.text.sec.follow')} summary={f.arc ? t('app.sketch.text.onArc') : f.path ? t('app.sketch.text.onPath') : t('app.sketch.text.straight')}>
          <Check id="onArc" label={t('app.sketch.text.onArc')} value={!!f.arc} onChange={(v) => p.onPatch({ arc: v ? {} : false })} />
          {f.arc ? (
            <div class="tp-arc" data-field="arc">
              <NumField id="radius" label={t('app.sketch.text.radius')} value={f.arc.radius} min={0.01} unit="mm" onValue={(v) => p.onPatch({ arc: { radius: v } })} />
              <NumField id="angleCentre" label={t('app.sketch.text.direction')} value={f.arc.angleCentre} unit="°" onValue={(v) => p.onPatch({ arc: { angleCentre: v } })} />
              <NumField id="cx" label={t('app.sketch.text.centreX')} value={f.arc.centre.x} unit="mm" onValue={(v) => p.onPatch({ arc: { centre: { x: v, y: f.arc!.centre.y } } })} />
              <NumField id="cy" label={t('app.sketch.text.centreY')} value={f.arc.centre.y} unit="mm" onValue={(v) => p.onPatch({ arc: { centre: { x: f.arc!.centre.x, y: v } } })} />
              <div class="fedit-fld"><span class="fedit-fld-label">{t('app.sketch.text.centre')}</span>
                <span class="fedit-ctl"><Button on={p.picking} act="pick" onClick={p.onPickCentre}>{t(p.picking ? 'app.sketch.text.picking' : 'app.sketch.text.pickCentre')}</Button></span></div>
              <label class="fedit-fld" data-field="side"><span class="fedit-fld-label">{t('app.sketch.text.side')}</span>
                <select value={f.arc.side} aria-label={t('app.sketch.text.side')} onChange={(e) => p.onPatch({ arc: { side: (e.target as HTMLSelectElement).value as 'outside' | 'inside' } })}>
                  <option value="outside" selected={f.arc.side === 'outside'}>{t('app.sketch.text.side.outside')}</option>
                  <option value="inside" selected={f.arc.side === 'inside'}>{t('app.sketch.text.side.inside')}</option>
                </select></label>
            </div>
          ) : null}
          {p.onPickPath ? <Check id="onPath" label={t('app.sketch.text.onPath')} value={!!f.path} onChange={(v) => p.onPatch({ path: v ? {} : false })} /> : null}
          {p.onPickPath && f.path ? (
            <div class="tp-arc" data-field="path">
              <div class="fedit-fld"><span class="fedit-fld-label">{t('app.sketch.text.curve')}</span>
                <span class="fedit-ctl"><Button on={!!p.pickingPath} act="pickPath" onClick={p.onPickPath}>{t(p.pickingPath ? 'app.sketch.text.pickingPath' : f.path.id ? 'app.sketch.text.changePath' : 'app.sketch.text.pickPath')}</Button></span></div>
              <Check id="pathFlip" label={t('app.sketch.text.pathFlip')} value={f.path.flip} onChange={(v) => p.onPatch({ path: { flip: v } })} />
              <NumField id="pathOffset" label={t('app.sketch.text.pathOffset')} value={f.path.offset} unit="mm" onValue={(v) => p.onPatch({ path: { offset: v } })} />
              {!f.path.id ? <Note id="pathHint">{t('app.sketch.text.pathHint')}</Note> : null}
            </div>
          ) : null}
        </EditorSection>
      </PanelCard>
    </div>
  );
}
