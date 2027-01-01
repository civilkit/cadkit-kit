// The history list: one row per step of the part with the numbers people would recognise, and the ones a pull is changing lit up.
import { fieldValue, tidy, type NumberNow, type PartJson } from '@kit/live-view';

type Feature = PartJson['features'][number];
const ICON: Record<string, string> = {
  sketch: '<path d="M3 14.5 12.5 5l2 2L5 16.5H3z M11 6.5l2 2"/>', extrude: '<path d="M3 12l6 3 6-3-6-3zM9 9V2M6 5l3-3 3 3"/>', cut: '<path d="M3 6l6-3 6 3v6l-6 3-6-3zM7 8h4v4H7z"/>',
  fillet: '<path d="M3 15V9a6 6 0 0 1 6-6h6"/>', chamfer: '<path d="M3 15V9l6-6h6"/>', plane: '<path d="M2 11l5-6h9l-5 6z"/>', hole: '<circle cx="9" cy="9" r="6"/><circle cx="9" cy="9" r="2.5"/>',
  shell: '<path d="M3 3v12h12V3M6 3v9h6V3"/>', lpattern: '<path d="M2 6h4v6H2zM7 6h4v6H7zM12 6h4v6h-4z"/>', cpattern: '<circle cx="9" cy="3.5" r="1.8"/><circle cx="14" cy="7.5" r="1.8"/><circle cx="12" cy="13.5" r="1.8"/><circle cx="6" cy="13.5" r="1.8"/><circle cx="4" cy="7.5" r="1.8"/>', mirror: '<path d="M9 2v14M6 5L2 13h4zM12 5l4 8h-4z"/>', variable: '<path d="M4 7h10M4 11h10"/>', revolve: '<path d="M9 2v14M4 6c0 4 10 4 10 0M12 4l2 2-2 2"/>',
};
const WORD: Record<string, string> = { sketch: 'Sketch', extrude: 'Extrude', fillet: 'Round', chamfer: 'Chamfer', plane: 'Plane', hole: 'Hole', shell: 'Shell', lpattern: 'Row of copies', cpattern: 'Ring of copies', mirror: 'Mirror', revolve: 'Revolve' };
const kind = (f: Feature): string => (f.type === 'extrude' && f.op === 'cut' ? 'cut' : f.type);

export function rowName(f: Feature, all: Feature[]): string {
  if (f.name) return f.name;
  const k = kind(f), n = all.filter((x) => kind(x) === k).indexOf(f) + 1;
  return `${k === 'cut' ? 'Cut' : WORD[k] ?? k} ${n}`;
}

function numberOf(f: Feature, part: PartJson): string {
  const n = (k: string) => fieldValue(part, f[k]);
  if (f.type === 'sketch') {
    const pts = (f.points ?? []) as Array<{ x: number; y: number }>, es = (f.entities ?? []) as Array<{ r?: number }>;
    if (es.length === 1 && es[0].r) return `\u2300 ${tidy(es[0].r * 2)}`;
    if (pts.length < 2) return '';
    const dims = (t: string) => ((f.constraints ?? []) as Array<{ type: string; value?: number; expr?: string }>).filter((c) => c.type === t).map((c) => fieldValue(part, c.expr ?? c.value) ?? 0);
    if (dims('hdist').length && dims('vdist').length) return es.length === pts.length ? `${tidy(Math.max(...dims('hdist')))} \u00d7 ${tidy(Math.max(...dims('vdist')))} mm` : '';
    const w = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)), h = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
    return `${tidy(w)} \u00d7 ${tidy(h)} mm`;
  }
  if (f.type === 'lpattern' || f.type === 'cpattern') { const c = n('count'), s = f.type === 'lpattern' ? n('spacing') : null; return c === null ? '' : `${tidy(c)}${s === null ? '' : `, every ${tidy(s)} mm`}`; }
  const v = n('depth') ?? n('radius') ?? n('distance') ?? n('thickness') ?? n('offset') ?? n('diameter');
  return v === null ? '' : `${f.type === 'fillet' ? 'R ' : ''}${tidy(v)} mm`;
}

export class HistoryList {
  private rows = new Map<string, { li: HTMLLIElement; num: HTMLElement }>();
  private lit = new Set<string>();
  constructor(private readonly host: HTMLElement) {}

  show(part: PartJson): void {
    this.rows.clear(); this.lit.clear();
    this.host.replaceChildren();
    for (const v of part.variables ?? []) this.row(v.name, v.name.charAt(0).toUpperCase() + v.name.slice(1).replace(/_/g, ' '), 'variable', `${tidy(Number(v.expr))} mm`);
    for (const f of part.features) this.row(f.id, rowName(f, part.features), kind(f), numberOf(f, part));
  }
  private row(id: string, name: string, icon: string, num: string): void {
    const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span');
    li.innerHTML = `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICON[icon] ?? ICON.extrude}</svg>`;
    a.className = 'name'; a.textContent = name;
    b.className = 'num'; b.textContent = num;
    li.append(a, b);
    this.host.append(li);
    this.rows.set(id, { li, num: b });
  }

  /** While a pull runs: the part at this moment (its numbers) and the rows that own the pulled numbers. */
  live(part: PartJson, numbers: NumberNow[]): void {
    const owners = new Set(numbers.map((n) => n.feature || n.field));
    for (const v of part.variables ?? []) this.put(v.name, `${tidy(Number(v.expr))} mm`);
    for (const f of part.features) this.put(f.id, numberOf(f, part));
    for (const id of new Set([...owners, ...this.lit])) this.rows.get(id)?.li.classList.toggle('on', owners.has(id));
    if (![...owners].every((o) => this.lit.has(o))) this.rows.get([...owners][0])?.li.scrollIntoView({ block: 'nearest' });
    this.lit = owners;
  }
  private put(id: string, text: string): void { const r = this.rows.get(id); if (r && r.num.textContent !== text) r.num.textContent = text; }
}
