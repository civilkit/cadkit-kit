// A `mbdRun` reply for a mechanism of any size (suspension.ts reads only its own three-body one).
import type { Run } from '../suspension';

export function readRunOf(raw: unknown): Run | null {
  const r = raw as Partial<Run> | null | undefined;
  if (!r || !Array.isArray(r.frames)) return null;
  return { frames: r.frames.filter((f) => f && Array.isArray(f.bodies) && Array.isArray(f.joints)), error: r.error ?? null };
}
