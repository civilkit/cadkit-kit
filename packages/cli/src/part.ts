// Part loading, WASM discovery, and mesh-body extraction for the headless CLI.
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PartDoc } from '@ck/part-model';
import type { MeshBody } from '@kit/io';
// the app's body rules (keys, origins, names, looks); bodies.ts loads no three.js, so the CLI runs without the viewport
import { listBodies, readBodyFields, splitBodies } from '../../../apps/cad/src/bodies';
import { SelModel, type SelEdge } from '../../../apps/cad/src/select/model';

/** Locate ck_wasm.wasm: explicit `--wasm`, `CK_WASM`, beside the bundled CLI, or in the repo checkout. */
export function resolveWasmPath(explicit?: string, env: Record<string, string | undefined> = process.env): string | undefined {
  if (explicit) return resolve(explicit);
  if (env.CK_WASM) return resolve(env.CK_WASM);
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, 'ck_wasm.wasm'),
    resolve(here, '../../../apps/cad/public/kernel/ck_wasm.wasm'),
    resolve(here, '../../../../rebuild/target/wasm32-unknown-unknown/release/ck_wasm.wasm'),
  ];
  return candidates.find((p) => existsSync(p));
}

/** Read and structurally validate a `.ckpart` JSON file from disk. */
export function loadPartFile(filePath: string): PartDoc {
  const abs = resolve(filePath);
  if (!existsSync(abs)) {
    throw new Error(`file not found: ${filePath}`);
  }
  const raw = readFileSync(abs, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error(`invalid JSON in ${filePath}: ${String((e as Error)?.message ?? e)}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`invalid .ckpart document in ${filePath}: expected a JSON object`);
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.features)) {
    throw new Error(`invalid .ckpart document in ${filePath}: missing "features" array`);
  }
  const fallbackName = basename(abs, extname(abs)) || 'Part';
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    obj.name = fallbackName;
  }
  return obj as unknown as PartDoc;
}

export interface MeshLike {
  positions: ArrayLike<number>;
  normals?: ArrayLike<number>;
  triFace: ArrayLike<number>;
  faceIds: string[];
}

export interface EdgeLike {
  key?: string;
}

/** The kernel's body identity of a view (`bodyForView`): the mesh it indexes, the body index of each face and the name of each body. */
export interface BodyIdentity {
  mesh: MeshLike;
  faceBody?: ArrayLike<number>;
  bodyNames?: ReadonlyArray<string | null>;
}

/**
 * Split a tessellated kernel mesh into one `MeshBody` per body, with the app's own rules (apps/cad/src): the bodies are the selection
 * model's (the kernel's body of each face when `ident` gives it, else faces joined by shared edges), and each body's key, origin, name and
 * look come from `listBodies`, the rows the Bodies panel lists and the viewport draws. So a body of an inserted part has the origin
 * 'F2@F6' and takes the look stored under that key. `mesh` may be a finer export mesh of the same faces than `ident.mesh`.
 * Falls back to a single body when the mesh does not name its faces.
 */
export function extractMeshBodies(
  mesh: MeshLike,
  edges: readonly EdgeLike[],
  doc: PartDoc,
  ident?: BodyIdentity,
): MeshBody[] {
  const totalTris = Math.floor(mesh.positions.length / 9);
  if (totalTris === 0) return [];

  const d = doc as unknown as { name?: string; features?: Array<Record<string, unknown>> };
  const partName = d.name?.trim() || 'Part';
  const hasNormals = !!mesh.normals && mesh.normals.length >= totalTris * 9;
  const normals = hasNormals ? mesh.normals : undefined;

  if (!mesh.faceIds.length) return [{ name: partName, positions: mesh.positions, ...(normals ? { normals } : {}) }];

  const m = ident?.mesh ?? mesh;
  const sel = new SelModel({
    mesh: { positions: m.positions, normals: m.normals ?? [], triFace: m.triFace, faceIds: m.faceIds },
    edges: edges as SelEdge[],
    ...(ident?.faceBody ? { faceBody: ident.faceBody } : {}),
    ...(ident?.bodyNames ? { bodyNames: ident.bodyNames } : {}),
  });
  const bodies = sel.bodies();
  const names = new Map((d.features ?? []).map((f) => [String(f.id), typeof f.name === 'string' ? f.name : null] as const));
  const rows = listBodies(bodies, readBodyFields(doc), {
    featureName: (id) => names.get(id) ?? null,
    defaultName: (n) => (bodies.length === 1 ? partName : `Body ${n}`),
  });
  return splitBodies({ positions: mesh.positions, ...(normals ? { normals } : {}), triFace: mesh.triFace, faceIds: mesh.faceIds }, rows, partName, false);
}
