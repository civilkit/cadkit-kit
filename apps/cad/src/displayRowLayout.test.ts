// A full Display panel scrolls; its rows must not be squeezed first, or a colour row that takes two lines runs over the row below.
// jsdom has no layout, so the rule that holds it is asserted on the stylesheet.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');

describe('rows of the Display panel', () => {
  it('keep their height when the panel is full', () => {
    expect(css).toMatch(/\n\.dm-row \{[^}]*flex-shrink: 0;/);
  });
});
