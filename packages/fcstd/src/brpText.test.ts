import { describe, expect, it } from 'vitest';
import { brepEdges } from './brep';
import { brpText, placeBrp } from './brpText';

const LINE = ['DBRep_DrawableShape', '', 'CASCADE Topology V1, (c) Matra-Datavision', 'Locations 1', '1', '1 0 0 5', '0 1 0 0', '0 0 1 0', 'Curve2ds 0', 'Curves 1', '1 0 0 0 1 0 0', 'Polygon3D 0', 'PolygonOnTriangulations 0', 'Surfaces 0', 'Triangulations 0', '', 'TShapes 3',
  'Ve', '1e-07', '0 0 0', '0 0', '', '0101101', '*', 'Ve', '1e-07', '10 0 0', '0 0', '', '0101101', '*', 'Ed', ' 1e-07 1 1 0', '1  1 0 0 10', '0', '', '0101000', '+3 0 -2 0 *', '', '+1 1 '].join('\n');

describe('stored shape text', () => {
  it('takes old line ends and refuses what is no shape', () => {
    expect(brpText(new TextEncoder().encode(LINE.replace(/\n/g, '\r\n')))).toBe(LINE);
    expect(() => brpText('  ')).toThrow('empty');
  });
  it('puts a placement before the one the shape has', () => {
    expect(brepEdges(LINE)[0].at).toEqual([10, 0, 0]);
    const p = placeBrp(LINE, [0, -1, 0, 100, 1, 0, 0, 0, 0, 0, 1, 7]);
    expect(brepEdges(p)[0].at.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([100, 10, 7]);
    // twice: the added places stay in order
    expect(brepEdges(placeBrp(p, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 3]))[0].at[2]).toBeCloseTo(10);
  });
});
