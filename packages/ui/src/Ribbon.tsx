import type { JSX } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from './i18n';
import { Slot, type SlotItem } from './Slot';
import { hiddenEdges, revealScroll, stepScroll } from './ribbonScroll';

export interface Command { id: string; label: string; tab: string; group: string; icon?: string; keys?: string; /** A sentence for the tooltip under the label. */ tip?: string; /** Why the command is disabled right now (shown in the tooltip while it is). */ why?(): string | undefined; /** Extra words the command search matches ("import dxf" finds New sketch from DXF). */ keywords?: string; /** The command search lists it only while it is enabled (a greyed entry that cannot be used yet is a dead end). */ hideUnlessEnabled?: boolean; enabled?(): boolean; pressed?(): boolean; run(): void }

/** One place in a ribbon group: a command id (a plain button) or a slot (a split button holding several commands). */
export type RibbonEntry = string | { slot: string; ids: string[]; /** The button opens the list instead of running a command. */ menu?: boolean; /** Keep the list open after a command runs (toggles). */ keepOpen?: boolean; /** The commands are choices of one setting (see Slot). */ radio?: boolean; /** The button always runs the first command (the list's other commands are not remembered). */ fixed?: boolean; icon?: string; title?: string };
/** A ready-made element in a group (the contextual Sketch tab draws its tools this way). */
export interface RibbonNode { node: JSX.Element; key: string }
/** `pinned`: a group that stays at the left edge while the rest of the strip scrolls (the Sketch tab's Select and Finish). `pinned: 'end'` keeps a group at the right edge instead (the Sketch tab's Status). */
export interface RibbonGroup { id: string; entries: Array<RibbonEntry | RibbonNode>; pinned?: boolean | 'end' }
/** Tab name to its titled groups, in display order. */
export type RibbonLayout = Record<string, RibbonGroup[]>;

/** The layout the ribbon draws: `layout` as given, then every command it does not place appended to its own tab and group,
 *  so a command is never hidden by a layout that forgot it. Without a layout the commands' own tab and group are used. */
export function resolveLayout(commands: Command[], layout?: RibbonLayout, hidden?: ReadonlySet<string>): RibbonLayout {
  const out: RibbonLayout = {};
  const ids = new Set(commands.map((c) => c.id));
  const placed = new Set<string>();
  for (const [tab, groups] of Object.entries(layout ?? {})) {
    out[tab] = groups.map((g) => ({
      id: g.id,
      ...(g.pinned ? { pinned: g.pinned } : {}),
      entries: g.entries.flatMap((e): Array<RibbonEntry | RibbonNode> => {
        if (typeof e === 'string') { if (!ids.has(e)) return []; placed.add(e); return [e]; }
        if ('node' in e) return [e];
        const have = e.ids.filter((id) => ids.has(id));
        have.forEach((id) => placed.add(id));
        return have.length ? [{ ...e, ids: have }] : [];
      }),
    })).filter((g) => g.entries.length);
    if (!out[tab].length) delete out[tab];
  }
  for (const c of commands) {
    if (placed.has(c.id) || hidden?.has(c.id)) continue;
    const groups = (out[c.tab] ??= []);
    let g = groups.find((x) => x.id === c.group);
    if (!g) groups.push((g = { id: c.group, entries: [] }));
    g.entries.push(c.id);
  }
  return out;
}

export const commandToItem = (c: Command): SlotItem => ({ id: c.id, label: c.label.replace(/^✓ /, ''), keys: c.keys, tip: c.tip, why: c.why, enabled: c.enabled, pressed: c.pressed, ...(c.icon ? { icon: c.icon } : {}), run: c.run });

export function Ribbon(p: {
  commands: Command[]; activeTab: string; onTab(t: string): void; labels?: 'icons' | 'icons-and-text';
  layout?: RibbonLayout;
  /** Commands the layout leaves out on purpose (they are not appended to their own tab). */
  hidden?: ReadonlySet<string>;
  /** Show only this tab in the strip (a contextual mode such as sketching replaces the tabs). */
  onlyTab?: string;
  /** The text of a tab button when it is not the translated tab name (the Sketch tab carries the sketch's name). */
  tabLabel?(tab: string): string | undefined;
  /** A shorter name for a command to write under its icon (the tooltip and the list keep the full name). */
  caption?(c: SlotItem): string;
}): JSX.Element {
  const layout = resolveLayout(p.commands, p.layout, p.hidden);
  const tabs = p.onlyTab && layout[p.onlyTab] ? [p.onlyTab] : Object.keys(layout);
  const groups = layout[p.activeTab] ?? [];
  // a text ribbon that does not fit on one row first drops the names under the icons, then folds groups into the more menu
  const [auto, setAuto] = useState(false);
  const iconsOnly = p.labels === 'icons' || auto;
  const byId = new Map(p.commands.map((c) => [c.id, c]));
  const row = useRef<HTMLDivElement>(null);
  // how many groups fit on the one row; null = measure with all of them drawn
  const [fit, setFit] = useState<number | null>(null);
  const fitNow = useRef<number | null>(null);
  fitNow.current = fit;
  const sig = p.activeTab + '|' + p.labels + '|' + groups.map((g) => g.id + g.entries.length).join(',');
  useLayoutEffect(() => { setAuto(false); setFit(null); }, [sig]);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (fitNow.current === null) return;                    // measuring: the width of the full row is not news
      if (Math.abs(el.clientWidth - w) > 1) { w = el.clientWidth; setAuto(false); setFit(null); } });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = row.current;
    if (fit !== null || !el) return;
    const kids = [...el.querySelectorAll<HTMLElement>(':scope > .rb-group')];
    const room = el.clientWidth;
    const right = (k: HTMLElement) => k.offsetLeft + k.offsetWidth;
    if (!kids.length || right(kids[kids.length - 1]) <= room) { setFit(kids.length); return; }
    if (!iconsOnly) { setAuto(true); setFit(null); return; }               // names go first, whatever the groups are: icons often fit where labelled buttons clip
    if (groups.some((g) => g.entries.some((e) => typeof e === 'object' && 'node' in e))) { setFit(kids.length); return; }   // custom groups cannot fold into the More menu: the row scrolls
    const reserve = 46;                                                    // the width of the "more" button
    let n = 0;
    while (n < kids.length && right(kids[n]) <= room - reserve) n++;
    setFit(Math.max(1, n));
  }, [fit, sig, auto]);
  // the strip scrolls sideways when the groups do not fit (custom groups cannot fold into the More menu): show which edge still hides something,
  // step by one group from a chevron, and bring the tool that was just picked into view
  // pinned groups stick to the left edge one after the other; the left chevron sits right after them
  const stripRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const place = (): void => {
      let x = 8;
      for (const k of el.querySelectorAll<HTMLElement>(':scope > .rb-pinned')) { k.style.left = x + 'px'; x += k.offsetWidth; }
      stripRef.current?.style.setProperty('--pin-w', x > 8 ? x + 'px' : '0px');
      let ex = 0;
      for (const k of el.querySelectorAll<HTMLElement>(':scope > .rb-pinned-end')) ex += k.offsetWidth;
      stripRef.current?.style.setProperty('--pin-end-w', ex ? ex + 'px' : '0px');
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(place); ro.observe(el);
    for (const k of el.querySelectorAll(':scope > .rb-pinned, :scope > .rb-pinned-end')) ro.observe(k);
    return () => ro.disconnect();
  }, [sig, fit, auto]);
  const [edges, setEdges] = useState({ left: false, right: false });
  const metrics = (el: HTMLElement) => ({ scrollLeft: el.scrollLeft, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth });
  const syncEdges = () => { const el = row.current; if (!el) return; const e = hiddenEdges(metrics(el)); setEdges((o) => (o.left === e.left && o.right === e.right ? o : e)); };
  useLayoutEffect(syncEdges);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    el.addEventListener('scroll', syncEdges, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncEdges);
    ro?.observe(el);
    const rel = (b: HTMLElement) => b.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
    let last: Element | null = null;
    const reveal = (instant: boolean) => {
      const on = el.querySelector<HTMLElement>('.rb-group [aria-pressed="true"]');
      if (on === last && !instant) return;
      last = on;
      const to = on ? revealScroll(metrics(el), { left: rel(on), width: on.getBoundingClientRect().width }) : (instant ? 0 : null);
      if (to !== null && Math.abs(to - el.scrollLeft) > 1) el.scrollTo({ left: to, behavior: instant ? 'auto' : 'smooth' });
    };
    reveal(true);
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => reveal(false));
    mo?.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed'] });
    return () => { el.removeEventListener('scroll', syncEdges); ro?.disconnect(); mo?.disconnect(); };
  }, [sig]);
  const step = (dir: -1 | 1) => {
    const el = row.current;
    if (!el) return;
    const pinW = parseFloat(stripRef.current?.style.getPropertyValue('--pin-w') ?? '') || 0;
    // only the groups that scroll: a sticky one reports its stuck position, not its place in the content
    const starts = [...el.querySelectorAll<HTMLElement>(':scope > .rb-group:not(.rb-pinned):not(.rb-pinned-end)')].map((k) => k.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft);
    el.scrollTo({ left: stepScroll(metrics(el), starts, dir, pinW), behavior: 'smooth' });
  };
  const shownGroups = fit === null || fit >= groups.length ? groups : groups.slice(0, fit);
  const hidden = fit === null || fit >= groups.length ? [] : groups.slice(fit);
  const hiddenItems: SlotItem[] = hidden.flatMap((g) => g.entries.flatMap((e) => (typeof e === 'string' ? [e] : 'node' in e ? [] : e.ids)).map((id) => byId.get(id)).filter((c): c is Command => !!c).map(commandToItem));

  const entry = (e: RibbonEntry | RibbonNode, gi: number, ei: number) => {
    if (typeof e === 'object' && 'node' in e) return <span key={e.key} class="rb-node">{e.node}</span>;
    if (typeof e === 'string') {
      const c = byId.get(e)!;
      return <Slot key={e} id={c.id} items={[commandToItem(c)]} variant="ribbon" labels={!iconsOnly} caption={p.caption} side="bottom" />;
    }
    const items = e.ids.map((id) => commandToItem(byId.get(id)!));
    return <Slot key={e.slot + gi + ei} id={e.slot} items={items} variant="ribbon" labels={!iconsOnly} caption={p.caption} side="bottom" menu={e.menu} keepOpen={e.keepOpen} radio={e.radio} fixed={e.fixed} icon={e.icon} title={e.title ? t(e.title, undefined, e.title) : undefined} />;
  };

  return (
    <div class={'ribbon' + (iconsOnly ? ' icons-only' : '')}>
      <div class="rb-tabs" role="tablist" onKeyDown={(e) => {
        const i = tabs.indexOf(p.activeTab);
        const to = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
        if (to < 0 || tabs.length === 0) return;
        e.preventDefault();
        p.onTab(tabs[to]);
        (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
      }}>
        {tabs.map((tab) => (
          <button key={tab} role="tab" tabIndex={tab === p.activeTab ? 0 : -1} class={'rb-tab' + (tab === p.activeTab ? ' on' : '')} data-testid={'ribbon-tab-' + tab} aria-label={p.tabLabel?.(tab) ?? t('tab.' + tab, undefined, tab)} aria-selected={tab === p.activeTab} onClick={() => p.onTab(tab)}>
            {p.tabLabel?.(tab) ?? t('tab.' + tab, undefined, tab)}
          </button>
        ))}
      </div>
      <div ref={stripRef} class={'rb-strip' + (edges.left ? ' edge-l' : '') + (edges.right ? ' edge-r' : '')}>
      <div class="rb-groups" ref={row}>
        {shownGroups.map((g, gi) => (
          <div class={'rb-group' + (g.pinned === 'end' ? ' rb-pinned-end' : g.pinned ? ' rb-pinned' : '')} key={g.id} role="group" aria-label={t('group.' + g.id, undefined, g.id)}>
            <div class="rb-items">{g.entries.map((e, ei) => entry(e, gi, ei))}</div>
            {iconsOnly ? null : <div class="rb-gtitle">{t('group.' + g.id, undefined, g.id)}</div>}
          </div>
        ))}
        {hidden.length ? (
          <div class="rb-group rb-more">
            <div class="rb-items"><Slot id="ribbon-more" items={hiddenItems} variant="ribbon" labels={!iconsOnly} menu icon="more" title={t('ui.ribbon.more')} side="bottom" class="rb-overflow" /></div>
            {iconsOnly ? null : <div class="rb-gtitle">&nbsp;</div>}
          </div>
        ) : null}
      </div>
      {edges.left ? <button class="rb-edge l" data-testid="ribbon-scroll-left" aria-label={t('ui.ribbon.scrollLeft', undefined, 'Scroll the ribbon left')} onClick={() => step(-1)}>‹</button> : null}
      {edges.right ? <button class="rb-edge r" data-testid="ribbon-scroll-right" aria-label={t('ui.ribbon.scrollRight', undefined, 'Scroll the ribbon right')} onClick={() => step(1)}>›</button> : null}
      </div>
    </div>
  );
}
