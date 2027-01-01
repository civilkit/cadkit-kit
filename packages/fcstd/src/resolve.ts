// The kernel side of reference resolution: turns the points and normals the importer read from FreeCAD's stored shapes into the kernel's
// edge references and face ids, using the `resolve` query on the body before the feature. The importer package does not depend on the
// session; the caller gives a function that opens one on a part (`Session.open`) and closes it again.
import { faceFrame } from './attach';
import type { EdgeResolver, FaceFrame, FaceResolver, FcImport } from './import';

/** The part of a kernel session that the resolvers use (`Session` from @ck/session has it). */
export interface ResolveSession {
  resolve(descriptions: Array<Record<string, unknown>>): Promise<unknown>;
  bodyForView?(): Promise<{ sketches?: Array<{ id: string; frame: FaceFrame }> } | null>;
  close(): Promise<void> | void;
}
type V3 = [number, number, number];
type Reply = { status?: string; matches?: Array<{ ref?: Record<string, unknown>; centroid?: V3 }> };

export function fcstdResolvers(open: (part: FcImport['part']) => Promise<ResolveSession>): { edges: EdgeResolver; faces: FaceResolver } {
  const ask = async (part: FcImport['part'], descs: Array<Record<string, unknown>>): Promise<Reply[]> => {
    const s = await open(part);
    try { return (await s.resolve(descs)) as Reply[]; } finally { await s.close(); }
  };
  return {
    edges: async (part, points) => {
      const r = await ask(part, points.map((p) => ({ kind: 'edge', near: p, within: 1e-3 })));
      return r.map((x) => x?.matches?.[0]?.ref ?? null);
    },
    faces: async (part, faces, opts) => {
      // the outward normal is the one of the body: a file may hold a solid inside out, and then the normal read from it points inwards.
      // A face that only is parallel to the one asked for is not it.
      const ask1 = (list: typeof faces) => ask(part, list.map((f) => ({ kind: 'face', surface: 'plane', normal: f.normal, near: f.at })));
      const hit = (x: Reply | undefined, f: (typeof faces)[number]) => {
        const m = x?.status === 'unique' || x?.matches?.length === 1 ? x.matches?.[0] : undefined, c = m?.centroid;
        return m?.ref?.id && (!c || Math.abs(f.normal.reduce((q, v, i) => q + v * (c[i] - f.at[i]), 0)) < 1e-3) ? { id: String(m.ref.id), centroid: c, normal: f.normal } : null;
      };
      const r = await ask1(faces), found = faces.map((f, i) => hit(r[i], f));
      if (found.some((x) => !x)) {
        const back = faces.map((f) => ({ ...f, normal: f.normal.map((v) => -v) as V3 })), q = await ask1(back);
        found.forEach((x, i) => { if (!x) found[i] = hit(q[i], back[i]); });
      }
      const out: Array<{ id: string; frame?: FaceFrame } | null> = [];
      for (const m of found) {
        if (!m) { out.push(null); continue; }
        const { id } = m;
        if (!opts?.frames) { out.push({ id }); continue; }
        if (m.centroid) { out.push({ id, frame: faceFrame(m.normal.map((v) => (Math.abs(v) < 1e-12 ? 0 : v)) as V3, m.centroid) }); continue; }
        // the frame the kernel gives a sketch on that face: a probe sketch on it, read back
        const probe = { ...part, features: [...part.features, { type: 'sketch', id: '__probe', plane: { kind: 'face', id }, points: [{ id: 'O', x: 0, y: 0, fixed: true }], entities: [], constraints: [] }] };
        const s = await open(probe);
        try { const v = await s.bodyForView?.(); const fr = v?.sketches?.find((q) => q.id === '__probe')?.frame; out.push(fr ? { id, frame: fr } : null); } finally { await s.close(); }
      }
      return out;
    },
  };
}
