/** Are the chips over a selected face or plane ("Sketch on this face", "At an offset...") shown: only while nothing else is using the
 *  selection. With a command open the tap is that command's pick, and on a phone the chips covered its banner. */
export function faceChipsShown(o: { sketching: boolean; editing: boolean; picking: boolean; planePick: boolean; measuring: boolean }): boolean {
  return !(o.sketching || o.editing || o.picking || o.planePick || o.measuring);
}
