import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');

// seen at 390 wide: the instruction ran off the screen mid-sentence and pushed the help button to x 446
describe('the status strip on a phone while it shows an instruction', () => {
  it('wraps the instruction in the room beside the help button, the other cells out of the way', () => {
    expect(css).toMatch(/#app\[data-layout="phone"\] \.status:has\(> \.sketch-hint\) > :not\(\.sketch-hint, \.st-help\) \{ display: none; \}/);
    expect(css).toMatch(/#app\[data-layout="phone"\] \.status > \.sketch-hint \{ flex: 1 1 auto; white-space: normal; line-height: 1\.25; \}/);
    expect(css).toMatch(/#app\[data-layout="phone"\] \.status > \.st-help \{ flex: none; \}/);
  });
});

// seen at 390 wide: the strip was 465 wide (Chamfer cut, Isolate off screen) and the face buttons stacked into a 76 px column
describe('the floating buttons on a phone', () => {
  it('fits the tool strip: no second copy of Sketch on face, and it scrolls if it is still too wide', () => {
    expect(css).toMatch(/#app\[data-layout="phone"\]:has\(\.face-sketch-chips\) \.sel-strip-btn\[data-cmd="sketch-on-face"\] \{ display: none; \}/);
    expect(css).toMatch(/#app\[data-layout="phone"\] \.sel-strip \{ max-width: calc\(100% - 16px\); overflow-x: auto; \}/);
  });
  it('gives the top row the full width, not the gap left between the corner panels', () => {
    expect(css).toMatch(/#app\[data-layout="phone"\] \.ovr-top \{ left: 8px; \}/);
  });
});

describe('the Start here card on a phone', () => {
  it('sits above undo and right of Measure and Section, with room for its three planes', () => {
    expect(css).toMatch(/#app\[data-layout="phone"\] \.ovr-bottom:has\(\.start-card\) \{ left: 84px; bottom: 140px; \}/);
    // short portrait screens (360x640 to 390x664) cut the card there: upright it takes the full width above Measure and Section
    expect(css).toMatch(/left: 84px; bottom: 140px; \}\n@media \(orientation: portrait\) \{ #app\[data-layout="phone"\] \.ovr-bottom:has\(\.start-card\) \{ left: 8px; bottom: 212px; \} \}/);
  });
});
