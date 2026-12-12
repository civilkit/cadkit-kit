// The phone's tool bar: six categories along the bottom, each opening a grid of every tool in it (one tap to the tool, nothing hidden behind a sideways scroll).
// Pure data over the tool palette's sections (RAIL_SECTIONS), so a command added to a palette section appears here as well.
import type { RibbonEntry } from '@kit/ui';
import { RAIL_SECTIONS } from './toolbarModel';

export interface PhoneCategory { id: string; icon: string; /** Palette sections (RAIL_SECTIONS ids) whose commands it holds, in order. */ sections: string[] }

export const PHONE_CATEGORIES: PhoneCategory[] = [
  { id: 'sketch', icon: 'sketch-here', sections: ['sketch'] },
  { id: 'create', icon: 'add-extrude', sections: ['create'] },
  { id: 'modify', icon: 'add-fillet', sections: ['modify'] },
  { id: 'pattern', icon: 'add-lpattern', sections: ['pattern'] },
  { id: 'inspect', icon: 'measure', sections: ['inspect', 'select'] },
  { id: 'more', icon: 'more', sections: ['history', 'frame', 'sheet', 'surfaces', 'assembly'] },
];

/** The command ids of palette entries: a slot's members, a bare id as itself. */
export const entryIds = (entries: RibbonEntry[]): string[] => entries.flatMap((e) => (typeof e === 'string' ? [e] : e.ids));

export interface PhoneGrid { section: string; ids: string[] }
/** The grids of a category: one per palette section, with only the commands that exist (`available`), each command once in the whole category. */
export function categoryGrids(cat: PhoneCategory, available: ReadonlySet<string>, sections = RAIL_SECTIONS): PhoneGrid[] {
  const seen = new Set<string>();
  const out: PhoneGrid[] = [];
  for (const sid of cat.sections) {
    const sec = sections.find((s) => s.id === sid);
    if (!sec) continue;
    const ids = entryIds(sec.entries).filter((id) => available.has(id) && !seen.has(id) && !!seen.add(id));
    if (ids.length) out.push({ section: sid, ids });
  }
  return out;
}

/** The categories that have at least one command in this build. */
export const visibleCategories = (available: ReadonlySet<string>, sections = RAIL_SECTIONS): PhoneCategory[] => PHONE_CATEGORIES.filter((c) => categoryGrids(c, available, sections).length > 0);
