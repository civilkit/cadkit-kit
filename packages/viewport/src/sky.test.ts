import { describe, expect, it } from 'vitest';
import { skyColors, sanitizeHour, CATIA_SKY } from './sky';

const lum = (c: string) => { const n = parseInt(c.slice(1), 16); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; };

describe('skyColors', () => {
  it('is dark at night and bright at noon', () => {
    expect(lum(skyColors(0).bottom)).toBeLessThan(40);
    expect(lum(skyColors(12).bottom)).toBeGreaterThan(160);
  });
  it('wraps around the day and returns valid hex', () => {
    expect(skyColors(24)).toEqual(skyColors(0));
    expect(skyColors(-1)).toEqual(skyColors(23));
    for (let h = 0; h < 24; h += 0.5) expect(skyColors(h).top).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('has a warm horizon at dusk (red above blue)', () => {
    const c = parseInt(skyColors(18).bottom.slice(1), 16);
    expect((c >> 16) & 255).toBeGreaterThan(c & 255);
  });
  it('treats a bad hour as noon', () => {
    expect(sanitizeHour(NaN)).toBe(12);
    expect(skyColors(NaN)).toEqual(skyColors(12));
  });
  it('the CATIA backdrop is not an hour: it is kept as it is and is a plum-to-magenta gradient', () => {
    expect(sanitizeHour(CATIA_SKY)).toBe(CATIA_SKY);
    expect(skyColors(CATIA_SKY)).toEqual({ top: '#4e2a5c', bottom: '#a02a82' });
  });
});
