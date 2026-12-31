// The stress solver wasm numbers faces; the panel names them. This is the translation both ways.
import { weld } from '../mech/stress/request';
import type { FeaRefusal, FeaResult, FeaSetup, FeaSurface } from './types';

interface Exports { memory: WebAssembly.Memory; alloc(n: number): number; analyse(p: number, n: number): number; result_len(): number }

export function analyse(wasm: WebAssembly.Instance, surface: FeaSurface, setup: FeaSetup): FeaResult | FeaRefusal {
  const solid = weld({ positions: surface.positions, triFace: surface.triFace, faceIds: surface.faces }, () => true);
  const unknown = [...setup.supports, ...(setup.loads ?? [])].map((x) => x.face).filter((f) => !solid.names.includes(f));
  if (unknown.length) return { ok: false, error: { code: 'unknown_face', message: '', faces: [...new Set(unknown)] } };
  const num = <T extends { face: string }>(x: T) => ({ ...x, face: solid.names.indexOf(x.face) });
  const request = {
    mesh: { points: solid.points, triangles: solid.triangles, faceIds: solid.faceIds },
    material: setup.material,
    supports: setup.supports.map(num),
    loads: (setup.loads ?? []).map(num),
    ...(setup.gravity ? { gravity: setup.gravity } : {}),
    options: { maxSize: setup.maxSize, maxNodes: setup.maxNodes },
  };
  const x = wasm.exports as unknown as Exports;
  const body = new TextEncoder().encode(JSON.stringify(request)), p = x.alloc(body.length);
  new Uint8Array(x.memory.buffer, p, body.length).set(body);
  const at = x.analyse(p, body.length);
  const reply = JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, at, x.result_len())));
  const name = (i: number): string => solid.names[i] ?? String(i);
  if (!reply.ok) return { ok: false, error: { code: reply.error.code, message: reply.error.message ?? '', faces: (reply.error.faces ?? []).map(name) } };
  const named = <T extends { face: number }>(f: T) => ({ ...f, face: name(f.face) });
  const peak = <T extends { faces: number[] }>(k: T) => ({ ...k, faces: k.faces.map(name) });
  return { ...reply, boundaryFaces: reply.boundaryFaces.map(named), reactions: reply.reactions.map(named), maxVonMises: peak(reply.maxVonMises), maxDisplacement: peak(reply.maxDisplacement) };
}
