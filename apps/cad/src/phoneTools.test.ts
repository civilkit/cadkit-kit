import { describe, expect, it } from 'vitest';
import { RAIL_SECTIONS } from './toolbarModel';
import { PHONE_CATEGORIES, categoryGrids, entryIds, visibleCategories } from './phoneTools';

const ALL = new Set(RAIL_SECTIONS.flatMap((s) => entryIds(s.entries)));

describe('phone tool categories', () => {
  it('are six, with the Sketch, Create and Modify palettes whole', () => {
    expect(PHONE_CATEGORIES.map((c) => c.id)).toEqual(['sketch', 'create', 'modify', 'pattern', 'inspect', 'more']);
    const create = categoryGrids(PHONE_CATEGORIES[1], ALL)[0].ids;
    expect(create).toContain('add-extrude');
    expect(create).toContain('add-hole');
    expect(categoryGrids(PHONE_CATEGORIES[2], ALL)[0].ids).toContain('add-fillet');
  });
  it('every palette section lands in exactly one category: no command is unreachable on a phone', () => {
    const used = PHONE_CATEGORIES.flatMap((c) => c.sections);
    for (const s of RAIL_SECTIONS) expect(used.filter((x) => x === s.id), s.id).toHaveLength(1);
  });
  it('a command appears once in a category, and only if it exists in this build', () => {
    const more = categoryGrids(PHONE_CATEGORIES[5], ALL).flatMap((g) => g.ids);
    expect(new Set(more).size).toBe(more.length);
    const few = new Set(['add-extrude']);
    expect(categoryGrids(PHONE_CATEGORIES[1], few)).toEqual([{ section: 'create', ids: ['add-extrude'] }]);
    expect(categoryGrids(PHONE_CATEGORIES[2], few)).toEqual([]);
    expect(visibleCategories(few).map((c) => c.id)).toEqual(['create']);
  });
  it('a slot contributes all its members', () => {
    expect(entryIds([{ slot: 'x', ids: ['a', 'b'] }, 'c'])).toEqual(['a', 'b', 'c']);
  });
});
