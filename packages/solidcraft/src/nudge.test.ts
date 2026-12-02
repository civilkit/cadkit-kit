import { describe, expect, it } from 'vitest';
import { importSolidcraftDocument } from './import';
import { closureOf, finalBodies, tangentCylinders } from './nudge';

const doc = (features: unknown[]) => ({ format: 'solidcraft/63', units: 'mm', params: [], features });
const box = { id: 1, name: 'Block', type: 'box', suppressed: false, corner: [0, 0, 0], length: '10', width: '10', height: '10', operation: 'new_body', body_names: ['B'] };
const pin = (base: number[]) => ({ id: 2, name: 'Pin', type: 'cylinder', suppressed: false, base, axis: [0, 1, 0], radius: '2', height: '10', operation: 'join', participants: ['B'] });
const features = async (f: unknown[]) => (await importSolidcraftDocument(doc(f), 'x')).part!.features as Array<Record<string, any>>;

describe('tangentCylinders', () => {
  it('finds a pin whose side touches a face of the body along a line on that face, and the plane it touches', async () => {
    const f = await features([box, pin([12, 0, 5])]);
    const t = tangentCylinders(f);
    expect(t).toHaveLength(1);
    expect(t[0].radius).toBe(2);
    // the plane x = 10 (either way round)
    expect(t[0].planes.map((p) => [Math.abs(p.n[0]), Math.abs(p.d)].map((v) => +v.toFixed(9)))).toEqual([[1, 10]]);
    expect(tangentCylinders(f, undefined, ['ring'])).toEqual([]);   // only revolve rings asked for
  });
  it('a pin that touches the plane of a face but beside the face itself is not a contact', async () => {
    // at z = 15 (their), above the 10 mm box: its line on the plane x = 10 misses the face
    expect(tangentCylinders(await features([box, pin([12, 0, 15])]))).toEqual([]);
    // a pin 0.5 mm off the face is not tangent
    expect(tangentCylinders(await features([box, pin([12.5, 0, 5])]))).toEqual([]);
  });
  it('the closure of a body holds what builds it and what that refers to, not other bodies', async () => {
    const other = { id: 3, name: 'Other', type: 'box', suppressed: false, corner: [50, 0, 0], length: '5', width: '5', height: '5', operation: 'new_body', body_names: ['C'] };
    const f = await features([box, pin([12, 0, 5]), other]);
    const c = closureOf(f, 'B');
    expect(c.some((x) => x.name === 'Other')).toBe(false);
    expect(c.filter((x) => x.type === 'extrude').map((x) => x.name)).toEqual(['Block', 'Pin']);
    for (const x of c) if (x.sketch) expect(c.some((y) => y.id === x.sketch)).toBe(true);
  });
});

describe('finalBodies', () => {
  const combine = (target: string, tool: string) => ({ type: 'combine', id: `C${target}${tool}`, target: { body: target }, tools: [{ body: tool }] });
  it('follows combines to any depth: B into A into C ends in C; a body no combine uses ends in itself', () => {
    const end = finalBodies([combine('A', 'B'), combine('C', 'A')]);
    expect(end('B')).toEqual(['C']);
    expect(end('A')).toEqual(['C']);
    expect(end('C')).toEqual(['C']);
    expect(end('Z')).toEqual(['Z']);
    // four levels, and a tool used by two targets ends in both
    const deep = finalBodies([combine('A', 'T'), combine('B', 'A'), combine('C', 'B'), combine('D', 'C'), combine('E', 'T')]);
    expect(deep('T').sort()).toEqual(['D', 'E']);
  });
  it('a ring of combines (A into B into A) stops where it comes back', () => {
    const end = finalBodies([combine('B', 'A'), combine('A', 'B'), combine('C', 'X'), combine('X', 'C')]);
    expect(end('A')).toEqual(['B']);
    expect(end('B')).toEqual(['A']);
    expect(end('X')).toEqual(['C']);
  });
});
