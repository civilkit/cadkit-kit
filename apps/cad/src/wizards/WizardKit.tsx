// The one frame and the field rows every part wizard (Screw, Washer, Spring, Nut, Bearing, Case, Tray ...) is drawn with, so they look and
// behave like the feature editors: a header with the icon, title, problem badge, help, a green tick that adds the part and a cross that
// cancels (Enter / Escape do the same); the fields in collapsible EditorSections; numbers in the expression box with the unit inside it;
// one muted line at most per section, longer explanations behind the section's "?". Markup and classes follow the panel standard
// (fedit-*, see the feature editor), so nothing here needs styles of its own beyond the X / Y / Z row in app.css.
import { useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { EditorSection, ExprInput, Icon, ProblemSlot } from '@kit/ui';
import { t } from '../i18n';
import { HelpButton } from '../HelpButton';
import { maxOf } from '../wizardLimit';

export interface WizardCardProps {
  /** testid prefix: the card is `<name>-wizard`, the tick `<name>-apply`, the cross `<name>-cancel` */
  name: string;
  icon: string;
  title: string;
  /** the help card topic (`wizard:screw`) */
  help?: string;
  /** what the tick does, as its tooltip and accessible name (Add screw) */
  applyLabel: string;
  /** why the tick is greyed (the first problem with the numbers), or null when it can add */
  blocked?: string | null;
  onApply(): void;
  onCancel(): void;
  /** more classes on the card (`spring-wizard` styles) */
  cls?: string;
  /** shown under the header, above the sections (the step tabs of a wizard in steps) */
  top?: ComponentChildren;
  /** a footer (Back / Next of a wizard in steps); a one-page wizard has none: the tick in the header adds */
  footer?: ComponentChildren;
  /** extra header content before the help button (a busy spinner) */
  headExtra?: ComponentChildren;
  children: ComponentChildren;
}

/** Enter adds the part, as in the feature editors: not on a dropdown (it picks), a button (it clicks itself) or a multi-line box. */
const enterAdds = (e: KeyboardEvent): boolean => { const tag = (e.target as HTMLElement | null)?.tagName; return e.ctrlKey || e.metaKey || (tag !== 'SELECT' && tag !== 'BUTTON' && tag !== 'TEXTAREA'); };

export function WizardCard(p: WizardCardProps): JSX.Element {
  const onKey = (e: KeyboardEvent): void => {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') { e.preventDefault(); p.onCancel(); return; }
    if (e.key === 'Enter' && enterAdds(e)) { e.preventDefault(); if (!p.blocked) p.onApply(); }
  };
  const cancel = t('ui.cancel', undefined, 'Cancel');
  return (
    <div class={'fedit prop-wizard wiz-card ' + p.name + '-wizard' + (p.cls ? ' ' + p.cls : '')} tabIndex={0} onKeyDown={onKey} data-testid={p.name + '-wizard'}>
      <div class="fedit-head">
        <Icon name={p.icon} size={22} class="fedit-icon" />
        <div class="fedit-title">{p.title}</div>
        <ProblemSlot />
        {p.headExtra}
        {p.help ? <HelpButton topic={p.help} /> : null}
        <button type="button" class={'fedit-confirm' + (p.blocked ? ' blocked' : '')} data-testid={p.name + '-apply'} disabled={!!p.blocked} aria-disabled={!!p.blocked}
          title={p.blocked ?? p.applyLabel} aria-label={p.applyLabel} onClick={() => { if (!p.blocked) p.onApply(); }}><Icon name="check" size={20} /></button>
        <button type="button" class="fedit-cancel" data-testid={p.name + '-cancel'} title={cancel} aria-label={cancel} onClick={p.onCancel}><Icon name="close" size={20} /></button>
      </div>
      {p.top}
      <div class="wiz-body">{p.children}</div>
      {p.footer ? <div class="prop-nav">{p.footer}</div> : null}
    </div>
  );
}

/** The choice that changes everything else (a type, a family), first and outside the sections. */
export function WizMode(p: { children: ComponentChildren }): JSX.Element {
  return <div class="fedit-sec wiz-mode"><div class="fedit-sec-fields">{p.children}</div></div>;
}

/** A group of fields: an EditorSection whose open / closed state is remembered per wizard (`id` is `<wizard>.<group>`). */
export function WizSection(p: { id: string; title: string; summary?: string; help?: string; defaultClosed?: boolean; children: ComponentChildren }): JSX.Element {
  return <EditorSection id={'wiz.' + p.id} title={p.title} summary={p.summary} help={p.help} defaultClosed={p.defaultClosed}>{p.children}</EditorSection>;
}

/** A number with its unit inside the box (the feature editors' expression box, numbers only). A value above the field's limit is set to the
 *  limit and the row says so (see wizardLimit.ts). `tip` is the tooltip of the row. */
export function WizNum(p: { name: string; label: string; /** the accessible name when the label alone is ambiguous (a table of tubes) */ aria?: string; value: number; unit?: string; min?: number; max?: number; cap?: number; integer?: boolean; disabled?: boolean; tip?: string; onChange(v: number): void }): JSX.Element {
  const [capped, setCapped] = useState<string | null>(null);
  const [seq, setSeq] = useState(0);   // a capped value redraws the box, so it shows the limit at once (not the typed text until it loses focus)
  const lim = maxOf(p);
  const take = (v: number | string): void => {
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n) || (typeof v === 'string' && v.trim() === '')) return;
    if (lim !== undefined && Math.abs(n) > lim) {
      setCapped(t('wizard.limit', { max: `${lim}${p.unit ? ' ' + p.unit : ''}` }));
      p.onChange(n < 0 ? -lim : lim);
      setSeq((k) => k + 1);
      return;
    }
    setCapped(null);
    p.onChange(n);
  };
  return (
    <label class="fedit-fld" data-path={p.name} title={p.tip} data-capped={capped ?? undefined}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-num">
        <ExprInput key={seq} value={p.value} unit={p.unit} label={p.aria ?? p.label} plain integer={p.integer} min={p.min} max={p.max} disabled={p.disabled} onValue={take} />
      </span>
    </label>
  );
}

/** A dropdown. `options` are [value, label]. */
export function WizSelect(p: { name: string; label: string; value: string; options: ReadonlyArray<readonly [string, string]>; tip?: string; disabled?: boolean; onChange(v: string): void }): JSX.Element {
  return (
    <label class="fedit-fld" data-path={p.name} title={p.tip}>
      <span class="fedit-fld-label">{p.label}</span>
      <select value={p.value} aria-label={p.label} disabled={p.disabled} onChange={(e) => p.onChange((e.currentTarget as HTMLSelectElement).value)}>
        {p.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

/** Two to five exclusive choices shown at once (a kind, a hand, a shape). */
export function WizSeg(p: { name: string; label: string; value: string; options: ReadonlyArray<readonly [string, string]>; tip?: string; onChange(v: string): void }): JSX.Element {
  return (
    <div class="fedit-fld seg" data-path={p.name} title={p.tip}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-seg" role="radiogroup" aria-label={p.label}>
        {p.options.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={p.value === v} class={'fedit-seg-btn' + (p.value === v ? ' on' : '')} data-value={v} onClick={() => { if (v !== p.value) p.onChange(v); }}>{l}</button>
        ))}
      </span>
    </div>
  );
}

/** A checkbox with its label to the right, like the feature editors' on / off rows; `why` greys it with the reason as its tooltip. */
export function WizCheck(p: { name: string; label: string; value: boolean; tip?: string; why?: string | null; onChange(v: boolean): void }): JSX.Element {
  return (
    <label class="fedit-fld bool" data-path={p.name} title={p.why ?? p.tip}>
      <input type="checkbox" checked={p.value} disabled={!!p.why} aria-label={p.label} onChange={(e) => p.onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span class="fedit-fld-label">{p.label}</span>
    </label>
  );
}

/** One muted line (a readout or a short note). */
export function WizNote(p: { testid?: string; tip?: string; children: ComponentChildren }): JSX.Element {
  return <div class="thread-hint wiz-note" data-testid={p.testid} title={p.tip}>{p.children}</div>;
}

/** Read-only numbers: label left, value right. */
export function WizFacts(p: { testid?: string; rows: Array<[string, ComponentChildren]> }): JSX.Element {
  return (
    <dl class="fedit-facts wiz-facts" data-testid={p.testid}>
      {p.rows.map(([l, v]) => [<dt key={'t' + l}>{l}</dt>, <dd key={'d' + l}>{v}</dd>])}
    </dl>
  );
}

/** The problem that stops the part being added (red). */
export function WizIssue(p: { code: string; children: ComponentChildren }): JSX.Element {
  return <div class="thread-fit bad" role="alert" data-issue={p.code}>{p.children}</div>;
}

type Origin = [number, number, number];
/** Where the part goes: X, Y and Z of its reference point on one row, then the direction it extends. Its own section, so it folds away. */
export function WizPlacement<A extends string>(p: { id: string; title: string; tip?: string; origin: Origin; onOrigin(o: Origin): void; axis?: { label: string; value: A; values: readonly A[]; text(a: A): string; onChange(a: A): void }; children?: ComponentChildren }): JSX.Element {
  const at = (i: 0 | 1 | 2, v: number): void => p.onOrigin(p.origin.map((o, k) => (k === i ? v : o)) as Origin);
  const summary = p.origin.map((v) => String(Math.round(v * 1000) / 1000)).join(', ') + (p.axis ? ' · ' + p.axis.text(p.axis.value) : '');
  return (
    <WizSection id={p.id + '.place'} title={p.title} summary={summary} help={p.tip}>
      <div class="wiz-xyz">
        {(['x', 'y', 'z'] as const).map((k, i) => (
          <label class="wiz-xyz-fld" data-path={k} key={k}>
            <span class="fedit-fld-label">{k.toUpperCase()} <span class="wiz-xyz-unit">mm</span></span>
            <span class="fedit-num"><ExprInput value={p.origin[i]} label={k.toUpperCase() + ' (mm)'} plain onValue={(v) => { const n = Number(v); if (Number.isFinite(n) && String(v).trim() !== '') at(i as 0 | 1 | 2, Math.max(-5000, Math.min(5000, n))); }} /></span>
          </label>
        ))}
      </div>
      {p.axis ? <WizSelect name="axis" label={p.axis.label} value={p.axis.value} options={p.axis.values.map((a) => [a, p.axis!.text(a)] as const)} onChange={(v) => p.axis!.onChange(v as A)} /> : null}
      {p.children}
    </WizSection>
  );
}
