import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The drawing workspace is placed in the app grid by CSS. On the phone the grid has one column and its own rows, so the desktop placement
// (rows 3-5 of three columns) put the sheet in the wrong rows and gave it no height (390x0 at 390 px wide).
describe('the drawing workspace on a phone', () => {
  const css = readFileSync('apps/cad/src/app.css', 'utf8');
  it('covers every row under the top bar instead of the desktop rows', () => {
    expect(css).toMatch(/#app\[data-layout="phone"\] #dwg \{ grid-area: 2 \/ 1 \/ -1 \/ -1; \}/);
  });
});
