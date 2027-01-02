import { describe, expect, it } from 'vitest';
import { drawLegend, type PictureSpec } from './resultPicture';

/** Records what is drawn: the context has no pixels in the test environment. */
function recorder() {
  const texts: Array<{ s: string; x: number; y: number }> = [], stops: string[] = [], arcs: Array<[number, number]> = [];
  const joins: string[] = [], rings: Array<{ colour: string; alpha: number }> = [];
  let ringing = false;
  const ctx = {
    globalAlpha: 1, lineJoin: 'miter', strokeStyle: '',
    strokeText() { joins.push(this.lineJoin); },
    beginPath() { ringing = false; },
    arc: (x: number, y: number) => { ringing = true; if (!arcs.some((a) => a[0] === x && a[1] === y)) arcs.push([x, y]); },
    stroke() { if (ringing) rings.push({ colour: this.strokeStyle, alpha: this.globalAlpha }); },
  };
  Object.assign(ctx, {
    save: () => {}, restore: () => {}, fill: () => {}, fillRect: () => {}, strokeRect: () => {},
    measureText: (t: string) => ({ width: t.length * 7 }),
    createLinearGradient: () => ({ addColorStop: (_: number, c: string) => stops.push(c) }),
    fillText: (t: string, x: number, y: number) => texts.push({ s: t, x, y }),
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, stops, arcs, joins, rings };
}
const spec: PictureSpec = {
  title: 'Von Mises stress (MPa)', ticks: ['0', '3', '≥ 6'], colours: ['rgb(1,2,3)', 'rgb(4,5,6)'], lines: ['Highest 14.3 MPa', 'Lowest 0.01 MPa'],
  points: [{ x: 100, y: 50, label: 'Max 14.3 MPa' }, { x: 780, y: 60, label: 'Min 0.01 MPa' }],
};

describe('the saved result picture', () => {
  it('carries the title, the scale with its values, the highest and lowest, and their marks', () => {
    const r = recorder();
    drawLegend(r.ctx, 800, 600, 1, spec);
    const said = r.texts.map((t) => t.s);
    for (const s of ['Von Mises stress (MPa)', '0', '3', '≥ 6', 'Highest 14.3 MPa', 'Lowest 0.01 MPa', 'Max 14.3 MPa', 'Min 0.01 MPa']) expect(said).toContain(s);
    expect(r.stops).toEqual(['rgb(1,2,3)', 'rgb(4,5,6)']);
    expect(r.arcs).toEqual([[100, 50], [780, 60]]);
    for (const t of r.texts) { expect(t.x).toBeGreaterThanOrEqual(0); expect(t.x + t.s.length * 7).toBeLessThanOrEqual(800); expect(t.y).toBeLessThanOrEqual(600); }
  });
  it('outlines its lettering with round joins, so no spikes stick out of it at 2x', () => {
    const r = recorder();
    drawLegend(r.ctx, 1600, 1200, 2, spec);
    expect(r.joins.length).toBeGreaterThan(0);
    expect(new Set(r.joins)).toEqual(new Set(['round']));
  });
  it('rings a mark in white and dark, and dims one that is behind the part', () => {
    const r = recorder();
    drawLegend(r.ctx, 800, 600, 1, { ...spec, points: [{ x: 100, y: 50, label: 'a' }, { x: 300, y: 60, label: 'b', behind: true }] });
    expect(r.rings.map((g) => g.colour)).toEqual(['#fff', '#111', '#fff', '#111']);
    expect(r.rings[1]!.alpha).toBe(1);
    expect(r.rings[3]!.alpha).toBeLessThan(0.6);
  });
  it('draws no colour bar when there are no colours on the part', () => {
    const r = recorder();
    drawLegend(r.ctx, 800, 600, 1, { ...spec, ticks: [], colours: [] });
    expect(r.stops).toEqual([]);
    expect(r.texts.map((t) => t.s)).toContain('Highest 14.3 MPa');
  });
});
