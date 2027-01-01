import { describe, expect, it } from 'vitest';
import { inPieces, piece } from './pieces';

const busy = (ms: number): void => { const t = performance.now(); while (performance.now() - t < ms); };
describe('thinking in pieces', () => {
  const sum = (count: { n: number }) => (): number => { let s = 0; for (let i = 0; i < 10; i++) s += piece(() => { count.n++; busy(2); return piece(() => i); }); return s; };
  it('gives the same answer, asks each question once and rests in between', async () => {
    const count = { n: 0 };
    let rests = 0;
    expect(await inPieces(sum(count), 5, async () => { rests++; })).toBe(45);
    expect(count.n).toBe(10);
    expect(rests).toBeGreaterThan(1);
    expect(rests).toBeLessThan(10);
  });
  it('can be given up', async () => { expect(await inPieces(sum({ n: 0 }), 5, async () => false)).toBeUndefined(); });
  it('passes on what goes wrong', async () => { await expect(inPieces(() => piece(() => { throw new Error('no'); }), 5)).rejects.toThrow('no'); });
  it('outside of it a piece is just done', () => { expect(sum({ n: 0 })()).toBe(45); });
});
