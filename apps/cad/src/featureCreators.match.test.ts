import { describe, expect, it } from 'vitest';
import type { Ctx } from './featureCommands';
import { CREATORS, matchSurfaceOps } from './featureCreators';
import { RIBBON_LAYOUT } from './toolbarModel';

const edges = [
  { key: 'open', faces: ['F4.S.top'], mid: [0, 5, 0], pts: [[0, 0, 0], [0, 10, 0]] },
  { key: 'shared', faces: ['F2.S.top', 'F2.S.side'], mid: [3, 5, 0], pts: [[3, 0, 0], [3, 10, 0]] },
];
const ctx = (selection: string[], over: Partial<Ctx> = {}): Ctx => ({ doc: { features: [] } as never, selection, mode: 'edge', box: null, edges, ...over });
const one = (ops: unknown) => ((ops as Array<{ feature: Record<string, unknown> }>)[0]).feature;

describe('match surface command', () => {
  it('two picked edges make the feature: the open edge to move first, the edge to meet second, G2 to start', () => {
    expect(one(matchSurfaceOps(ctx(['open', 'shared'])))).toEqual({
      type: 'matchSurface', continuity: 'G2',
      target: { faces: ['F4.S.top'], at: [0, 5, 0] },
      reference: { faces: ['F2.S.top', 'F2.S.side'], at: [3, 5, 0] },
    });
  });
  it('needs exactly two edges, in edge mode, the first of them an open edge', () => {
    expect(matchSurfaceOps(ctx(['open']))).toBeNull();
    expect(matchSurfaceOps(ctx(['shared', 'open']))).toBeNull();
    expect(matchSurfaceOps(ctx(['open', 'shared'], { mode: 'face' }))).toBeNull();
    const c = CREATORS.find((x) => x.id === 'add-match-surface')!;
    expect(c.enabled(ctx(['open']))).toBe(false);
    expect(c.refusal?.(ctx(['open']))).toMatch(/two edges/i);
    expect(c.enabled(ctx(['open', 'shared']))).toBe(true);
  });
  it('is on the Surfaces tab beside the other edits', () => {
    expect(RIBBON_LAYOUT.Surfaces.find((g) => g.id === 'Edit')!.entries).toContain('add-match-surface');
  });
});
