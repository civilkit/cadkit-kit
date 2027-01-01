// Small parts for the tests.
import type { Doc, Feat } from './types';

export const rect = (id: string, x0: number, y0: number, x1: number, y1: number, plane: any = { kind: 'std', id: 'front' }, constraints: any[] = []): Feat => ({
  type: 'sketch', id, plane,
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'a', x: x0, y: y0 }, { id: 'b', x: x1, y: y0 }, { id: 'c', x: x1, y: y1 }, { id: 'd', x: x0, y: y1 }],
  entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }],
  constraints,
});
export const square = [{ id: 'h1', type: 'horizontal', refs: ['e1'] }, { id: 'v1', type: 'vertical', refs: ['e2'] }, { id: 'h2', type: 'horizontal', refs: ['e3'] }, { id: 'v2', type: 'vertical', refs: ['e4'] }];
export const part = (features: Feat[], variables?: Doc['variables']): Doc => ({ format: 'ck-part', version: 1, features, ...(variables ? { variables } : {}) });
export const face = (id: string) => ({ kind: 'face', id });
/** A 60 x 40 x 10 plate. */
export const plate = (constraints: any[] = []): Feat[] => [rect('F1', 0, 0, 60, 40, undefined, constraints), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }];
/** A 10 x 10 pocket, 4 deep, in its top. */
export const pocket = (extra: object = {}): Feat[] => [rect('F3', 5, 5, 15, 15, face('F2.C1')), { type: 'extrude', id: 'F4', op: 'cut', sketch: 'F3', end: 'blind', depth: 4, ...extra }];
