import { describe, expect, it } from 'vitest';
import { accentFor, contrast, hexToRgb, oklchToRgb, rgbToHex, rgbToOklch } from './accentColour';

describe('accent colour from one pick (OKLCH)', () => {
  it('round-trips through OKLCH', () => {
    for (const h of ['#0b74dc', '#e5484d', '#2da44e', '#7d6fd6', '#000000', '#ffffff']) expect(rgbToHex(oklchToRgb(rgbToOklch(hexToRgb(h)!)))).toBe(h);
  });
  it('keeps a colour that already reads on the panel, as chosen', () => {
    expect(accentFor('#0b74dc', '#ffffff')!.accent).toBe('#0b74dc');
    expect(accentFor('#4da3ff', '#1b232c')!.accent).toBe('#4da3ff');
  });
  it('moves only the lightness of one that does not: darker on light, lighter on dark, 3:1 against the panel', () => {
    const light = accentFor('#ffd84d', '#ffffff')!, dark = accentFor('#1d2b6b', '#1b232c')!;
    expect(contrast(hexToRgb(light.accent)!, [1, 1, 1])).toBeGreaterThanOrEqual(3);
    expect(contrast(hexToRgb(dark.accent)!, hexToRgb('#1b232c')!)).toBeGreaterThanOrEqual(3);
    expect(Math.abs(rgbToOklch(hexToRgb(light.accent)!)[2] - rgbToOklch(hexToRgb('#ffd84d')!)[2])).toBeLessThan(8);   // same hue
  });
  it('text on the accent reaches 4.5:1 where white or ink can', () => {
    for (const [h, p] of [['#0b74dc', '#ffffff'], ['#4da3ff', '#1b232c'], ['#e5484d', '#ffffff'], ['#2da44e', '#1b232c']]) {
      const a = accentFor(h, p)!;
      expect(contrast(hexToRgb(a.on)!, hexToRgb(a.accent)!)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('a tint for selected rows: pale on light, deep on dark', () => {
    expect(rgbToOklch(hexToRgb(accentFor('#0b74dc', '#ffffff')!.soft)!)[0]).toBeGreaterThan(0.9);
    expect(rgbToOklch(hexToRgb(accentFor('#0b74dc', '#1b232c')!.soft)!)[0]).toBeLessThan(0.4);
  });
  it('nothing for a colour that does not parse', () => { expect(accentFor('blue', '#fff')).toBeNull(); });
});
