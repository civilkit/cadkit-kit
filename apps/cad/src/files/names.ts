// File names and part names.
import { acceptFor, fileKindOf } from '@kit/platform';

export const PART_EXT = '.ckpart';

/** What the user typed as a file name, made safe and ending in .ckpart (or .ckpart.gz when `compressed`). Null when nothing usable is left. */
export function fileNameFor(input: string, compressed = false): string | null {
  let base = input.trim().replace(/\.gz$/i, '').replace(/\.(ckpart|ckpart)$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim();
  if (!base) return null;
  if (base.length > 100) base = base.slice(0, 100).trim();
  return base + PART_EXT + (compressed ? '.gz' : '');
}

/** A part file name that is written compressed. */
export const isCompressedName = (file: string): boolean => /\.(ckpart|ckpart|json)\.gz$/i.test(file);

/** The part name for a file name: the name without its extension. */
export const partNameOf = (file: string): string => file.replace(/\.(ckpart|ckpart|json)(\.gz)?$/i, '');

/** Counter for new parts in a session: Part1, Part2, ... The first blank part of a session is Part1. */
export function createNameCounter(start = 1) {
  let n = start;
  return {
    /** The name for the next new part. */
    next: () => `Part${n++}`,
    /** The next one without taking it. */
    peek: () => `Part${n}`,
    /** Count a name that was taken some other way (a loaded part called Part5 makes the next new one Part6). */
    seen(name: string) { const m = /^Part(\d+)$/.exec(name); if (m && Number(m[1]) >= n) n = Number(m[1]) + 1; },
  };
}

export type DropKind = 'part' | 'step' | 'sldprt' | 'sldasm' | 'skp' | 'dxf' | 'svg' | 'stl' | 'obj' | 'glb' | '3mf' | 'fcstd' | 'f3d' | 'ipt' | 'solidcraft' | 'ifc' | '3dm' | 'dwg' | 'rvt' | 'pycad' | 'unknown';
export function dropKind(fileName: string): DropKind {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'ckpart' || ext === 'ckpart' || ext === 'json' || isCompressedName(fileName)) return 'part';
  if (ext === 'py') return 'pycad';   // a Sand3D program: main.tsx checks the text before it builds anything
  const k = fileKindOf(fileName);
  return k && k !== 'part' ? k : 'unknown';
}

/** Picker lists, from the shared kinds table. */
export const OPEN_ACCEPT = [...acceptFor('part', 'step', 'stl', 'obj', 'glb', '3mf', 'sldprt', 'sldasm', 'f3d', 'ipt', 'skp', 'dxf', 'svg', 'fcstd', 'solidcraft', 'ifc', '3dm', 'dwg', 'rvt'), '.py'];
export const IMPORT_ACCEPT = acceptFor('step', 'stl', 'obj', 'glb', '3mf', 'sldprt', 'sldasm', 'f3d', 'ipt', 'skp', 'ifc', '3dm', 'dwg', 'rvt');
