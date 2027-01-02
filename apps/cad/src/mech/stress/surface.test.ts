import { describe, expect, it } from 'vitest';
import { stressColour, stressSurface } from './surface';

const result = {
  nodes: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0]],
  boundaryFaces: [{ nodes: [0, 1, 2, 3, 4, 5] }],
  vonMises: [0, 50, 100, 25, 75, 50],
};

describe('the stress colours', () => {
  it('runs from blue at nothing to red at the peak', () => {
    const lo = stressColour(0), hi = stressColour(1);
    expect(lo[2]).toBeGreaterThan(lo[0]);
    expect(hi[0]).toBeGreaterThan(hi[2]);
  });
  it('draws each boundary face as four flat triangles with a colour per corner', () => {
    const s = stressSurface(result);
    expect(s.indices.length).toBe(12);
    expect(s.positions.length).toBe(36);
    expect(s.colors.length).toBe(36);
    expect(s.normals.slice(0, 3)).toEqual([0, 0, 1]);
    // node 2, the peak, is the ninth corner; the view takes vertex colours as linear light
    const shown = s.colors.slice(24, 27).map((c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
    shown.forEach((c, i) => expect(c).toBeCloseTo(stressColour(1)[i]!, 5));
  });
});
