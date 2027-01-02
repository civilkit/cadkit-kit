// The first solid of a part is framed: made from a sketch it was left seen head-on, and closing the panel made the canvas taller, so it filled past the screen.
import type { Viewport } from '@kit/viewport';

const NO_BODY = /^(sketch|sketch3d|plane|axis|point)$/;
type View = Pick<Viewport, 'standardViewNow' | 'homeView' | 'fit'>;

/** `opened`: the standard view when the feature's panel opened. `busy`: a sketch or panel is open by now. */
export interface FirstSolidWhen { opened: ReturnType<Viewport['standardViewNow']>; busy: () => boolean }

/** `id` has just been made and accepted. `later` runs once the panel has gone and the canvas has its size again. */
export function frameFirstSolid(features: ReadonlyArray<{ id: string; type: string }>, id: string, view: () => View | null | undefined,
  when: FirstSolidWhen, later: (fn: () => void) => void = (fn) => { setTimeout(fn, 200); }): void {
  const bodies = features.filter((f) => !NO_BODY.test(f.type));
  if (bodies.length !== 1 || bodies[0].id !== id) return;
  later(() => {
    const v = view();
    if (!v || when.busy()) return;
    const now = v.standardViewNow();
    // home only from the head-on view the sketch left: a view picked since the panel opened is the user's
    if (now && now !== 'iso' && now === when.opened) v.homeView(); else v.fit();
  });
}
