// After a pull that made a part longer or shorter: the row of slots or fins on it as it is, as many as fit at the old spacing, or the same number spread
// out (refills in @kit/live-pull finds the ways). Whichever is taken replaces the pull in the history, so it stays one undo step.
import { signal } from '@preact/signals-core';
import type { PartJson } from '@kit/live-view';
import type { DocPatch } from '../docFields';

export interface RowWay { kind: 'keep' | 'fill' | 'spread'; count: number; doc: PartJson }
export interface RowNow { /** "slots", "fins" */ what: string; ways: RowWay[]; chosen: number; busy: boolean }
/** The part and what the kernel said of it. */
export interface Built { doc: PartJson; reply: unknown }
interface Fit { count: number; what: string; options: Array<{ kind: 'fill' | 'spread'; count: number; doc: unknown }> }

export const pullRow = signal<RowNow | null>(null);

/** What makes `after` of `before`: the steps that differ, and the variables when they do. The steps are the same ones in the same order. */
export function patchOf(before: PartJson, after: PartJson): DocPatch {
  const old = new Map(before.features.map((f) => [f.id, JSON.stringify(f)])), features: Record<string, Record<string, unknown>> = {};
  for (const f of after.features) if (old.get(f.id) !== JSON.stringify(f)) features[f.id] = f as Record<string, unknown>;
  const vars = JSON.stringify(before.variables ?? []) !== JSON.stringify(after.variables ?? []);
  return { ...(vars ? { variables: after.variables ?? [] } : {}), ...(Object.keys(features).length ? { features } : {}) };
}

export interface RowHost {
  fit(face: string, before: Built, after: PartJson): Promise<Fit | null>;
  /** The last step taken back and this part made of the one before it, as one step. False when the part stayed as it was. */
  replace(before: PartJson, to: PartJson): Promise<boolean>;
}

export class RowAfterPull {
  private turn = 0;
  private before: PartJson | null = null;
  constructor(private readonly host: RowHost) {}

  forget(): void { this.turn++; this.before = null; if (pullRow.value) pullRow.value = null; }
  /** Nothing is said when the part has no such row; that takes a few builds beside the page to find out. */
  async offer(face: string, before: Built, after: PartJson): Promise<void> {
    this.forget();
    const my = this.turn, r = await this.host.fit(face, before, after).catch(() => null);
    if (my !== this.turn || !r?.options.length) return;
    this.before = before.doc;
    pullRow.value = { what: r.what, chosen: 0, busy: false, ways: [{ kind: 'keep', count: r.count, doc: after }, ...r.options.map((o) => ({ kind: o.kind, count: o.count, doc: o.doc as PartJson }))] };
  }
  async choose(i: number): Promise<void> {
    const x = pullRow.value, my = this.turn, { before } = this;
    if (!x || !before || x.busy || i === x.chosen || !x.ways[i]) return;
    pullRow.value = { ...x, busy: true };
    const good = await this.host.replace(before, x.ways[i].doc).catch(() => false);
    if (my === this.turn) pullRow.value = { ...x, chosen: good ? i : x.chosen, busy: false };
  }
}
