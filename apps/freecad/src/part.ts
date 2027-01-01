// One part, large: its history, and its sizes to change. Every change rebuilds the part; one that cannot be built is put back.
import type { FcResult, FcSize } from '@kit/fcstd';
import { Viewport, type ViewBody } from '@kit/viewport';
import type { Lane } from './kernel';
import { dress } from './picture';
import { tooSmall } from './met';
import { because, headline, kindOf, stepNote, typeName } from './words';

export interface Shown { name: string; result: FcResult; /** null when there is no shape, or when it has to be built again */ body: ViewBody | null; /** the history was cut off by the time limit */ again?: () => Promise<Shown | null> }
type Part = FcResult['part'];
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
/** A copy that may be written to; the STEP texts of exact solids are shared, they never change. */
const copyOf = (p: Part): Part => ({ ...p, features: structuredClone(p.features), ...(p.variables ? { variables: structuredClone(p.variables) } : {}) }) as Part;
const sizeOf = (x: ViewBody | null): number => { const q = (x as { box?: { min: number[]; max: number[] } } | null)?.box; return q ? Math.hypot(...q.max.map((m, i) => m - q.min[i])) : 0; };
const show = (v: number): string => String(Math.round(v * 1e6) / 1e6);
/** A number as people type it, with a comma too. */
export const readNumber = (s: string): number => (/^\s*[-+]?(\d+([.,]\d*)?|[.,]\d+)\s*$/.test(s) ? Number(s.replace(',', '.')) : NaN);

/** The importer's own text, folded away. */
const details = (text: string): HTMLElement[] => {
  if (!text) return [];
  const d = make('details');
  d.append(make('summary', 'Details'), make('p', text));
  return [d];
};

export class PartView {
  private vp: Viewport | null = null;
  private now: Shown | null = null;
  private part: Part | null = null;
  private readonly values = new Map<FcSize, number>();
  private last: { volume: number; area: number; errors: string[] } | null = null;
  private turn = 0;
  /** the size of the part when the view was last fitted to it */
  private shown = 0;
  private line: Promise<void> = Promise.resolve();
  private readonly box = $<HTMLDialogElement>('part');

  constructor(private readonly lane: () => Lane, private readonly changed: (was: Shown, now: Shown) => void) {
    $('p-close').addEventListener('click', () => this.box.close());
    this.box.addEventListener('close', () => { if (this.box.open) return; /* (the event comes late: another part is open already) */ this.turn++; this.putBack(); this.now = null; });
    $('p-fit').addEventListener('click', () => this.vp?.fit());
    $('p-reset').addEventListener('click', () => this.reset());
    $('p-save').addEventListener('click', () => this.save());
    $('p-long').addEventListener('click', () => void this.long());
  }
  theme(): void { this.vp?.refreshTheme(); }

  open(s: Shown): void {
    this.turn++;
    this.putBack();
    this.now = s; this.part = s.result.part; this.last = null; this.values.clear();
    const r = s.result;
    $('p-name').textContent = s.name;
    $('p-kind').textContent = headline(r); $('p-kind').dataset.kind = kindOf(r);
    const why = because(r);
    $('p-why').replaceChildren(make('p', why.text), ...details(why.details)); $('p-why').hidden = !why.text;
    $('p-long').hidden = !s.again;
    $<HTMLButtonElement>('p-save').disabled = !r.part.features.length;
    this.say('');
    this.sizes(r.sizes);
    this.steps(r);
    if (!this.box.open) this.box.showModal();
    this.vp ??= this.view();
    this.vp.requestFit(); this.vp.setBody(s.body); this.fit(s.body);
    this.buttons();
    if (!s.body && s.result.part.features.length) void this.build(s, this.turn);
  }
  private async build(s: Shown, mine: number): Promise<void> {
    this.say('Building the part');
    const b = await this.lane().build(s.result.part).catch(() => null);
    if (mine !== this.turn) return;
    this.say(b?.body ? '' : 'The part could not be built.', !b?.body);
    if (!b?.body || this.values.size) return;
    this.last = b; this.vp!.requestFit(); this.vp!.setBody(b.body); this.fit(b.body);
  }
  private fit(body: ViewBody | null): void { this.vp!.fit(); this.shown = sizeOf(body); }
  private view(): Viewport {
    const vp = new Viewport($('view'), { onPick: () => undefined, onHover: () => undefined });
    dress(vp);
    new ResizeObserver(() => vp.resize()).observe($('view'));
    return vp;
  }
  private say(text: string, warn = false): void { const e = $('p-say'); e.textContent = text; e.hidden = !text; e.classList.toggle('warn', warn); }
  private buttons(): void { $<HTMLButtonElement>('p-reset').disabled = !this.values.size; }

  private sizes(list: FcSize[]): void {
    const at = $('p-sizes');
    at.replaceChildren();
    $('sizes').hidden = !this.part?.features.length;
    if (!list.length) { at.append(make('p', this.now?.result.kind === 'solid' ? 'An exact solid has no sizes to change.' : this.now?.result.drawn ? 'Its sizes are in the sketches of the part: save it and open it in CadKit to change them.' : 'This part has no sizes to change.', 'quiet')); return; }
    let group = '', rows: HTMLElement | null = null;
    list.forEach((s, i) => {
      if (s.object !== group || !rows) { group = s.object; at.append(make('h4', s.label)); rows = make('div', '', 'rows'); at.append(rows); }
      const field = make('input'), name = make('label', s.name), unit = make('span', s.unit, 'unit');
      field.id = `size-${i}`; name.htmlFor = field.id;
      field.type = 'text'; field.inputMode = 'decimal'; field.autocomplete = 'off'; field.value = show(s.value);
      field.addEventListener('focus', () => field.select());
      field.addEventListener('keydown', (e) => { if (e.key === 'Enter') field.blur(); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); field.value = show(this.values.get(s) ?? s.value); field.blur(); } });
      field.addEventListener('change', () => this.change(s, field));
      const row = make('div', '', 'row');
      row.append(name, field, unit); rows.append(row);
    });
  }
  private steps(r: FcResult): void {
    $('steps').hidden = !r.steps.length;
    $('p-steps').replaceChildren(...r.steps.map((s) => {
      const li = make('li'), note = stepNote(s), type = typeName(s.type), line = make('div', '', 'name');
      li.dataset.state = s.state;
      line.append(make('span', s.label)); if (type && type !== s.label) line.append(make('span', type, 'quiet'));
      li.append(line); if (note.text) li.append(make('p', note.text, 'quiet'), ...details(note.details));
      return li;
    }));
  }

  private change(s: FcSize, field: HTMLInputElement): void {
    const before = this.values.get(s) ?? s.value, v = readNumber(field.value);
    if (!Number.isFinite(v)) { field.value = show(before); this.say('That is not a number, so nothing was changed.', true); return; }
    if (tooSmall(before, v, s.unit)) { field.value = show(before); this.say(`${s.name} must be above zero.`, true); return; }
    if (v === before) { field.value = show(before); return; }
    const mine = this.turn;
    this.line = this.line.then(async () => {
      if (mine !== this.turn || !this.part) return;
      this.say(`Rebuilding with ${s.label}, ${s.name.toLowerCase()} ${show(v)}${s.unit ? ` ${s.unit}` : ''}`);
      const lane = this.lane(), first = this.last ?? await lane.build(this.part), next = copyOf(this.part);
      s.set(next, v);
      const b = await lane.build(next), bad = !b.body || b.errors.some((e) => !first.errors.includes(e)) || !(b.volume > 0);
      if (mine !== this.turn) { s.set(copyOf(this.part), s.value); return; }
      if (bad) {
        s.set(copyOf(this.part), before); // (what the importer remembers of it goes back too)
        this.last = first; field.value = show(before);
        this.say(`The part cannot be built with ${show(v)}, so it stays at ${show(before)}.`, true);
        return;
      }
      if (v === s.value) this.values.delete(s); else this.values.set(s, v);
      field.value = show(v); field.classList.toggle('on', this.values.has(s));
      // a part that has grown or shrunk a good deal is brought back into view
      this.part = next; this.last = b; this.vp!.setBody(b.body);
      if (Math.abs(sizeOf(b.body) - this.shown) > 0.05 * this.shown) this.fit(b.body);
      const same = Math.abs(b.volume - first.volume) <= 1e-9 * first.volume && Math.abs(b.area - first.area) <= 1e-9 * first.area;
      this.say(same ? (this.now!.result.kind === 'partial' ? 'The shape is the same: this step lies before an exact solid.' : 'The shape is the same with this number.') : 'Rebuilt.', same);
      this.buttons();
    }).catch((e: Error) => { field.value = show(before); this.say(`It could not be rebuilt: ${e.message}`, true); });
  }
  /** The importer remembers the numbers it was given; they go back when the part is left. */
  private putBack(): void { if (this.part) for (const s of this.values.keys()) s.set(copyOf(this.part), s.value); this.values.clear(); }
  private reset(): void { if (this.now) this.open(this.now); }

  private save(): void {
    if (!this.part || !this.now) return;
    const a = make('a'), url = URL.createObjectURL(new Blob([JSON.stringify({ ...this.part, name: this.now.name })], { type: 'application/json' }));
    a.href = url; a.download = `${this.now.name}.ckpart`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  private async long(): Promise<void> {
    const s = this.now, mine = this.turn, b = $<HTMLButtonElement>('p-long');
    if (!s?.again) return;
    b.disabled = true; this.say('Rebuilding the history. This can take minutes.');
    const r = await s.again().catch(() => null);
    b.disabled = false;
    if (r) this.changed(s, r);
    if (mine !== this.turn) return;
    if (r) this.open(r); else this.say('The history could not be rebuilt.', true);
  }
}
