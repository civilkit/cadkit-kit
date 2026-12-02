import { describe, expect, it } from 'vitest';
import { NUDGE_NOTE_END, WHOLE_CUT_NOTE, type ScRow } from '@kit/solidcraft';
import { filesEn } from './strings';
import { importNoteLines } from './importNotes';

const t = (key: string, p: Record<string, string | number> = {}) => (filesEn as Record<string, string>)[key].replace(/\{(\w+)\}/g, (_, k) => String(p[k]));
const row = (name: string, notes: string[]): ScRow => ({ id: name, name, type: 'extrude', status: 'converted', notes });

describe('importNoteLines', () => {
  it('says what each note is: whole-body cuts are not called sketch constraints', () => {
    const lines = importNoteLines(t, 'v6.sc', [row('Pocket A', [WHOLE_CUT_NOTE]), row('Pocket B', [WHOLE_CUT_NOTE])]);
    expect(lines).toEqual(['v6.sc: 2 cut(s) select all profiles of their sketch and could remove the whole body: Pocket A (and 1 more). Check them in the tree.']);
    expect(lines.join(' ')).not.toMatch(/constraint/);
  });
  it('counts only real dropped constraints as constraints, and shows other notes in their own words', () => {
    const lines = importNoteLines(t, 'p', [row('S1', ['tangent constraint dropped (the geometry is kept as stored)', 'angle constraint dropped (no usable value)']), row('H1', ['the cosmetic thread "M6" is not kept (an annotation, no geometry)'])]);
    expect(lines).toEqual([
      'p: 2 sketch constraint(s) were not carried over; the geometry is kept as stored.',
      'p: 1 import note(s). H1: the cosmetic thread "M6" is not kept (an annotation, no geometry).',
    ]);
  });
  it('says how many bodies assembly transfers moved, and that the rule is worked out, not known', () => {
    const lines = importNoteLines(t, 'p', [{ id: 9, name: 'BodyTransfer100', type: 'body_transfer', status: 'converted', moved: 2 }, { id: 10, name: 'BodyTransfer101', type: 'body_transfer', status: 'converted', moved: 1 }]);
    expect(lines).toEqual(['p: 3 bodies were moved to where their assembly components are placed now. How SolidCraft places them is worked out from the file, not known for sure, so check their placement.']);
  });
  it('lists every cylinder the importer moved off a face, each by name and move, apart from the other notes', () => {
    const moved = (axis: string) => `moved 0.01 mm, its axis from ${axis} (their axes): its side only touched a flat face of "Caliper R" along a line and the kernel could not join or cut there; ${NUDGE_NOTE_END}`;
    const lines = importNoteLines(t, 'v6', [row('Brake hose R', [moved('x = 625 to 624.99')]), row('Pin', ['the cosmetic thread "M6" is not kept (an annotation, no geometry)', moved('z = 230 to 229.99')])]);
    expect(lines).toEqual([
      'v6: 2 cylinder(s) moved 0.01 mm off a face they only touched, where the kernel could not join or cut along that contact (a stopgap): Brake hose R (0.01 mm, its axis from x = 625 to 624.99); Pin (0.01 mm, its axis from z = 230 to 229.99).',
      'v6: 1 import note(s). Pin: the cosmetic thread "M6" is not kept (an annotation, no geometry).',
    ]);
  });
  it('gives nothing when no row has a note', () => {
    expect(importNoteLines(t, 'p', [row('E1', [])])).toEqual([]);
  });
});
