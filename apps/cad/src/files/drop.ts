import { dropKind, type DropKind } from './names';

/** Kinds that become a document of their own, so several can be opened together, each in a tab. */
export const OWN_TAB: ReadonlySet<DropKind> = new Set<DropKind>(['part', 'step', 'solidcraft']);

export type DropPlan = { action: 'none' } | { action: 'many' } | { action: 'multiple' } | { action: 'open'; kind: DropKind; name: string; /** an OBJ dropped together with its .mtl: the material file's name */ mtl?: string; /** a .gltf dropped together with its .bin files: their names */ bins?: string[] };

/** Of several assemblies picked together the top one: named "top", "main" or "asm" if any is, else the first. */
const topAssembly = (names: string[]): string => names.find((n) => /(^|[_ .-])(top|main|asm)([_ .-]|$)/i.test(n.replace(/\.sldasm$/i, ''))) ?? names[0]!;

/** What to do with the files of a drop or a pick: one file goes by its kind (an OBJ may come with its .mtl); several are opened each in a tab of its own when every one is a document. */
export function planDrop(names: string[]): DropPlan {
  if (names.length === 0) return { action: 'none' };
  if (names.length === 2) {
    const obj = names.find((n) => /\.obj$/i.test(n)), mtl = names.find((n) => /\.mtl$/i.test(n));
    if (obj && mtl) return { action: 'open', kind: 'obj', name: obj, mtl };
  }
  // a SolidWorks assembly comes with its part files (and the sub-assemblies, whose tree the top one already holds)
  const asm = names.filter((n) => dropKind(n) === 'sldasm'), prt = names.filter((n) => dropKind(n) === 'sldprt');
  if (asm.length && asm.length + prt.length === names.length && names.length > 1) return { action: 'open', kind: 'sldasm', name: topAssembly(asm), bins: prt };
  const gltf = names.filter((n) => /\.gltf$/i.test(n)), bins = names.filter((n) => /\.bin$/i.test(n));
  if (gltf.length === 1 && bins.length === names.length - 1) return { action: 'open', kind: 'glb', name: gltf[0], bins };
  if (names.length > 1) return { action: names.every((n) => OWN_TAB.has(dropKind(n))) ? 'many' : 'multiple' };
  return { action: 'open', kind: dropKind(names[0]), name: names[0] };
}

/** Whether a drag carries files (and not, say, selected text). */
export const dragHasFiles = (dt: { types?: ArrayLike<string> } | null | undefined): boolean => !!dt?.types && Array.from(dt.types).includes('Files');
