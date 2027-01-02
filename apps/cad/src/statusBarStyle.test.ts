import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');
const rule = (selector: string): string => { const i = css.indexOf(selector + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };

// measured at 1280 wide: a long sketch instruction held its whole width on one line, "Ready" was cut to "R" and the snap, grid and spacing controls went off
describe('a long sketch instruction on the status bar', () => {
  const hint = rule('#app:not([data-narrow]):not([data-layout="phone"]) .status > .sketch-hint');
  it('wraps onto a second line instead of holding one line', () => {
    expect(hint).toContain('white-space: normal');
    expect(hint).toContain('max-width: 440px');
  });
  // a min-width pushed Snap, Grid and help off a phone, and took the readouts from beside a short hint
  it('takes no room a short one does not need', () => { expect(hint).not.toContain('min-width'); expect(hint).not.toContain('flex:'); });
  it('leaves "Ready" whole, off the phone', () => { expect(rule('#app:not([data-layout="phone"]) .status > .ready')).toContain('flex: none'); });
});
