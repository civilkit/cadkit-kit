// STEP import. The kernel reads the file into a body of its own (not a feature of the part), so the result is a
// view-only body: shown in the viewport, measured, but not part of the document and not saved with it.
import type { Session, ViewBody } from '@ck/session';
import { meshFromBody } from '@ck/mesh';
import { toViewSurfaces, withSurfaces } from '@kit/viewdata';
import { parseParts, type ImportPart } from './importReport';
import { stepViewLook, type StepViewLook } from './stepAttrs';

/** `parts`: what became of each part of the file (solid / surface body / refused, with reasons; see importReport.ts). The parts that
 *  came in as surface bodies are shown with the solid (`view.surfaces`) and counted in `faces`. */
export type StepImportResult =
  | { ok: true; view: ViewBody; faces: number; edges: number; parts: ImportPart[]; look?: StepViewLook; f3d?: F3dCounts }
  | { ok: false; code: string; message: string };

export async function importStepView(session: Pick<Session, 'importStep'>, text: string, name: string): Promise<StepImportResult> {
  let rep;
  try { rep = await session.importStep(text, name); } catch (e) { return { ok: false, code: 'trap', message: (e as Error).message }; }
  return viewOfImport(rep);
}

/** What a Fusion 360 file brought in, from the kernel's `import` block: bodies that came in as closed solids, as surface bodies, refused ones, and the kernel's report in plain English (summary line first). */
export interface F3dCounts { bodies: number; solids: number; surfaces: number; refused: number; report: string[] }

/** A Fusion 360 .f3d / .f3z file (or one .smb blob), its bytes, as a view-only body, like STEP. */
export async function importF3dView(session: Pick<Session, 'importF3d'>, bytes: Uint8Array, name: string): Promise<StepImportResult> {
  let rep;
  try { rep = await session.importF3d(base64Of(bytes), name); } catch (e) { return { ok: false, code: 'trap', message: (e as Error).message }; }
  if (rep.errors.length) {
    const [, err] = rep.errors[0];
    const m = err.params && typeof (err.params as { message?: unknown }).message === 'string' ? (err.params as { message: string }).message : '';
    return { ok: false, code: err.code, message: m ? `${err.code}: ${m}` : err.code };
  }
  const r = viewOfImport(rep);
  const i = (rep as { import?: { bodies?: number; solids?: number; surfaces?: number; refused?: number; report?: unknown } }).import ?? {};
  if (r.ok) r.f3d = { bodies: i.bodies ?? 0, solids: i.solids ?? 0, surfaces: i.surfaces ?? 0, refused: i.refused ?? 0, report: Array.isArray(i.report) ? i.report.filter((x): x is string => typeof x === 'string') : [] };
  return r;
}

/** A SolidWorks .SLDPRT file (its bytes) as a view-only body, like STEP. */
export async function importSldprtView(session: Pick<Session, 'importSldprt'>, bytes: Uint8Array, name: string): Promise<StepImportResult> {
  let rep;
  try { rep = await session.importSldprt(base64Of(bytes), name); } catch (e) { return { ok: false, code: 'trap', message: (e as Error).message }; }
  return viewOfImport(rep);
}

export function base64Of(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function viewOfImport(rep: Awaited<ReturnType<Session['importStep']>>): StepImportResult {
  if (rep.errors.length) {
    const [where, err] = rep.errors[0];
    return { ok: false, code: err.code, message: `${where}: ${err.code}` };
  }
  const body = rep.body as { faces?: unknown[]; edges?: Array<{ key?: string; pts: number[][] }>; box?: { min: number[]; max: number[] }; faceBody?: unknown; bodyNames?: unknown } | null | undefined;
  const surfaces = toViewSurfaces((rep as { surfaces?: unknown }).surfaces);
  const surfaceFaces = countSurfaceFaces((rep as { surfaces?: unknown }).surfaces);
  if ((!body || !body.faces?.length) && !surfaces.length) return { ok: false, code: 'empty', message: 'no solid in the file' };
  const solidFaces = body?.faces?.length ?? 0;
  const solid: ViewBody = {
    mesh: meshFromBody((body ?? {}) as Parameters<typeof meshFromBody>[0]),
    edges: body?.edges ?? [],
    box: body?.box ?? surfaces[0]?.box ?? { min: [0, 0, 0], max: [0, 0, 0] },
    sketches: [], curves: [], planes: [], markers: [],
  };
  const parts = parseParts((rep as { import?: { parts?: unknown } }).import?.parts);
  const view = (withSurfaces(solid as never, surfaces) ?? solid) as ViewBody;
  // which body each solid face belongs to and the file's name for it: the tree lists the bodies of a view-only import by these
  if (Array.isArray(body?.faceBody) && Array.isArray(body?.bodyNames)) Object.assign(view, { faceBody: body!.faceBody, bodyNames: body!.bodyNames });
  else { const g = bodiesByPart(solid.mesh.faceIds ?? [], parts); if (g) Object.assign(view, g); }
  const look = stepViewLook(body, solid.mesh.faceIds ?? [], parts);
  return { ok: true, view, faces: solidFaces + surfaceFaces, edges: view.edges.length, parts, ...(look ? { look } : {}) };
}

/** Faces of the surface bodies of a reply (`surfaces: [[id, body], ..]`). */
function countSurfaceFaces(raw: unknown): number {
  if (!Array.isArray(raw)) return 0;
  return raw.reduce((n, p) => n + (Array.isArray(p) && p[1] && Array.isArray((p[1] as { faces?: unknown[] }).faces) ? (p[1] as { faces: unknown[] }).faces.length : 0), 0);
}

/** When the kernel gives no body index for the faces, group them by the part they came from: a face of part k is named `I<k>.…` and the import report lists the parts in that order, each with its label.
 *  Null when a face does not follow that naming (then the selection model groups by connected faces as before). */
export function bodiesByPart(faceIds: readonly string[], parts: readonly ImportPart[]): { faceBody: number[]; bodyNames: Array<string | null> } | null {
  if (!faceIds.length || !parts.length) return null;
  const faceBody: number[] = [];
  const bodyNames: Array<string | null> = [];
  for (const id of faceIds) {
    const m = /^I(\d+)\./.exec(id);
    if (!m) return null;
    const k = Number(m[1]) - 1;
    if (k < 0 || k >= parts.length) return null;
    faceBody.push(k);
    bodyNames[k] = parts[k].label.trim() || null;
  }
  for (let i = 0; i < parts.length; i++) bodyNames[i] ??= null;
  return { faceBody, bodyNames };
}
