import { useEffect, useRef, useState } from 'preact/hooks';
import type { PanelRow, PanelSpec } from '@kit/sketch';
import { t } from './i18n';
import { Button, EditorSection, PanelCard, SegField, numberAttrs } from '@kit/ui';

export interface PatternPanelProps {
  panel: PanelSpec;
  /** a row was edited: the tool's `field` event (a number row sends its value, a choice row the index, a pick row 1 or 0) */
  onField(id: string, value: number | null, commit: boolean): void;
  /** Escape typed in a row, OK clicked */
  onKey(key: 'Enter' | 'Escape'): void;
  onCancel(): void;
}

const DEBOUNCE_MS = 160;
const round = (v: number) => Math.round(v * 1000) / 1000;
const UNIT: Record<string, string> = { length: 'mm', angle: '°' };

/** A number row: applies while typing (debounced) and on Enter or blur; an empty or invalid entry is not applied. Enter ends the edit, a second Enter (or the tick) makes the pattern.
 *  Drawn as the feature editor's number field (label left, the unit inside the box). */
function NumRow(p: { row: Extract<PanelRow, { kind: 'number' }>; onField: PatternPanelProps['onField']; onKey: PatternPanelProps['onKey'] }) {
  const { row } = p;
  const [text, setText] = useState(String(round(row.value)));
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { if (!focused.current) setText(String(round(row.value))); }, [row.value]);
  const flush = (s: string) => { const n = Number(s.trim().replace(',', '.')); if (s.trim() !== '' && Number.isFinite(n)) p.onField(row.id, n, true); };
  const unit = UNIT[row.unit];
  return (
    <label class={'fedit-fld' + (row.locked ? ' locked' : '')} data-field={row.id}>
      <span class="fedit-fld-label">{t(row.label)}</span>
      <span class="fedit-num">
        <input {...numberAttrs(row.unit === 'count' ? 'integer' : 'signed')} type="text" value={text} aria-label={t(row.label)}
          onFocus={(e) => { focused.current = true; (e.target as HTMLInputElement).select(); }}
          onInput={(e) => { const v = (e.target as HTMLInputElement).value; setText(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => flush(v), DEBOUNCE_MS); }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); if (timer.current) clearTimeout(timer.current); flush((e.target as HTMLInputElement).value); (e.target as HTMLInputElement).blur(); }
            else if (e.key === 'Escape') { e.preventDefault(); if (timer.current) clearTimeout(timer.current); (e.target as HTMLInputElement).blur(); p.onKey('Escape'); }
          }}
          onBlur={(e) => { focused.current = false; if (timer.current) clearTimeout(timer.current); flush((e.target as HTMLInputElement).value); setText(String(round(row.value))); }} />
        {unit ? <span class="fedit-unit">{unit}</span> : null}
      </span>
    </label>
  );
}

function Row(p: { row: PanelRow; onField: PatternPanelProps['onField']; onKey: PatternPanelProps['onKey'] }) {
  const { row } = p;
  if (row.kind === 'number') return <NumRow row={row} onField={p.onField} onKey={p.onKey} />;
  if (row.kind === 'choice') {
    const keys = row.options.map((_, i) => String(i));
    return (
      <div data-field={row.id}>
        <SegField name={row.id} label={t(row.label)} value={String(row.value)} choices={keys} text={(k) => t(row.options[Number(k)])} onChange={(k) => p.onField(row.id, Number(k), true)} />
      </div>
    );
  }
  return (
    <div class="fedit-fld" data-field={row.id}>
      <span class="fedit-fld-label">{t(row.label)}</span>
      <span class="fedit-ctl"><Button on={row.active} act={row.id} onClick={() => p.onField(row.id, row.active ? 0 : 1, false)}>{t(row.button)}</Button></span>
    </div>
  );
}

/** The pattern tools' panel: the feature editors' card (title, tick and close in the header, one collapsible section per direction), so it reads like the 3D pattern's editor.
 *  Every edit goes to the tool at once (the copies on the canvas follow); the explanation sits behind the first section's "?". */
export function PatternPanel(p: PatternPanelProps) {
  const { panel } = p;
  return (
    <div class="sk-panel pattern-panel" role="group" aria-label={t(panel.title)} data-testid="pattern-panel"
      onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onPointerEnter={() => p.onField('freeze', 1, false)}>
      <PanelCard id="pattern-card" icon={panel.title.replace('app.sketch.tool.', '')} title={t(panel.title)} onClose={p.onCancel} onOk={() => p.onKey('Enter')}
        okDisabled={panel.canApply ? null : t('app.sketch.pattern.nothing')}>
        {panel.groups.map((g, i) => (
          <div key={g.id} data-group={g.id}>
            <EditorSection id={'sk.pattern.' + g.id} title={g.title ? t(g.title) : t('app.sketch.pattern.settings')} help={i === 0 && panel.note ? t(panel.note) : undefined}>
              {g.rows.map((r) => <Row key={r.id} row={r} onField={p.onField} onKey={p.onKey} />)}
            </EditorSection>
          </div>
        ))}
      </PanelCard>
    </div>
  );
}
