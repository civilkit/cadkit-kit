import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Overlap guard for the places where a text sits next to buttons in one flex row (panel headers, rows, toasts, the phone sheet).
// jsdom has no layout, so this reads the stylesheet: the text child must be able to shrink (min-width: 0) and give way with an
// ellipsis (or wrap), and the buttons must not shrink. A real-browser measurement of the same rows is the final check.
const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/(^|\n)([^{}\n@][^{}]*)\{([^}]*)\}/g)].map((m) => ({ sels: m[2].split(',').map((x) => x.trim()), body: m[3] }));
/** All declarations that apply to selector `sel` in file order, later wins. */
const decl = (sel: string): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const r of rules) if (r.sels.includes(sel)) for (const d of r.body.split(';')) { const i = d.indexOf(':'); if (i > 0) o[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
  return o;
};
const shrinks = (sel: string) => { const d = decl(sel); return d['min-width'] === '0' || d['min-width'] === '0px' || /^[^ ]+ [^ ]+ 0(px|%)?$/.test(d['flex'] ?? ''); };
const ellipsis = (sel: string) => { const d = decl(sel); return d['text-overflow'] === 'ellipsis' && d['overflow'] === 'hidden' && d['white-space'] === 'nowrap'; };

const TRUNCATING = ['.row-name', '.tree-part', '.sheet-title', '.fedit-title', '.ptree-name', '.fh-head b', '.dm-title'];
describe('text beside buttons truncates instead of running under them', () => {
  for (const sel of TRUNCATING) it(sel, () => { expect(shrinks(sel) && ellipsis(sel), `${sel}: min-width 0 + ellipsis`).toBe(true); });
  it('toast text wraps inside its box and the close button keeps its size', () => {
    expect(shrinks('.toast-body')).toBe(true);
    expect(decl('.toast-text')['overflow-wrap']).toBe('anywhere');
    expect(decl('.toast-close')['flex']).toBe('none');
  });
  it('header buttons do not shrink', () => {
    for (const sel of ['.fh-x', '.dm-close', '.row-actions']) expect(decl(sel)['flex'], sel).toBe('none');
  });
});
