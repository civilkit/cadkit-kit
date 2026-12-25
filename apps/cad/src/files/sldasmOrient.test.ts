import { describe, expect, it } from 'vitest';
import type { PartDoc } from '@ck/part-model';
import { orientJoints } from './sldasmImport';

const ins = (id: string, fixed = false) => ({ type: 'insertPart', id, fixed });
const joint = (id: string, a: string, b: string) => ({ type: 'mate', id, kind: 'revolute', a: { kind: 'connector', id: id + 'A', component: a }, b: { kind: 'connector', id: id + 'B', component: b } });
const pairs = (p: PartDoc) => (p.features as unknown as Array<{ type: string; a?: { component: string }; b?: { component: string } }>).filter((f) => f.type === 'mate').map((f) => `${f.a!.component}>${f.b!.component}`);

describe('joint order: the moving part is first', () => {
  it('puts the part farther from the grounded one first, along a chain', () => {
    const part = { features: [ins('F1', true), ins('F2'), ins('F3'), joint('J1', 'F1', 'F2'), joint('J2', 'F2', 'F3')] } as unknown as PartDoc;
    expect(pairs(orientJoints(part))).toEqual(['F2>F1', 'F3>F2']);
  });
  it('leaves a joint that is already that way round, and one not connected to the ground', () => {
    const part = { features: [ins('F1', true), ins('F2'), ins('F3'), ins('F4'), joint('J1', 'F2', 'F1'), joint('J2', 'F3', 'F4')] } as unknown as PartDoc;
    expect(pairs(orientJoints(part))).toEqual(['F2>F1', 'F3>F4']);
  });
});
