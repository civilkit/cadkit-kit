import { describe, it, expect } from 'vitest';
import { Viewport } from './viewport';

describe('taking a pose down', () => {
  it('forgets it, so that showing the same rest body again draws the parts as assembled', () => {
    const v = Object.create(Viewport.prototype) as Record<string, any>;
    v.poseDraw = { rest: {}, pose: new Map(), keyOf: () => null };
    v.endPosed();
    expect(v.posedDraw).toBe(false);
  });
});
