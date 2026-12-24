// Viewer state of the assembly panel that lives outside the document: which components are hidden. (The exploded view is saved in the
// document, see Controller.setDocExtra.) A signal each, so the panel and the viewer follow without prop plumbing.
import { signal } from '@preact/signals-core';
import { NO_EXPLODE, readExplode, type ExplodeState } from './model';

import { signal as sig } from '@preact/signals-core';
/** The mate editor of the assembly panel is open (it takes the picks itself: the suggestion menu stays away). */
export const mateEditorOpen = sig(false);

export function createAssemblyState() {
  const hidden = signal<string[]>([]);
  const explode = signal<ExplodeState>(NO_EXPLODE);
  return {
    hidden, explode,
    toggleHidden(id: string) { hidden.value = hidden.value.includes(id) ? hidden.value.filter((x) => x !== id) : [...hidden.value, id]; },
    setExplode(patch: Partial<ExplodeState>) { explode.value = { ...explode.value, ...patch }; },
    /** A document was opened: the components it marks hidden (an imported assembly's) are hidden, the exploded view it was saved with. */
    reset(doc: unknown) {
      const d = doc as { features?: Array<{ type?: string; id: string; hidden?: unknown }>; explode?: unknown } | null;
      hidden.value = (d?.features ?? []).filter((f) => f.type === 'insertPart' && f.hidden === true).map((f) => f.id);
      explode.value = readExplode(d?.explode);
    },
  };
}
export type AssemblyState = ReturnType<typeof createAssemblyState>;
