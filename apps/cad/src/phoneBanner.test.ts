import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('the phone command banner', () => {
  // the overlay layout leaves the selection bar a few pixels beside the banner: a sliver over its Cancel button
  it('and the face buttons take the selection bar away while they show', () => {
    const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');
    expect(css).toContain('#app[data-layout="phone"]:has(.cmd-hint, .face-sketch-chips) .selmodes { display: none; }');
  });
});
