// Names a person would use for features and numbers (English; the app can word a plan itself from `numbers` and `kind`).
import type { Doc, Feat } from './types';

const NOUN: Record<string, string> = {
  extrude: 'block', revolve: 'turned part', loft: 'loft', sweep: 'sweep', hole: 'hole', sketch: 'sketch', plane: 'plane', shell: 'shell', chamfer: 'chamfer', fillet: 'fillet',
  lpattern: 'pattern', cpattern: 'pattern', mirror: 'mirror', moveBody: 'body', insertPart: 'part', baseFlange: 'plate', edgeFlange: 'flange', hem: 'hem',
};
export function nounOf(f: Feat | undefined): string {
  if (!f) return 'feature';
  if (f.type === 'extrude' || f.type === 'revolve') return f.op === 'cut' ? 'pocket' : f.op === 'add' || !f.op ? NOUN[f.type] : 'body';
  return NOUN[f.type] ?? f.type;
}
/** `Boss (F4)` when it is named, `block F4` when it is not. */
export const titleOf = (doc: Doc, id: string): string => { const f = doc.features.find((x) => x.id === id); return f?.name ? `"${f.name}"` : `${nounOf(f)} ${id}`; };

const FIELD: Record<string, string> = {
  depth: 'Depth', depth2: 'Second depth', distance: 'Distance', distance2: 'Second distance', radius: 'Radius', thickness: 'Thickness', thickness2: 'Second thickness', diameter: 'Diameter',
  offset: 'Offset', spacing: 'Spacing', spacing2: 'Second spacing', extent: 'Length', height: 'Height', length: 'Length', width: 'Width', cboreDepth: 'Counterbore depth', angle: 'Angle',
  x: 'X', y: 'Y', z: 'Z', pitch: 'Pitch', revolutions: 'Turns', bendRadius: 'Bend radius',
};
export const wordOf = (path: string): string => { const k = path.split('.').filter((x) => !/^\d+$/.test(x)).at(-1) ?? path; return FIELD[k] ?? k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()); };

export const mm = (v: number): string => String(+v.toFixed(Math.abs(v) < 1 ? 3 : 2) + 0);
export const STD: Record<string, string> = { front: 'Front', top: 'Top', right: 'Right', xy: 'Front', xz: 'Top', yz: 'Right' };
