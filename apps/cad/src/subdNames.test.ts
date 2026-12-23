import { describe, expect, it } from 'vitest';
import './i18n';
import { subdBallOps, subdBoxOps, subdCylinderOps, subdPlaneOps } from './subdCreators';
import type { Ctx } from './featureCommands';

const ctx = (features: unknown[]) => ({ doc: { features }, box: null }) as unknown as Ctx;
const name = (ops: unknown) => (ops as Array<{ feature: { name?: string } }>)[0]!.feature.name;

describe('a new SubD shape', () => {
  it('is named for what it is, numbered after the SubD features already there', () => {
    expect(name(subdBoxOps(ctx([])))).toBe('SubD box 1');
    expect(name(subdPlaneOps(ctx([])))).toBe('SubD plane 1');
    expect(name(subdBallOps(ctx([{ type: 'subd' }])))).toBe('SubD ball 2');
    expect(name(subdCylinderOps(ctx([{ type: 'extrude' }])))).toBe('SubD cylinder 1');
  });
});
