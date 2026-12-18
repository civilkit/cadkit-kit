import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// On a phone #app is as tall as what the on-screen keyboard leaves (--vvh) and, being transformed, is the box a fixed dialog fills.
// The dialogs' own keyboard padding then took the keyboard off a second time: the Library with its filter focused was about half
// the visible height, with the sketch bar showing under it.
describe('dialogs on a phone with the keyboard up', () => {
  const css = readFileSync('apps/cad/src/app.css', 'utf8');
  it('do not take the keyboard height off twice', () => {
    expect(css).toMatch(/#app\[data-layout="phone"\] \{[^}]*height: var\(--vvh, 100dvh\); transform: translateY/);
    expect(css).toContain('#app[data-layout="phone"] .pal-back, #app[data-layout="phone"] .dlg-back { padding-bottom: 0; }');
  });
  it('the Library does not open the keyboard by itself on a touch screen', () => {
    const src = readFileSync('apps/cad/src/LibraryDialog.tsx', 'utf8');
    expect(src).toContain('autofocus={!viewportInfo.value.coarse}');
  });
});
