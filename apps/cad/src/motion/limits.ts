// "Copy range to a limit": the document edit that makes the model itself stop where the motion range does.
import type { EditOp } from '@ck/session';

interface Mate { type: string; id: string; kind?: string; a?: string; b?: string }

const round = (x: number): number => +x.toFixed(3);

/** Hinge, slot and slide mates hold the range themselves; a distance or angle mate gets a `limits` mate on the same faces. Null for any other mate. */
export function limitOps(mate: Mate | undefined, min: number, max: number): EditOp[] | null {
  if (!mate?.a || !mate.b) return null;
  const range = { min: round(min), max: round(max) };
  if (mate.kind === 'hinge' || mate.kind === 'slot' || mate.kind === 'slide') return [{ op: 'replace', id: mate.id, feature: { ...mate, ...range } } as unknown as EditOp];
  if (mate.kind === 'distance' || mate.kind === 'angle') return [{ op: 'add', feature: { type: 'mate', kind: 'limits', of: mate.kind, ...range, a: mate.a, b: mate.b } } as unknown as EditOp];
  return null;
}
