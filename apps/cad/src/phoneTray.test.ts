import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');

// seen at 390x844: the Tools tray opened over Done / Cancel drawing / Undo / Delete
describe('the sketch actions on a phone, with the Tools tray open', () => {
  it('sit right above the bottom bar, over the tray backdrop, and the tray opens above them', () => {
    expect(css).toMatch(/#app\[data-layout="phone"\]\[data-sketching\] \{ grid-template-areas: "top" "vp" "sheet" "status" "skact" "nav"; \}/);
    expect(css).toMatch(/#app\[data-layout="phone"\] \.sketch-actions \{ height: 48px; box-sizing: border-box; position: relative; \}/);
    // raised only while the tray is open: otherwise the row covered the bottom of the Sketch Report sheet
    expect(css).toMatch(/#app\[data-layout="phone"\]\[data-tray\] \.sketch-actions \{ z-index: calc\(var\(--z-nav\) \+ 1\); \}/);
    // and Done, now reachable with the tray open, closes it: it would stay up over the part
    expect(readFileSync(join(process.cwd(), 'apps/cad/src/WorkspaceDialogs.tsx'), 'utf8')).toMatch(/data-act="done" onClick=\{\(\) => \{ setTray\(false\); void confirmSketch\(\); \}\}/);
    expect(css).toMatch(/#app\[data-layout="phone"\]\[data-sketching\] \.tool-tray \{ bottom: calc\(100% \+ 48px\); \}/);
  });
});
