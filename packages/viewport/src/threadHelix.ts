// The cosmetic thread marker: a helix at the pitch radius along the threaded length, instead of two rings and four straight lines. Display only: the
// kernel's thread feature is unchanged, and a modelled thread is real geometry that needs no marker. Pure: numbers in, a polyline out.

export interface HelixThread { major: number; minor: number; pitch?: number; length: number; hand?: 'right' | 'left'; start: number[]; dir: number[] }

/** At most this many turns are drawn; a longer thread gets a helix of this many turns spread over its length (a picture of a thread, not its exact pitch). */
export const MAX_HELIX_TURNS = 60;
/** Points along one turn. */
export const HELIX_STEPS = 24;

/** The pitch of a thread: the stored one, else worked out from the ISO thread depth (minor = major - 1.0825 x pitch); 0 when neither is usable. */
export function threadPitch(th: Pick<HelixThread, 'major' | 'minor' | 'pitch'>): number {
  if (th.pitch && th.pitch > 0 && Number.isFinite(th.pitch)) return th.pitch;
  const p = (th.major - th.minor) / 1.0825;
  return p > 0 && Number.isFinite(p) ? p : 0;
}

/** The helix as world points, or null when the thread has no usable size or length. */
export function threadHelix(th: HelixThread): { points: number[][]; turns: number; capped: boolean } | null {
  const pitch = threadPitch(th);
  if (!(th.length > 0) || !(pitch > 0) || !(th.major > 0)) return null;
  const len = Math.hypot(th.dir[0], th.dir[1], th.dir[2]);
  if (!(len > 0)) return null;
  const d = th.dir.map((x) => x / len);
  // a frame (u, v, d) that is right-handed, as the thread rings use
  const seed = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]); return a.map((x) => x / l); };
  const u = norm(cross(d, seed));
  const v = norm(cross(d, u));
  const r = (th.major + th.minor) / 4;   // the pitch radius: halfway between the crest and the root
  const wanted = th.length / pitch;
  const capped = wanted > MAX_HELIX_TURNS;
  const turns = capped ? MAX_HELIX_TURNS : wanted;
  const n = Math.max(2, Math.ceil(turns * HELIX_STEPS));
  const sign = th.hand === 'left' ? -1 : 1;
  const points: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = sign * t * turns * 2 * Math.PI;
    const z = t * th.length;
    points.push([0, 1, 2].map((k) => th.start[k] + u[k] * Math.cos(a) * r + v[k] * Math.sin(a) * r + d[k] * z));
  }
  return { points, turns, capped };
}
