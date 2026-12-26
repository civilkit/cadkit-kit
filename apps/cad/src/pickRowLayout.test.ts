// An edge or face list with a long name must not push the pick button out of the editor card. jsdom has no layout, so the two
// rules that hold it are asserted on the stylesheet.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');
const rules = (selector: string): string[] => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, sel]) => sel!.replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim()).includes(selector)).map(([, , body]) => body!);

describe('pick row in a narrow editor card', () => {
  it('lets the list row shrink below its longest name, in the card too', () => {
    for (const sel of ['.fedit-fld.ref', '.editor-card .fedit-fld.ref']) expect(rules(sel).join(';')).toContain('grid-template-columns: minmax(0, 1fr)');
  });
  it('puts the pick button under an edge or face list, not beside it', () => {
    expect(rules('.fedit-ref:has(> .fedit-chips)').join(';')).toContain('flex-direction: column');
  });
});
