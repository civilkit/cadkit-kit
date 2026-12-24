// The plane picker of the feature editors: a listbox that reports the plane under the pointer or the keyboard, so the view can light it.
import { createContext, type JSX } from 'preact';
import { useContext } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import { ListSelect } from '@kit/ui';
import { hoverRefOf, planeListOptions, type PlaneRefLike } from './planePicker';

export { hoverRefOf, planeListOptions, type PlaneRefLike };

/** Reports which plane a plane list is pointing at (the pointer over an option, or the keyboard on it); null when it stops. The app lights it in the viewport. */
export const PlaneHoverContext = createContext<((ref: PlaneRefLike | null) => void) | null>(null);

/** A plane picker: the same value / onChange as `Select`, drawn as a listbox so the option under the pointer or the keyboard can be shown in the viewport (even with the planes layer off). */
export function PlaneSelect(p: { name: string; label: string; value: string; options: Array<[string, string] | [string, string, string]>; doc: PartDoc | null; disabled?: boolean; onChange(v: string): void }): JSX.Element {
  const hover = useContext(PlaneHoverContext);
  return (
    <div class="fedit-fld" data-path={p.name}>
      <span class="fedit-fld-label">{p.label}</span>
      <ListSelect name={p.name} label={p.label} value={p.value} disabled={p.disabled} options={planeListOptions(p.doc, p.options)} onChange={p.onChange} onHover={hover ? (v) => hover(hoverRefOf(v)) : undefined} />
    </div>
  );
}
