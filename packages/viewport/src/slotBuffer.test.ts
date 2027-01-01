import { describe, expect, it } from 'vitest';
import { SlotBuffer } from './slotBuffer';

const tri = (n: number, v: number) => new Float32Array(n * 9).fill(v);
const make = () => new SlotBuffer([3], [new Float32Array([...tri(1, 1), ...tri(2, 2)])], [{ name: 'a', start: 0, count: 3 }, { name: 'b', start: 3, count: 6 }], 3);

describe('SlotBuffer', () => {
  it('writes in place and reports only what changed', () => {
    const s = make();
    s.write('b', [tri(2, 5)]);
    expect(s.grown).toBe(0);
    expect(s.takeDirty()).toEqual([{ start: 3, count: 6 }]);
    expect(s.takeDirty()).toEqual([]);
    expect([...s.arrays[0].subarray(0, 9)]).toEqual(new Array(9).fill(1));
    expect(s.arrays[0][9]).toBe(5);
  });
  it('clears the rest of a slot that got smaller', () => {
    const s = make();
    s.write('b', [tri(1, 5)]);
    expect([...s.arrays[0].subarray(18, 27)]).toEqual(new Array(9).fill(0));
  });
  it('moves a slot that outgrew its room, and every triangle still starts on a multiple of three', () => {
    const s = make();
    for (const n of [3, 7, 2, 11]) { s.write('a', [tri(n, n)]); s.write('new' + n, [tri(1, 9)]); }
    for (const [, x] of s.slots) { expect(x.start % 3).toBe(0); expect(x.cap % 3).toBe(0); }
    expect(s.used % 3).toBe(0);
    const a = s.slots.get('a')!;
    expect([...s.arrays[0].subarray(a.start * 3, (a.start + a.count) * 3)]).toEqual(new Array(99).fill(11));
  });
  it('grows once when the spare room is gone and keeps what it held', () => {
    const s = make();
    s.write('big', [tri(400, 7)]);
    expect(s.grown).toBe(1);
    expect(s.arrays[0][0]).toBe(1);
    expect(s.arrays[0][s.slots.get('big')!.start * 3]).toBe(7);
  });
  it('keeps two slots of one name apart and drops what is not named', () => {
    const s = new SlotBuffer([3], [new Float32Array(18).fill(1)], [{ name: 'e', start: 0, count: 3 }, { name: 'e', start: 3, count: 3 }]);
    expect([...s.slots.keys()]).toEqual(['e', 'e\u00001']);
    s.keepOnly(new Set(['e']));
    expect(s.arrays[0][9]).toBe(0);
    expect(s.slots.get('e\u00001')!.count).toBe(0);
  });
});
