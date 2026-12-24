import { describe, expect, it } from 'vitest';
import { sketchTools } from '@kit/sketch';
import { toolStartHint } from './sketchToolHint';

describe('the hint a sketch tool starts with', () => {
  it('every tool has a summary of its own (never a raw key), and Select clears the line', () => {
    for (const x of sketchTools()) {
      const h = toolStartHint(x.id);
      expect(h, x.id).toBeTruthy();
      expect(h, x.id).not.toContain('help.sketch.');
    }
    expect(toolStartHint('polygon')).not.toBe(toolStartHint('line'));
    expect(toolStartHint(null)).toBeNull();
  });
});
