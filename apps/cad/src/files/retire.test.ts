import { describe, expect, it } from 'vitest';
import { createSnapshots, memoryBackend, pruneIds, type Snapshot } from './snapshots';
import { retireSlot } from './retire';
import { slotKey, writeAutosave, readAutosave } from './autosave';

const kv = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const part = (n: number) => ({ format: 'ck-part', version: 1, name: 'Bracket', features: Array.from({ length: n }, (_, i) => ({ id: `F${i}` })) });
const stored = (doc: unknown = part(3)) => { const s = kv(); writeAutosave(s, 'Bracket', doc, 1000, undefined, slotKey('a')); return { s, a: { ...readAutosave(s, slotKey('a'))!, key: slotKey('a') } }; };

describe('giving up a stored session', () => {
  it('keeps every part in the versions before the slot is cleared', async () => {
    const tabs = { format: 'cad-tabs', tabs: [{ name: 'Bracket', doc: part(3), active: true }, { name: 'Lid', doc: part(2), active: false }] };
    const { s, a } = stored(tabs), backend = memoryBackend(), snaps = createSnapshots(backend);
    expect(await retireSlot(s, snaps, a)).toBe(true);
    expect(backend.items.map((x) => [x.name, x.features, x.reason])).toEqual([['Bracket', 3, 'drop'], ['Lid', 2, 'drop']]);
    expect(s.getItem(slotKey('a'))).toBeNull();
  });
  it('leaves the slot where it is when the versions cannot be written', async () => {
    const { s, a } = stored();
    expect(await retireSlot(s, createSnapshots(null), a)).toBe(false);
    const broken = { all: async () => [], put: async () => { throw new Error('quota'); }, remove: async () => {} };
    expect(await retireSlot(s, createSnapshots(broken), a)).toBe(false);
    expect(s.getItem(slotKey('a'))).not.toBeNull();
  });
});

describe('versions given up stay a day', () => {
  const snap = (i: number, reason: Snapshot['reason'], age: number): Snapshot => ({ id: String(i), time: 1e9 - age, name: 'p', features: 1, reason, doc: {} });
  it('keeps them past the ten newest, ten at most', () => {
    const newer = Array.from({ length: 12 }, (_, i) => snap(i, 'auto', i));
    const given = Array.from({ length: 12 }, (_, i) => snap(100 + i, 'drop', 1000 + i));
    const gone = new Set(pruneIds([...newer, ...given], 1e9));
    expect(given.filter((x) => !gone.has(x.id)).length).toBe(10);
    expect(pruneIds([...newer, snap(99, 'drop', 25 * 3600_000)], 1e9)).toContain('99');
  });
});
