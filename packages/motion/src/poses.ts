// Named poses: the slider values of a mechanism saved under a name ("Open", "Folded"), kept in the document's `motion` record next to the studies and
// contact sets. A pose is display only, like the sliders: going to one moves the sliders and the mechanism, it changes no mate and no feature.

export interface NamedPose { id: string; name: string; /** the driver (mate id) -> its value (degrees or mm), for the drivers that were set when the pose was saved */ values: Record<string, number> }

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** The poses of `doc.motion`, read defensively: an entry without an id or without any usable value is skipped, a bad value is dropped, a missing name is the id. */
export function readNamedPoses(motion: unknown): NamedPose[] {
  if (!motion || typeof motion !== 'object') return [];
  const raw = (motion as Record<string, unknown>).poses;
  if (!Array.isArray(raw)) return [];
  const out: NamedPose[] = [];
  for (const p of raw as Array<Record<string, unknown>>) {
    if (!p || typeof p.id !== 'string' || !p.id || out.some((q) => q.id === p.id)) continue;
    const v = p.values && typeof p.values === 'object' ? (p.values as Record<string, unknown>) : {};
    const values: Record<string, number> = {};
    for (const [k, x] of Object.entries(v)) if (finite(x)) values[k] = x;
    if (!Object.keys(values).length) continue;
    out.push({ id: p.id, name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : p.id, values });
  }
  return out;
}

/** The next free id: pose1, pose2, ... */
export function newPoseId(existing: ReadonlyArray<{ id: string }>): string {
  let n = existing.length + 1;
  while (existing.some((p) => p.id === `pose${n}`)) n++;
  return `pose${n}`;
}

/** `base` made different from every name in use: "Pose", "Pose 2", "Pose 3" (a name is compared ignoring case and surrounding spaces). */
export function uniquePoseName(existing: ReadonlyArray<{ name: string }>, base: string, except?: string): string {
  const taken = new Set(existing.filter((p) => p.name !== except).map((p) => p.name.trim().toLowerCase()));
  const root = base.trim() || 'Pose';
  if (!taken.has(root.toLowerCase())) return root;
  let n = 2;
  while (taken.has(`${root} ${n}`.toLowerCase())) n++;
  return `${root} ${n}`;
}

/** The poses with `pose` added, or replacing the one with its id. */
export function withNamedPose(motion: unknown, pose: NamedPose): NamedPose[] {
  const all = readNamedPoses(motion);
  const i = all.findIndex((p) => p.id === pose.id);
  if (i >= 0) all[i] = pose; else all.push(pose);
  return all;
}

export const withoutNamedPose = (motion: unknown, id: string): NamedPose[] => readNamedPoses(motion).filter((p) => p.id !== id);

/**
 * What going to a pose sets: its values for the drivers that still exist (a mate that was deleted is skipped, and counted in `missing`), each held
 * to the driver's range when `rangeOf` knows one.
 */
export function poseTargets(pose: NamedPose, drivers: ReadonlyArray<{ mate: string }>, rangeOf?: (mate: string) => { min: number; max: number } | null): { values: Record<string, number>; missing: string[] } {
  const have = new Set(drivers.map((d) => d.mate));
  const values: Record<string, number> = {};
  const missing: string[] = [];
  for (const [mate, x] of Object.entries(pose.values)) {
    if (!have.has(mate)) { missing.push(mate); continue; }
    const r = rangeOf?.(mate) ?? null;
    values[mate] = r ? Math.min(r.max, Math.max(r.min, x)) : x;
  }
  return { values, missing };
}
