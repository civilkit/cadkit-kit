import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { render } from 'preact';
import type { JSX } from 'preact';
import { Icon } from './icons';

/** One choice of a ListSelect. `secondary` is smaller text beside the label (a plane's expression under its F-id); `why` greys the choice out and is its tooltip. */
export interface ListOption { value: string; label: string; secondary?: string; why?: string }

let uid = 0;
/** Only one list popup is open at a time: opening one closes the one that was open. */
let closeOpen: (() => void) | null = null;

/** A choice list that stands in for a native <select> where the host needs to know which option is under the pointer or the keyboard
 *  (a native option's hover cannot be observed). `onHover` reports the option's value while one is highlighted and null when the highlight goes
 *  away (pointer leaves the list, it closes, an option is chosen). Same value / onChange contract as a <select>: a visually hidden native
 *  <select> mirrors the value so forms, tests and assistive tools that look for one keep working.
 *  Keyboard (on the button): Arrow keys open it and move the highlight, Home / End jump, Enter or Space choose, Escape closes (and is not passed on, so it does not cancel the editor), Tab closes. */
export function ListSelect(p: {
  value: string;
  options: readonly ListOption[];
  onChange(v: string): void;
  onHover?(v: string | null): void;
  label?: string;
  disabled?: boolean;
  /** Passed to the button (the editor finds its field by this). */
  name?: string;
}): JSX.Element {
  const id = useRef('lsel-' + ++uid).current;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean; max: number } | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const hoverRef = useRef(p.onHover);
  hoverRef.current = p.onHover;
  const selIdx = Math.max(0, p.options.findIndex((o) => o.value === p.value));
  const cur = p.options.find((o) => o.value === p.value) ?? p.options[0];
  const usable = (i: number): boolean => !!p.options[i] && !p.options[i]!.why;

  const report = (i: number | null): void => hoverRef.current?.(i === null ? null : (p.options[i]?.value ?? null));
  const close = (): void => { setOpen(false); hoverRef.current?.(null); if (closeOpen === closeSelf.current) closeOpen = null; };
  const closeSelf = useRef<() => void>(close);
  closeSelf.current = close;
  const openIt = (): void => {
    if (p.disabled || !p.options.length) return;
    if (closeOpen && closeOpen !== closeSelf.current) closeOpen();
    closeOpen = () => closeSelf.current();
    const r = btn.current?.getBoundingClientRect();
    if (r) {
      const below = (typeof innerHeight === 'number' ? innerHeight : 800) - r.bottom, above = r.top;
      const up = below < 180 && above > below;
      setPos({ left: r.left, top: up ? r.top : r.bottom, width: r.width, up, max: Math.max(120, Math.min(300, (up ? above : below) - 8)) });
    }
    setActive(selIdx);
    setOpen(true);
    report(selIdx);
  };
  const choose = (i: number): void => {
    const o = p.options[i];
    if (!o || o.why) return;
    close();
    btn.current?.focus();
    if (o.value !== p.value) p.onChange(o.value);
  };
  const move = (from: number, dir: 1 | -1): number => {
    let i = from;
    for (let n = 0; n < p.options.length; n++) { i = (i + dir + p.options.length) % p.options.length; if (usable(i)) return i; }
    return from;
  };
  const go = (i: number): void => { setActive(i); report(i); };

  useEffect(() => {
    if (!open) return;
    const down = (e: Event): void => { if (!root.current?.contains(e.target as Node) && !list.current?.contains(e.target as Node)) close(); };
    const scroll = (e: Event): void => { if (!list.current?.contains(e.target as Node)) close(); };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('scroll', scroll, true);
    addEventListener('resize', close);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('scroll', scroll, true); removeEventListener('resize', close); };
  }, [open]);
  useEffect(() => () => { if (closeOpen === closeSelf.current) closeOpen = null; hoverRef.current?.(null); }, []);

  // The list is drawn on the page body, not inside the editor card: a card with a glass blur or its own scrolling would clip it or move its fixed position.
  const host = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!open || !pos) { if (host.current) { render(null, host.current); host.current.remove(); host.current = null; } return; }
    if (!host.current) { host.current = document.createElement('div'); host.current.className = 'lsel-host'; document.body.appendChild(host.current); }
    render(
      <ul
        ref={list} id={id} role="listbox" aria-label={p.label} class="lsel-list" tabIndex={-1}
        style={{ left: pos.left + 'px', width: Math.max(pos.width, 180) + 'px', maxHeight: pos.max + 'px', ...(pos.up ? { bottom: (typeof innerHeight === 'number' ? innerHeight : 800) - pos.top + 2 + 'px' } : { top: pos.top + 2 + 'px' }) }}
        onMouseLeave={() => report(null)}
        onMouseDown={(e) => e.preventDefault()}
      >
        {p.options.map((o, i) => (
          <li
            key={o.value} id={`${id}-${i}`} role="option" aria-selected={o.value === p.value} aria-disabled={o.why ? true : undefined} title={o.why || undefined}
            data-value={o.value} class={'lsel-opt' + (i === active ? ' active' : '') + (o.value === p.value ? ' on' : '') + (o.why ? ' off' : '')}
            onMouseEnter={() => { if (!o.why) go(i); else report(null); }} onClick={() => choose(i)}
          >
            <span class="lsel-primary">{o.label}</span>{o.secondary ? <span class="lsel-secondary">{o.secondary}</span> : null}
          </li>
        ))}
      </ul>,
      host.current,
    );
  });
  useLayoutEffect(() => { if (open) list.current?.querySelector('.active')?.scrollIntoView?.({ block: 'nearest' }); }, [open, active]);
  useEffect(() => () => { if (host.current) { render(null, host.current); host.current.remove(); host.current = null; } }, []);

  const onKey = (e: KeyboardEvent): void => {
    const k = e.key;
    if (!open) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === ' ' || k === 'Enter') { e.preventDefault(); e.stopPropagation(); openIt(); }
      return;
    }
    if (k === 'ArrowDown') { e.preventDefault(); go(move(active, 1)); }
    else if (k === 'ArrowUp') { e.preventDefault(); go(move(active, -1)); }
    else if (k === 'Home') { e.preventDefault(); go(usable(0) ? 0 : move(0, 1)); }
    else if (k === 'End') { e.preventDefault(); const l = p.options.length - 1; go(usable(l) ? l : move(l, -1)); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); e.stopPropagation(); choose(active); }
    else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (k === 'Tab') close();
    else return;
    if (k !== 'Tab') e.stopPropagation();
  };

  return (
    <span class="lsel" ref={root} data-open={open ? '1' : undefined}>
      <button
        ref={btn} type="button" class="lsel-btn" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-label={p.label}
        aria-activedescendant={open ? `${id}-${active}` : undefined} disabled={p.disabled} data-name={p.name}
        onClick={() => (open ? close() : openIt())} onKeyDown={onKey} onBlur={() => { if (open) setTimeout(() => { if (!root.current?.contains(document.activeElement) && !list.current?.contains(document.activeElement)) close(); }, 0); }}
      >
        <span class="lsel-text"><span class="lsel-primary">{cur?.label ?? ''}</span>{cur?.secondary ? <span class="lsel-secondary">{cur.secondary}</span> : null}</span>
        <Icon name="chevron" size={12} class="lsel-chev" />
      </button>
      <select class="lsel-native" aria-hidden="true" tabIndex={-1} value={p.value} disabled={p.disabled} onChange={(e) => p.onChange((e.currentTarget as HTMLSelectElement).value)}>
        {p.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </span>
  );
}
