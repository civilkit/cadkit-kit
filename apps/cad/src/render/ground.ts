// The ground of a render (Rendering properties > Ground) and the user's own environment picture.
import type { MeshBody } from '@kit/io';
import { boxOf, type RenderBox } from './renderScene';

export const GROUNDS = ['shadow', 'none', 'white', 'dark', 'hdri'] as const;
export type Ground = (typeof GROUNDS)[number];

const FLOORS = { white: { color: '#b9b9b6', roughness: 0.85 }, dark: { color: '#17191c', roughness: 0.15 } } as const;
/** The part's largest side, mm: the floors are sized by it. */
const sizeOf = (b: RenderBox): number => Math.max(1, b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);

/** A solid floor just under the part (part coordinates, mm), wide enough to run out of the picture; null for the other presets. */
export function floorBody(box: RenderBox, up: 'y' | 'z', ground: Ground): MeshBody | null {
  if (ground !== 'white' && ground !== 'dark') return null;
  const size = sizeOf(box), half = 10 * size;
  const u = up === 'z' ? 2 : 1, a = up === 'z' ? 0 : 2, b = up === 'z' ? 1 : 0;   // the floor's two axes, ordered so it faces up
  const level = box.min[u]! - size / 1000;   // a hair below, so the part's underside does not flicker through it
  const corner = (i: number, j: number): number[] => {
    const p = [0, 0, 0];
    p[a] = (box.min[a]! + box.max[a]!) / 2 + i * half;
    p[b] = (box.min[b]! + box.max[b]!) / 2 + j * half;
    p[u] = level;
    return p;
  };
  const normal = [0, 0, 0];
  normal[u] = 1;
  const positions = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([i, j]) => corner(i!, j!));
  return { name: 'ground', positions, normals: Array.from({ length: 6 }, () => normal).flat(), metallic: 0, ...FLOORS[ground] };
}

/** The environment's lower half laid flat under the part, so it stands on the floor of the picture; metres, for the tracer. */
export function groundProjection(box: RenderBox, up: 'y' | 'z', ground: Ground): { level: number; height: number; radius: number } | null {
  if (ground !== 'hdri') return null;
  const size = sizeOf(box) / 1000;
  return { level: box.min[up === 'z' ? 2 : 1]! / 1000, height: 3 * size, radius: 20 * size };
}

/** What a preview or video frame needs for the chosen ground: the bodies (with a solid floor added), shadow catcher and projection. */
export function groundScene(bodies: MeshBody[], up: 'y' | 'z', ground: Ground): { bodies: MeshBody[]; floorShadow: boolean; groundProjection?: { level: number; height: number; radius: number } } {
  const box = boxOf(bodies.filter((b) => b.positions.length >= 9));
  const floor = box && floorBody(box, up, ground), projection = box && groundProjection(box, up, ground);
  return { bodies: floor ? [...bodies, floor] : bodies, floorShadow: ground === 'shadow' || ground === 'hdri', ...(projection ? { groundProjection: projection } : {}) };
}

const ENV_TYPES: Record<string, string> = { hdr: 'image/vnd.radiance', exr: 'image/x-exr' };
export const ENV_ACCEPT = '.hdr,.exr';
/** The picked file typed by its name (the tracer reads the type, a blob URL has no extension); throws for any other file. */
export function envBlob(file: File): Blob {
  const type = ENV_TYPES[file.name.split('.').pop()!.toLowerCase()];
  if (!type) throw new Error('not an .hdr or .exr file');
  return new Blob([file], { type });
}
