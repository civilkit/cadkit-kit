import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { t } from '../i18n';
import { registerCatalog } from '@kit/i18n';
import { filesEn } from './strings';
import { groupSkips, parseSkip, pyImportNotice, SKIP_WARN_SHARE } from './pycadNotice';
import { PyImportNotesDialog } from './PyImportNotesDialog';

registerCatalog('en', filesEn);
afterEach(cleanup);

// what the importer writes for treehouse.py / bridge.py style programs
const DISPLACE = 'line 23: displace() was not made (the kernel cannot displace a surface by noise): the shape is built without it (3 times)';
const BEND = 'line 107: bend() was not made (the kernel has no bend): the shape is built straight (4 times, up to 12 degrees)';
const BEND2 = 'line 140: bend() was not made (the kernel has no bend): the shape is built straight (2 degrees)';
const SCALE = 'line 8: scale() by (1, 1, 0.4) was not made (only a scale that is the same in every direction is): the shape is built at its own size';

describe('parseSkip', () => {
  it('reads the line, the verb and how many times', () => {
    expect(parseSkip(DISPLACE)).toMatchObject({ line: 23, verb: 'displace', times: 3 });
    expect(parseSkip(BEND2)).toMatchObject({ line: 140, verb: 'bend', times: 1 });
    expect(parseSkip('Deck: torus() skipped: the kernel could not combine it')).toMatchObject({ label: 'Deck', verb: 'torus' });
    expect(parseSkip('Rail: nothing could be built for this part')).toEqual({ label: 'Rail', message: 'nothing could be built for this part', times: 1 });
  });
});

describe('pyImportNotice: one calm notice per import', () => {
  it('a clean single part: info, a short headline', () => {
    const n = pyImportNotice({ name: 'cup.py', parts: 1, bodies: 4, built: 6, skipped: [] }, t);
    expect(n).toEqual({ level: 'info', problem: 'none', text: 'cup.py: 4 bodies built.' });
  });
  it('an assembly with a few verbs not drawn stays info, with a calm clause and no skipped text', () => {
    const n = pyImportNotice({ name: 'bridge.py', parts: 11, bodies: 272, built: 283, skipped: [BEND] }, t);
    expect(n.level).toBe('info');
    expect(n.text).toBe('bridge.py: 11 parts, 272 bodies built. A few details are not drawn (see Details).');
    expect(n.text).not.toMatch(/\.\.\.|…|bend|line 107/);
  });
  it('3 of 71 steps (4 %) is still info', () => {
    expect(pyImportNotice({ name: 'treehouse.py', parts: 1, bodies: 60, built: 68, skipped: [DISPLACE, BEND, SCALE] }, t).level).toBe('info');
  });
  it(`more than ${SKIP_WARN_SHARE * 100} % of the steps left out is a warning`, () => {
    const n = pyImportNotice({ name: 'a.py', parts: 1, bodies: 10, built: 18, skipped: [DISPLACE, BEND] }, t);
    expect(n).toMatchObject({ level: 'warn', problem: 'gaps' });
    expect(n.text).toBe('a.py: 10 bodies built. 2 of 20 steps are not drawn (see Details).');
  });
  it('a part that could not be built is a warning, even with few skips', () => {
    const n = pyImportNotice({ name: 'arm.py', parts: 3, bodies: 40, built: 200, skipped: ['Rail: nothing could be built for this part'] }, t);
    expect(n).toMatchObject({ level: 'warn', problem: 'parts' });
    expect(n.text).toBe('arm.py: 3 parts, 40 bodies built. 1 part could not be built (see Details).');
  });
  it('a verb dropped from one part of an assembly is not a failed part', () => {
    expect(pyImportNotice({ name: 'x.py', parts: 3, bodies: 40, built: 200, skipped: ['Deck: torus() skipped: the kernel could not combine it'] }, t).level).toBe('info');
  });
  it('headlines stay under 100 characters for a usual file name', () => {
    for (const skipped of [[], [BEND], ['Rail: nothing could be built for this part'], [BEND, DISPLACE, SCALE, BEND2]]) {
      const n = pyImportNotice({ name: 'a_long_program_name.py', parts: 12, bodies: 1234, built: 20, skipped }, t);
      expect(n.text.length).toBeLessThan(100);
    }
  });
});

describe('groupSkips', () => {
  it('groups by verb in plain words, counts every time, lists the lines', () => {
    const g = groupSkips([DISPLACE, BEND, BEND2, SCALE], t);
    expect(g.map((x) => [x.verb, x.count, x.lines])).toEqual([['bend', 5, [107, 140]], ['displace', 3, [23]], ['scale', 1, [8]]]);
    expect(g[0].text).toBe('bend() is not supported by the kernel: shown straight');
    expect(g[1].text).toBe('displace() (surface noise) is not supported by the kernel: shown smooth');
  });
  it('a failed part stays on its own; an unknown skip keeps the importer words', () => {
    const g = groupSkips(['Rail: nothing could be built for this part', 'line 3: a dimension was not a number'], t);
    expect(g.map((x) => x.text)).toEqual(['Part Rail could not be built: nothing could be built for this part', 'a dimension was not a number']);
  });
});

describe('PyImportNotesDialog', () => {
  it('lists what is not drawn with lines, the notes and the preview', () => {
    const lines = Array.from({ length: 8 }, (_, i) => `line ${10 + i}: displace() was not made (the kernel cannot displace a surface by noise): the shape is built without it`);
    render(<PyImportNotesDialog notes={{ name: 'treehouse.py', parts: 1, bodies: 60, built: 68, skipped: [...lines, BEND], notes: ['joint pins added'], preview: { bodies: 60, triangles: 9000, seconds: '4.2' } }} onClose={() => {}} />);
    const d = screen.getByRole('dialog');
    expect(d.textContent).toContain('Python import notes: treehouse.py');
    expect(d.textContent).toContain('68 steps built: 60 bodies.');
    const rows = d.querySelectorAll('.import-part');
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute('data-verb')).toBe('displace');
    expect(rows[0].textContent).toContain('shown smooth (8 times)');
    expect(rows[0].textContent).toContain('lines 10, 11, 12, 13, 14 and 3 more');
    expect(rows[1].textContent).toContain('line 107');
    expect(d.textContent).toContain('joint pins added');
    expect(d.textContent).toContain('the exact solids replaced it after 4.2 s');
  });
  it('says everything was built when nothing was skipped', () => {
    render(<PyImportNotesDialog notes={{ name: 'cup.py', parts: 1, bodies: 4, built: 6, skipped: [], notes: [] }} onClose={() => {}} />);
    expect(screen.getByRole('dialog').textContent).toContain('Everything in the program was built.');
  });
});
