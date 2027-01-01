// STEP text with circles turned about an axis in their own plane written as what they are: a torus, or a sphere. FreeCAD stores the bends of a
// pipe and turned roundings as surfaces of revolution; the exact solid of a part is read back from STEP, where such a face can be refused.
type V = [number, number, number];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (a: V, b: V, s: number): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const unit = (a: V): V => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
const real = (v: number) => { const s = String(v).toUpperCase(); return /[.]/.test(s) ? s : /E/.test(s) ? s.replace('E', '.E') : `${s}.`; };

/**
 * The same solid with those surfaces rewritten, as the texts to try (none when there is nothing to rewrite). The side of a sphere that such a face
 * faces is not in the text, so there is one text for each choice; whoever reads them back must measure them and see that every face is drawn
 * (a sphere that faces the wrong way can have the right numbers and no triangles).
 */
export function roundSurfaces(step: string): string[] {
  const line = new Map<string, string>();
  for (const m of step.matchAll(/^#(\d+)\s*=\s*([^;]*);/gm)) line.set(m[1], m[2]);
  const refs = (id: string) => [...(line.get(id) ?? '').matchAll(/#(\d+)/g)].map((m) => m[1]);
  const triple = (id: string): V | null => { const m = /\(\s*([-+.\dEe]+)\s*,\s*([-+.\dEe]+)\s*,\s*([-+.\dEe]+)\s*\)/.exec(line.get(id) ?? ''); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };
  let next = Math.max(0, ...[...line.keys()].map(Number)) + 1;
  const added: string[] = [], swap = new Map<string, string>(), flip = new Set<string>(), spheres: string[] = [];
  for (const [id, v] of line) {
    if (!v.startsWith('SURFACE_OF_REVOLUTION')) continue;
    const [curve, ax1] = refs(id), circle = line.get(curve) ?? '';
    if (!circle.startsWith('CIRCLE')) continue;
    const r = Number(/,\s*([-+.\dEe]+)\s*\)$/.exec(circle)?.[1]), place = refs(refs(curve)[0]), C = triple(place[0]), N = triple(place[1]), [ap, ad] = refs(ax1), A = triple(ap), D = triple(ad);
    if (!(r > 0) || !C || !N || !A || !D) continue;
    const a = unit(D), n = unit(N), off: V = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], h = dot(off, a), rad = along(off, a, -h), R = Math.hypot(...rad), tol = 1e-7 * Math.max(1, r, R);
    if (R > tol && R <= r) continue;
    // (a circle that leans out of the plane of the axis by a small angle moves the surface by its square only)
    const lean = Math.hypot(dot(n, a), R > tol ? dot(rad, n) / R : 0);
    if ((r * lean) ** 2 / (2 * (R > tol ? Math.min(r, R - r) : r)) > 1e-7 || lean > 1e-2) continue;
    const mid = along(A, a, h), x = R > tol ? unit(rad) : unit(cross(a, n)), p = next, xyz = (w: V) => w.map(real).join(',');
    next += 4;
    added.push(`#${p}=CARTESIAN_POINT('',(${xyz(mid)}));`, `#${p + 1}=DIRECTION('',(${xyz(a)}));`, `#${p + 2}=DIRECTION('',(${xyz(x)}));`, `#${p + 3}=AXIS2_PLACEMENT_3D('',#${p},#${p + 1},#${p + 2});`);
    swap.set(id, R > tol ? `TOROIDAL_SURFACE('',#${p + 3},${real(R)},${real(r)})` : `SPHERICAL_SURFACE('',#${p + 3},${real(r)})`);
    // the surface of revolution faces inward where its circle runs along the turn
    if (R <= tol) spheres.push(id); else if (dot(n, cross(a, x)) > 0) flip.add(id);
  }
  if (!swap.size || spheres.length > 4) return [];
  return Array.from({ length: 1 << spheres.length }, (_, pick) => {
    const turned = new Set([...flip, ...spheres.filter((_s, i) => pick & (1 << i))]);
    let out = step.replace(/^#(\d+)\s*=\s*([^;]*);/gm, (all, id: string, body: string) => {
      if (swap.has(id)) return `#${id}=${swap.get(id)};`;
      const f = /^ADVANCED_FACE\(([\s\S]*),\s*#(\d+)\s*,\s*\.([TF])\.\s*\)$/.exec(body);
      return f && turned.has(f[2]) ? `#${id}=ADVANCED_FACE(${f[1]},#${f[2]},.${f[3] === 'T' ? 'F' : 'T'}.);` : all;
    });
    const end = out.lastIndexOf('ENDSEC;');
    out = `${out.slice(0, end)}${added.join('\n')}\n${out.slice(end)}`;
    return out;
  });
}

const POLES: Array<[V, V]> = [[[1, 0, 0], [0, 1, 0]], [[0.48, 0.6, 0.64], [0.8, -0.6, 0]], [[0, 0, 1], [1, 0, 0]]];
/**
 * The same solid with the poles of its spheres elsewhere, as the texts to try. A ball has no axis of its own, but the one it is written with
 * decides which part of it a face is read as when a pole lies in the face or on its edge.
 */
export function turnedSpheres(step: string): string[] {
  const line = new Map<string, string>();
  for (const m of step.matchAll(/^#(\d+)\s*=\s*([^;]*);/gm)) line.set(m[1], m[2]);
  const spheres = [...line].filter(([, v]) => v.startsWith('SPHERICAL_SURFACE')), top = Math.max(0, ...[...line.keys()].map(Number)) + 1;
  if (!spheres.length) return [];
  return POLES.map(([axis, ref]) => {
    let next = top;
    const added = [`#${next}=DIRECTION('',(${axis.map(real).join(',')}));`, `#${next + 1}=DIRECTION('',(${ref.map(real).join(',')}));`], swap = new Map<string, string>(), z = next;
    next += 2;
    for (const [id, v] of spheres) {
      const place = /#(\d+)/.exec(v)?.[1], centre = place && /#(\d+)/.exec(line.get(place) ?? '')?.[1];
      if (!centre) continue;
      added.push(`#${next}=AXIS2_PLACEMENT_3D('',#${centre},#${z},#${z + 1});`);
      swap.set(id, v.replace(`#${place}`, `#${next++}`));
    }
    const out = step.replace(/^#(\d+)\s*=\s*([^;]*);/gm, (all, id: string) => (swap.has(id) ? `#${id}=${swap.get(id)};` : all)), end = out.lastIndexOf('ENDSEC;');
    return `${out.slice(0, end)}${added.join('\n')}\n${out.slice(end)}`;
  });
}
