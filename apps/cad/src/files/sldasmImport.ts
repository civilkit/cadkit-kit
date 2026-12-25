// A SolidWorks assembly (.SLDASM) into an assembly document. The kernel reads the component tree and places parts (`sldasmTree`);
// the part files are supplied by the user and each is read as a single SolidWorks part is (sldprtImport.ts).
import type { PartDoc } from '@ck/part-model';
import type { SldprtKernel, SldprtPartResult } from './sldprtImport';

export interface AssemblyFile { name: string; bytes(): Promise<Uint8Array> }
export interface AssemblyInfo {
  name: string;
  /** the part files the assembly refers to, by file name */
  parts: string[];
  /** placed components that are not suppressed */
  count: number;
  /** components SolidWorks had hidden (they are placed, and open hidden) */
  hidden: number;
  notes: string[];
}

interface Comp { suppressed?: boolean; hidden?: boolean; children?: Comp[] }
interface Tree {
  ok: boolean; reason?: string; code?: string; name?: string; components?: Comp[]; notes?: string[]; partNotes?: string[];
  referenced?: { file: string; kind: string | null }[]; part?: Record<string, unknown>; mateMapping?: { joints?: unknown[] };
}

/** The last part of a path, either kind of slash. */
export const baseName = (file: string): string => file.split(/[\\/]/).pop() ?? file;

function base64Of(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The supplied file for a referenced part: the same name, else the only one that adds a prefix to it (`20260105_Plate.sldprt`). */
export function partFileFor<F extends { name: string }>(wanted: string, files: F[]): F | undefined {
  const w = wanted.toLowerCase();
  const exact = files.find((f) => f.name.toLowerCase() === w);
  if (exact) return exact;
  const prefixed = files.filter((f) => { const n = f.name.toLowerCase(); return n.endsWith(w) && /[_ -]$/.test(n.slice(0, -w.length)); });
  return prefixed.length === 1 ? prefixed[0] : undefined;
}

type Joint = { type: string; id: string; fixed?: boolean; a?: { component?: string }; b?: { component?: string } };

/** The kernel drives a joint's `a` against its `b`: list the part farther from the grounded ones as `a`, so a chain of hinges
 *  follows its parent. Joints not connected to the ground keep the order they came in. */
export function orientJoints(part: PartDoc): PartDoc {
  const features = part.features as unknown as Joint[];
  const joints = features.filter((f) => f.type === 'mate' && f.a?.component && f.b?.component);
  const depth = new Map<string, number>(features.filter((f) => f.type === 'insertPart' && f.fixed).map((f) => [f.id, 0]));
  for (const queue = [...depth.keys()]; queue.length;) {
    const at = queue.shift()!;
    for (const j of joints) {
      const next = j.a!.component === at ? j.b!.component! : j.b!.component === at ? j.a!.component! : null;
      if (next && !depth.has(next)) { depth.set(next, depth.get(at)! + 1); queue.push(next); }
    }
  }
  const turned = features.map((f) => (joints.includes(f) && (depth.get(f.a!.component!) ?? 0) < (depth.get(f.b!.component!) ?? 0) ? { ...f, a: f.b, b: f.a } : f));
  return { ...part, features: turned } as unknown as PartDoc;
}

async function tree(k: SldprtKernel, data: string, more: Record<string, unknown>): Promise<Tree> {
  try {
    const r = await k.request({ type: 'sldasmTree', data, asPart: true, ...more });
    if (!r.ok || r.trap) return { ok: false, reason: String(r.trap ?? 'the kernel did not answer') };
    return r.result as Tree;
  } catch (e) { return { ok: false, reason: (e as Error).message }; }
}

const walk = (list: Comp[] | undefined, out: { count: number; hidden: number }, hiddenAbove = false): typeof out => {
  for (const c of list ?? []) {
    if (c.suppressed) continue;
    const hidden = hiddenAbove || !!c.hidden;
    if (c.children?.length) walk(c.children, out, hidden);
    else { out.count++; if (hidden) out.hidden++; }
  }
  return out;
};

const partFiles = (t: Tree): string[] => (t.referenced ?? []).filter((r) => r.kind === 'part').map((r) => baseName(r.file));

export async function readAssembly(k: SldprtKernel, bytes: Uint8Array): Promise<{ ok: true; info: AssemblyInfo } | { ok: false; message: string }> {
  const t = await tree(k, base64Of(bytes), {});
  if (!t.ok) return { ok: false, message: t.reason || t.code || 'not a readable assembly' };
  return { ok: true, info: { name: t.name ?? 'Assembly', parts: partFiles(t), ...walk(t.components, { count: 0, hidden: 0 }), notes: t.notes ?? [] } };
}

export interface AssemblyImport {
  ok: true;
  part: PartDoc;
  name: string;
  missing: string[];
  failed: { file: string; reason: string }[];
  joints: number;
}

export async function importAssembly(
  k: SldprtKernel, bytes: Uint8Array, files: AssemblyFile[],
  opts: { joints: boolean; convert(bytes: Uint8Array, name: string): Promise<SldprtPartResult>; onPart?(file: string, done: number, total: number): void },
): Promise<AssemblyImport | { ok: false; message: string }> {
  const data = base64Of(bytes);
  const first = await tree(k, data, {});
  if (!first.ok) return { ok: false, message: first.reason || first.code || 'not a readable assembly' };
  const wanted = partFiles(first), missing: string[] = [], failed: AssemblyImport['failed'] = [];
  const parts: Record<string, unknown> = {};
  for (const [i, file] of wanted.entries()) {
    const f = partFileFor(file, files);
    if (!f) { missing.push(file); continue; }
    opts.onPart?.(file, i, wanted.length);
    try {
      const made = await opts.convert(await f.bytes(), file);
      if (made.ok) parts[file] = made.part; else failed.push({ file, reason: made.message || made.code });
    } catch (e) { failed.push({ file, reason: (e as Error).message }); }
  }
  const t = await tree(k, data, { parts, joints: opts.joints });
  if (!t.ok || !t.part) return { ok: false, message: t.reason || t.code || 'the assembly could not be built' };
  const name = t.name ?? 'Assembly';
  return { ok: true, part: orientJoints(t.part as unknown as PartDoc), name, missing, failed, joints: t.mateMapping?.joints?.length ?? 0 };
}
