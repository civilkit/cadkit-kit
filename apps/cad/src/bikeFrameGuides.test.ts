import { describe, it, expect } from 'vitest';
import { DEFAULT_BIKE_FRAME, bikeSkeleton } from './bikeFrame';
import { bikeFrameGuides } from './bikeFrameGuides';

const P = DEFAULT_BIKE_FRAME;
const texts = (f: string): string[] => bikeFrameGuides(P, f).map((m) => m.text);

describe('the Bicycle frame wizard guides', () => {
  it('the seat angle field shows the angle and the seat tube length', () => {
    expect(texts('seatAngle')).toEqual(['73°', '540 mm']);
    const arc = bikeFrameGuides(P, 'seatAngle')[0].path!;
    expect(arc.length).toBeGreaterThan(5);
    expect(arc.every((q) => q[1] === 0)).toBe(true);
  });
  it('the head angle field shows its angle and the head tube length', () => {
    expect(texts('headAngle')).toEqual(['72°', '130 mm']);
  });
  it('stack and reach show both, the chain stay shows its length and the drop', () => {
    expect(texts('stack')).toEqual(['532 mm', '385 mm']);
    expect(texts('reach')).toEqual(['532 mm', '385 mm']);
    expect(texts('chainStay')).toEqual(['420 mm', '70 mm']);
  });
  it('a seat stay tube field shows the stay length and its angles', () => {
    const m = bikeFrameGuides(P, 'seatStayD');
    expect(m.length).toBe(3);
    const sk = bikeSkeleton(P), pt = (id: string) => sk.points.find((q) => q.id === id)!;
    const a = pt('ssFootL'), b = pt('ssTubeL');
    const want = Math.round(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 10) / 10;
    expect(m[0].text).toBe(`${want} mm`);
    expect(m[1].text).toMatch(/°$/);
    expect(m[2].text).toMatch(/°$/);
  });
  it('every tube field and geometry field gives something, and an unknown field gives nothing', () => {
    for (const f of ['seatAngle', 'headAngle', 'seatTube', 'headTube', 'stack', 'reach', 'wheelbase', 'chainStay', 'bbDrop', 'dropoutSpacing', 'shellWidth', 'forkLength', 'forkOffset', 'seatStayDrop']) expect(bikeFrameGuides(P, f).length, f).toBeGreaterThan(0);
    for (const k of ['head', 'top', 'down', 'seat', 'shell', 'chainStay', 'seatStay']) for (const s of ['D', 'T']) expect(bikeFrameGuides(P, k + s).length, k + s).toBeGreaterThan(0);
    expect(bikeFrameGuides(P, 'drive')).toEqual([]);
  });
  it('follows the numbers typed', () => {
    expect(bikeFrameGuides({ ...P, seatAngle: 68 }, 'seatAngle')[0].text).toBe('68°');
  });
});
