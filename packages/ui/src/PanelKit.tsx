// The building blocks every options panel is made of (see an internal note): the card with its header, fields in a
// label/control grid, segmented choices, buttons in three weights, notes and warnings, a stats list and a footer with the main action.
// They draw the same core classes the feature editor uses (fedit-*, btn), so a tool panel and a feature editor look like one app.
// Sections are EditorSection (collapsible, remembered, help behind a "?").
import type { ComponentChildren, JSX } from 'preact';
import { Icon } from './icons';
import { ExprInput } from './ExprInput';
import { t } from './i18n';

/** The panel card: a sticky header (icon, title, an optional "?" help, then Confirm and Close), the body, and an optional footer.
 *  `onOk` shows the green tick (a feature-like panel that applies something); a tool panel that only closes gives just `onClose`. */
export function PanelCard(p: {
  title: string;
  icon?: string;
  /** testid / data attribute of the panel */
  id?: string;
  onClose(): void;
  onOk?(): void;
  okDisabled?: string | null;
  /** extra header content before the buttons (a help link, a status chip) */
  headExtra?: ComponentChildren;
  footer?: ComponentChildren;
  children: ComponentChildren;
}): JSX.Element {
  return (
    <section class="fedit panel-card" data-testid={p.id} data-panel={p.id} aria-label={p.title}>
      <div class="fedit-head">
        {p.icon ? <Icon name={p.icon} size={22} class="fedit-icon" /> : null}
        <div class="fedit-title">{p.title}</div>
        {p.headExtra}
        {p.onOk ? (
          <button type="button" class={'fedit-confirm' + (p.okDisabled ? ' blocked' : '')} aria-disabled={p.okDisabled ? true : undefined} title={p.okDisabled ?? t('ui.editor.confirm')} aria-label={t('ui.editor.confirm')}
            onClick={() => { if (!p.okDisabled) p.onOk!(); }}><Icon name="check" size={20} /></button>
        ) : null}
        <button type="button" class="fedit-cancel" data-act="close" title={p.onOk ? t('ui.cancel') : t('ui.close')} aria-label={p.onOk ? t('ui.cancel') : t('ui.close')} onClick={p.onClose}><Icon name="close" size={20} /></button>
      </div>
      {p.children}
      {p.footer ? <div class="fedit-footer">{p.footer}</div> : null}
    </section>
  );
}

/** One labelled row: label on the left, the control on the right (stacks when `wide`). `hint` is one short muted line under the control. */
export function FieldRow(p: { label: string; name?: string; hint?: string; wide?: boolean; title?: string; children: ComponentChildren }): JSX.Element {
  return (
    <label class={'fedit-fld' + (p.wide ? ' seg-wide' : '')} data-path={p.name} title={p.title}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-ctl">{p.children}</span>
      {p.hint ? <span class="fedit-fld-note">{p.hint}</span> : null}
    </label>
  );
}

/** A number (or expression) with its unit inside the box. */
export function NumField(p: { name: string; label: string; value: number | string; unit?: string; plain?: boolean; integer?: boolean; min?: number; max?: number; disabled?: boolean; hint?: string; /** clearing the box answers '' */ allowEmpty?: boolean; onChange(v: number | string): void }): JSX.Element {
  return (
    <label class="fedit-fld" data-path={p.name}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-num">
        <ExprInput value={p.value} unit={p.unit} label={p.label} plain={p.plain} integer={p.integer} min={p.min} max={p.max} disabled={p.disabled} allowEmpty={p.allowEmpty} onValue={p.onChange} />
      </span>
      {p.hint ? <span class="fedit-fld-note">{p.hint}</span> : null}
    </label>
  );
}

/** A slider with its value beside it (`text`, also read out by screen readers). `onInput` runs while it is dragged. */
export function SliderField(p: { name: string; label: string; value: number; min: number; max: number; step: number; text?: string; title?: string; testid?: string; textId?: string; onInput(v: number): void }): JSX.Element {
  return (
    <label class="fedit-fld slider" data-path={p.name} title={p.title}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-range">
        <input type="range" data-testid={p.testid} aria-label={p.label} aria-valuetext={p.text} min={p.min} max={p.max} step={p.step} value={String(p.value)} onInput={(e) => p.onInput(Number((e.currentTarget as HTMLInputElement).value))} />
        {p.text !== undefined ? <output data-testid={p.textId}>{p.text}</output> : null}
      </span>
    </label>
  );
}

/** A dropdown. Options are [value, label] or [value, label, why-not]: a reason greys the option and is its tooltip. */
export function SelectField(p: { name: string; label: string; value: string; options: Array<[string, string] | [string, string, string]>; disabled?: boolean; why?: string; title?: string; testid?: string; onChange(v: string): void }): JSX.Element {
  return (
    <label class="fedit-fld" data-path={p.name} title={p.why || p.title || undefined}>
      <span class="fedit-fld-label">{p.label}</span>
      <select data-testid={p.testid} aria-label={p.label} value={p.value} disabled={p.disabled} onChange={(e) => p.onChange((e.currentTarget as HTMLSelectElement).value)}>
        {p.options.map(([v, l, why]) => <option key={v} value={v} disabled={!!why && v !== p.value} title={why || undefined}>{l}</option>)}
      </select>
    </label>
  );
}

/** A checkbox with its label to the right; `sub` is one muted line under the label. */
export function CheckField(p: { name: string; label: string; value: boolean; sub?: string; disabled?: boolean; why?: string; testid?: string; onChange(v: boolean): void }): JSX.Element {
  return (
    <label class="fedit-fld bool" data-path={p.name} title={p.why || undefined}>
      <input type="checkbox" data-testid={p.testid} disabled={p.disabled} checked={p.value} onChange={(e) => p.onChange((e.currentTarget as HTMLInputElement).checked)} />
      {p.sub ? <span class="fedit-check-text"><span class="fedit-fld-label">{p.label}</span><span class="fedit-sub">{p.sub}</span></span> : <span class="fedit-fld-label">{p.label}</span>}
    </label>
  );
}

/** Two to five mutually exclusive choices shown at once (a mode, a side, Add / Cut). More than five: use SelectField. */
export function SegField<T extends string>(p: { name: string; label?: string; value: T; choices: readonly T[]; text(c: T): string; icon?(c: T): JSX.Element; disabled?(c: T): string | null; onChange(v: T): void }): JSX.Element {
  return (
    <div class="fedit-fld seg" data-path={p.name} role="radiogroup" aria-label={p.label}>
      {p.label ? <span class="fedit-fld-label">{p.label}</span> : null}
      <span class="fedit-seg">
        {p.choices.map((c) => {
          const why = p.disabled?.(c) ?? null;
          return (
            <button key={c} type="button" role="radio" aria-checked={p.value === c} disabled={!!why} class={'fedit-seg-btn' + (p.value === c ? ' on' : '')} data-value={c} title={why ?? p.text(c)} onClick={() => p.onChange(c)}>
              {p.icon ? p.icon(c) : null}<span class="fedit-seg-text">{p.text(c)}</span>
            </button>
          );
        })}
      </span>
    </div>
  );
}

export type ButtonKind = 'primary' | 'secondary' | 'danger' | 'ghost';
/** The one button. `primary`: the panel's main action (one per panel). `secondary` (default): everything else. `danger`: deletes or discards.
 *  `ghost`: a quiet text button (Reset, Clear). `block`: full width. */
export function Button(p: { kind?: ButtonKind; block?: boolean; on?: boolean; icon?: string; disabled?: boolean; title?: string; act?: string; testid?: string; /** the name of an icon-only button */ label?: string; expanded?: boolean; type?: 'button' | 'submit'; onClick?(e: MouseEvent): void; children?: ComponentChildren }): JSX.Element {
  const kind = p.kind ?? 'secondary';
  return (
    <button type={p.type ?? 'button'} class={'btn' + (kind !== 'secondary' ? ' ' + kind : '') + (p.block ? ' block' : '') + (p.on ? ' on' : '')} aria-pressed={p.on === undefined ? undefined : p.on}
      disabled={p.disabled} title={p.title ?? p.label} aria-label={p.label} aria-expanded={p.expanded} data-act={p.act} data-testid={p.testid} onClick={p.onClick}>
      {p.icon ? <Icon name={p.icon} size={14} /> : null}{p.children}
    </button>
  );
}

/** A row of buttons, wrapping; `end` puts them on the right (a footer). */
export function ButtonRow(p: { end?: boolean; children: ComponentChildren }): JSX.Element {
  return <div class={'fedit-actions' + (p.end ? ' end' : '')}>{p.children}</div>;
}

/** One short line of guidance, muted. Longer explanations go in a section's `help` (behind its "?"), not here. */
export function Note(p: { children: ComponentChildren; id?: string }): JSX.Element {
  return <div class="fedit-note" data-note={p.id}>{p.children}</div>;
}

/** Something the user should act on before going on (amber), or an error that stops the result (`error`, red). */
export function Warn(p: { error?: boolean; id?: string; children: ComponentChildren }): JSX.Element {
  return <div class={p.error ? 'fedit-err' : 'fedit-warn'} role={p.error ? 'alert' : 'status'} data-warn={p.id}>{p.children}</div>;
}

/** Read-only results (counts, lengths, mass): label left, value right, tabular numbers. */
export function Facts(p: { rows: Array<[label: string, value: ComponentChildren, id?: string]> }): JSX.Element {
  return (
    <dl class="fedit-facts">
      {p.rows.map(([l, v, id]) => [<dt key={'t' + l}>{l}</dt>, <dd key={'d' + l} data-fact={id}>{v}</dd>])}
    </dl>
  );
}
