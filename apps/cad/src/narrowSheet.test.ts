import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');
const block = (() => { const i = css.indexOf('@media (max-width: 599.98px) {\n  #app #vp'); return i < 0 ? '' : css.slice(i, css.indexOf('\n}\n', i)); })();

describe('narrow screens (under 600 px)', () => {
  it('the Display panel is a full-width bottom sheet that honours the safe-area insets', () => {
    expect(block).toMatch(/\.display-pop \{[^}]*position: fixed;[^}]*left: 0; right: 0; bottom: calc\(var\(--nav-h, 58px\) \+ env\(safe-area-inset-bottom, 0px\)\);/);   // on the bottom bar, which carries the inset
    expect(block).toContain('env(safe-area-inset-bottom');
    expect(block).toContain('env(safe-area-inset-left)');
    expect(block).toContain('env(safe-area-inset-right)');
  });
  it('the cube shrinks to 80 % of the desktop size and keeps off the side inset; the rail stays', () => {
    expect(block).toContain('--vn-c: calc(90px * var(--vn-scale))');   // 112 px at 100 %
    expect(block).toMatch(/\.view-rail \{ right: max\(8px, env\(safe-area-inset-right\)\); \}/);
    expect(block).not.toMatch(/\.view-rail \{[^}]*display: none/);
  });
  it('the sheet stands above the rail', () => { expect(block).toContain('.display-menu { z-index: var(--z-panel); }'); });
  it('the Layers grid goes to three columns', () => { expect(block).toContain('.dm-grid { grid-template-columns: 1fr 1fr 1fr; }'); });
  it('the desktop cube is 112 px, so 90 px is 80 %', () => { expect(css).toContain('--vn-c: calc(112px * var(--vn-scale))'); });
});

describe('the roll arrows', () => {
  it('the left arrow is the mirror of the right one: rotate first, then flip, so both heads point down', () => {
    expect(css).toMatch(/\.vn-cw svg \{ transform: rotate\(45deg\); \}/);
    expect(css).toMatch(/\.vn-ccw svg \{ transform: scaleX\(-1\) rotate\(45deg\); \}/);
    expect(css).not.toMatch(/scaleX\(-1\) rotate\(-45deg\)/);
  });
});

describe('the view cube sits close to the top edge', () => {
  it('its top offset is small (about 10 px, safe-area aware) on desktop and phone; only an open Section bar pushes it down', () => {
    expect(css).toMatch(/#vp \{[^}]*--vn-top: max\(10px, env\(safe-area-inset-top, 0px\)\);/);
    expect(css).toMatch(/#app\[data-layout="phone"\] #vp[^{]*\{[^}]*--vn-top: max\(10px, env\(safe-area-inset-top, 0px\)\);/);
    expect(css).toMatch(/#app\[data-layout="desktop"\] #vp:has\(\.section-bar\.open\) \{ --vn-top: 54px; \}/);
    expect(css).not.toMatch(/--vn-top: 54px; --vn-right/);
  });
});
