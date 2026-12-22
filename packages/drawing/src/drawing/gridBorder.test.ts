import { describe, expect, it } from 'vitest';
import { emptyDrawing, sheetSize } from './model';
import { renderSheet, type Prim } from './render';

const texts = (p: Prim[]) => p.filter((x): x is Extract<Prim, { t: 'text' }> => x.t === 'text' && x.layer === 'border');

describe('grid reference border', () => {
  it('is off unless the sheet asks for it', () => {
    expect(texts(renderSheet({ doc: emptyDrawing(), data: new Map() } as never))).toEqual([]);
  });
  it('labels the zones in the margin: numbers across, letters down, on opposite sides', () => {
    const doc = emptyDrawing();
    doc.sheet.grid = true;
    const t = texts(renderSheet({ doc, data: new Map() } as never));
    const [w, h] = sheetSize(doc.sheet), m = doc.sheet.margin;
    const across = t.filter((x) => /^\d+$/.test(x.s) && x.y < m).map((x) => x.s);
    const down = t.filter((x) => /^[A-Z]$/.test(x.s) && x.x < m).map((x) => x.s);
    expect(across).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);   // A3 landscape, about 50 mm a field
    expect(down).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(t.filter((x) => x.y > h - m && /^\d+$/.test(x.s))).toHaveLength(8);
    expect(t.filter((x) => x.x > w - m && /^[A-Z]$/.test(x.s))).toHaveLength(6);
    for (const x of t) { expect(x.x).toBeGreaterThan(0); expect(x.x).toBeLessThan(w); expect(x.y).toBeGreaterThan(0); expect(x.y).toBeLessThan(h); }
  });
});
