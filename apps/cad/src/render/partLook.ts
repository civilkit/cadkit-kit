// The part clicked in Photo preview: which body it is, which other bodies are the same shape, and the look to copy to them.
import type { BodyLookSpec, BodyRow } from '../bodies';
import { rowOfName } from '../bodies';

export type LookPatch = Partial<Record<keyof BodyLookSpec, BodyLookSpec[keyof BodyLookSpec] | undefined>>;

export const pickedPart = (rows: readonly BodyRow[], face: string | null): string | null => (face ? rowOfName(rows, face)?.key ?? null : null);

/** Surface area of each face, from the display mesh (mm2). */
export function faceAreas(mesh: { positions: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: string[] } | null | undefined): Map<string, number> {
  const out = new Map<string, number>();
  if (!mesh) return out;
  const p = mesh.positions;
  for (let t = 0; t < mesh.triFace.length; t++) {
    const i = t * 9, ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
    const id = mesh.faceIds[mesh.triFace[t]];
    out.set(id, (out.get(id) ?? 0) + Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2);
  }
  return out;
}

/** Copies of one part are tessellated apart, so sizes agree only to the display mesh's accuracy. */
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 0.005 * Math.max(Math.abs(a), Math.abs(b));

/** The bodies the same shape as `key` (itself included), wherever they stand: the same volume and the same face areas. A mirrored copy counts. */
export function identicalRows(rows: readonly BodyRow[], key: string, areas: ReadonlyMap<string, number>): BodyRow[] {
  const sizes = (r: BodyRow): number[] => r.faces.map((f) => areas.get(f) ?? 0).sort((a, b) => a - b);
  const me = rows.find((r) => r.key === key);
  if (!me) return [];
  const mine = sizes(me);
  return rows.filter((r) => {
    if (r === me) return true;
    if (r.faces.length !== me.faces.length || !!r.surface !== !!me.surface) return false;
    if ((r.volume === null) !== (me.volume === null) || (r.volume !== null && !near(r.volume, me.volume!))) return false;
    return sizes(r).every((a, i) => near(a, mine[i]!));
  });
}

/** A patch that makes another body look exactly like `look`. */
export const copiedLook = (look: BodyLookSpec): LookPatch => ({ color: undefined, opacity: undefined, finish: undefined, metallic: undefined, roughness: undefined, clearcoat: undefined, texture: undefined, ...look });
