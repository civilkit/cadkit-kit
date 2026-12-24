import { describe, expect, it } from 'vitest';
import { faceChipsShown } from './faceChips';

const idle = { sketching: false, editing: false, picking: false, planePick: false, measuring: false };

describe('the Sketch on this face / plane chips', () => {
  it('show for a selected face when nothing else is going on', () => expect(faceChipsShown(idle)).toBe(true));
  // on a phone they covered the "tap the model to choose" banner of an open Fillet
  it.each(['sketching', 'editing', 'picking', 'planePick', 'measuring'] as const)('stay away while %s', (k) => {
    expect(faceChipsShown({ ...idle, [k]: true })).toBe(false);
  });
});
