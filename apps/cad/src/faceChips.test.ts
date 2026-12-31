import { describe, expect, it } from 'vitest';
import { faceChipsShown, selectionBarShown } from './faceChips';

const idle = { sketching: false, editing: false, picking: false, planePick: false, measuring: false, rendering: false };

describe('the Sketch on this face / plane chips', () => {
  it('show for a selected face when nothing else is going on', () => expect(faceChipsShown(idle)).toBe(true));
  // rendering: a click there sets the focus or picks the part to colour, so the buttons would cover the picture
  // on a phone they covered the "tap the model to choose" banner of an open Fillet
  it.each(['sketching', 'editing', 'picking', 'planePick', 'measuring', 'rendering'] as const)('stay away while %s', (k) => {
    expect(faceChipsShown({ ...idle, [k]: true })).toBe(false);
  });
});

describe('the selection filter bar', () => {
  it('is up when switched on, and not over a sketch or the photo preview (which it would cover, and where nothing is selected)', () => {
    expect(selectionBarShown(true, false, false)).toBe(true);
    expect(selectionBarShown(false, false, false)).toBe(false);
    expect(selectionBarShown(true, true, false)).toBe(false);
    expect(selectionBarShown(true, false, true)).toBe(false);
  });
});
