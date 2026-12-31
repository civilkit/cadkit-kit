/** Are the chips over a selected face or plane ("Sketch on this face", "At an offset...") shown: only while nothing else is using the
 *  selection. With a command open the tap is that command's pick, and on a phone the chips covered its banner. */
export function faceChipsShown(o: { sketching: boolean; editing: boolean; picking: boolean; planePick: boolean; measuring: boolean; rendering: boolean }): boolean {
  return !(o.sketching || o.editing || o.picking || o.planePick || o.measuring || o.rendering);
}
/** The selection filter bar: not over a sketch, nor over Photo preview, whose bar it would cover (a click there selects nothing). */
export const selectionBarShown = (on: boolean, sketching: boolean, rendering: boolean): boolean => on && !sketching && !rendering;
