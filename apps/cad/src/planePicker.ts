// The plane choice lists of the feature editors, as listbox options: a plane's F-id or name first, the expression / base behind it in smaller text,
// and the value -> reference mapping the viewport highlight uses while an option is under the pointer or the keyboard.
import type { ListOption } from '@kit/ui';
import { hasAutoName } from './featureLabels';

export type PlaneRefLike = { kind: 'std' | 'feature'; id: string };
/** What the viewport can light for a choice value (`std:front`, `feature:F3`); null for everything else (a face, a connector, a body, none). */
export function hoverRefOf(value: string | null): PlaneRefLike | null {
  if (!value) return null;
  const i = value.indexOf(':');
  if (i < 0) return null;
  const kind = value.slice(0, i), id = value.slice(i + 1);
  return (kind === 'std' || kind === 'feature') && id ? { kind, id } : null;
}

/** [value, label, reason?] choices to listbox options. A Plane feature whose name is the generated expression ("Plane -(X)*(Y) from Right") shows its F-id as the main text and the
 *  expression as the secondary; one the user named shows the name, with the F-id behind it. Nothing stored changes: the label is only what is drawn. */
export function planeListOptions(doc: { features?: unknown[] } | null | undefined, choices: ReadonlyArray<readonly [string, string] | readonly [string, string, string]>): ListOption[] {
  const feats = (doc?.features ?? []) as Array<{ id: string; type?: string; name?: unknown; autoName?: unknown }>;
  return choices.map((c) => {
    const [value, label, why] = c as readonly [string, string, string | undefined];
    const o: ListOption = { value, label };
    if (why) o.why = why;
    if (value.startsWith('feature:')) {
      const id = value.slice('feature:'.length);
      const f = feats.find((x) => x.id === id);
      if (f && f.type === 'plane') {
        if (hasAutoName(f)) { o.label = id; o.secondary = label; } else o.secondary = id;
      }
    }
    return o;
  });
}
