// Vertex data split into named slots (one per face, or one per edge) inside buffers that already live on the graphics card. A live drag
// writes only the slots that changed; nothing is allocated unless a slot outgrows both its room and the spare room at the end.
// Plain typed arrays, no three.js, so it is tested without WebGL.

export interface Slot { start: number; count: number; cap: number }
/** A run of items (vertices or segments) whose bytes changed since the last `takeDirty`. */
export interface Dirty { start: number; count: number }

export interface SlotInit { name: string; start: number; count: number }

const ROOM = 1.25;

export class SlotBuffer {
  /** One array per attribute; `strides[k]` numbers per item. Unused items are all zero, so they draw nothing. */
  arrays: Float32Array[];
  readonly slots = new Map<string, Slot>();
  /** Items in use, spare room at the end excluded. */
  used = 0;
  capacity: number;
  /** Counts how often the arrays had to be replaced by larger ones (the caller must then hand new buffers to the card). */
  grown = 0;
  private dirty: Dirty[] = [];

  /** `whole`: items that are drawn together (3 for the corners of a triangle). Every slot starts and ends on a multiple of it, or every triangle
   *  behind the slot would be put together from corners of two others. */
  constructor(readonly strides: number[], source: Float32Array[], init: SlotInit[], private readonly whole = 1) {
    const total = init.reduce((n, s) => n + s.count, 0);
    this.capacity = Math.ceil(total * ROOM) + 64;
    this.arrays = strides.map((s) => new Float32Array(this.capacity * s));
    const seen = new Map<string, number>();
    for (const s of init) {
      // the same name again: a number behind it, in order, so both can be written to
      const nth = seen.get(s.name) ?? 0, name = nth ? `${s.name}\u0000${nth}` : s.name;
      seen.set(s.name, nth + 1);
      this.slots.set(name, { start: this.used, count: s.count, cap: s.count });
      strides.forEach((k, a) => this.arrays[a].set(source[a].subarray(s.start * k, (s.start + s.count) * k), this.used * k));
      this.used += s.count;
    }
  }

  /** Write a slot. `data[k]` holds `strides[k] * count` numbers. A slot that got bigger than its room moves to the end; a new name gets a slot there. */
  write(name: string, data: Float32Array[]): void {
    const count = Math.floor(data[0].length / this.strides[0]);
    let s = this.slots.get(name);
    if (!s || count > s.cap) {
      const cap = Math.ceil((count * ROOM) / this.whole) * this.whole;
      if (this.used + cap > this.capacity) this.grow(this.used + cap);
      if (s) this.zero(s.start, s.count);
      s = { start: this.used, count: 0, cap };
      this.used += cap;
      this.slots.set(name, s);
    }
    this.strides.forEach((k, a) => this.arrays[a].set(data[a].length === count * k ? data[a] : data[a].subarray(0, count * k), s!.start * k));
    if (count < s.count) this.zero(s.start + count, s.count - count);
    this.mark(s.start, count);
    s.count = count;
  }

  /** Empty a slot (the face went away). */
  drop(name: string): void {
    const s = this.slots.get(name);
    if (!s || !s.count) return;
    this.zero(s.start, s.count);
    s.count = 0;
  }

  /** Empty every slot that is not named. */
  keepOnly(names: ReadonlySet<string>): void { for (const [n, s] of this.slots) if (s.count && !names.has(n)) this.drop(n); }

  private zero(start: number, count: number): void {
    this.strides.forEach((k, a) => this.arrays[a].fill(0, start * k, (start + count) * k));
    this.mark(start, count);
  }

  private grow(need: number): void {
    this.capacity = Math.ceil(need * ROOM) + 64;
    this.arrays = this.arrays.map((old, a) => { const n = new Float32Array(this.capacity * this.strides[a]); n.set(old); return n; });
    this.grown++;
    this.dirty = [];
  }

  private mark(start: number, count: number): void { if (count > 0) this.dirty.push({ start, count }); }

  /** The changed runs since the last call, joined where they touch or nearly touch (many tiny uploads cost more than a few larger ones). */
  takeDirty(gap = 256): Dirty[] {
    const d = this.dirty.sort((a, b) => a.start - b.start);
    this.dirty = [];
    const out: Dirty[] = [];
    for (const r of d) {
      const l = out[out.length - 1];
      if (l && r.start <= l.start + l.count + gap) l.count = Math.max(l.count, r.start + r.count - l.start);
      else out.push({ ...r });
    }
    return out;
  }
}
