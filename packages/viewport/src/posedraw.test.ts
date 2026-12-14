import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { makeHullMaterial } from './hull';
import { PoseTexture, installHullPose, poseLineVertexShader, poseVertexShader, segmentPartIds, vertexPartIds } from './posedraw';

const owner = (n: string): string | null => (n.startsWith('A') ? 'A' : n.startsWith('B') ? 'B' : null);

describe('matrix-only pose drawing', () => {
  it('gives every vertex the index of its part (0 for none) and lists the parts in first-seen order', () => {
    const r = vertexPartIds([{ name: 'B1', start: 0, count: 3 }, { name: 'X', start: 3, count: 3 }, { name: 'A1', start: 6, count: 6 }, { name: 'B2', start: 12, count: 3 }], 15, owner);
    expect(r.comps).toEqual(['B', 'A']);
    expect([...r.ids]).toEqual([1, 1, 1, 0, 0, 0, 2, 2, 2, 2, 2, 2, 1, 1, 1]);
  });
  it('gives every edge segment the index of its part, and adds a part only edges name', () => {
    const comps = ['A'];
    const ids = segmentPartIds([{ key: 'A.e1', pts: [[0], [1], [2]] }, { key: 'Z', pts: [[0], [1]] }, { pts: [[0]] }, { key: 'B.e', pts: [[0], [1]] }], comps, owner);
    expect([...ids]).toEqual([1, 1, 0, 2]);
    expect(comps).toEqual(['A', 'B']);
  });
  it('writes one rigid motion per part into the texture, the identity for index 0 and for a part with no pose', () => {
    const t = new PoseTexture(2);
    const rz = [0, -1, 0, 1, 0, 0, 0, 0, 1];
    t.set(new Map([['A', { r: rz, t: [1, 2, 3] }]]), ['A', 'B']);
    expect(t.read(0)).toMatchObject({ r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] });
    expect(t.read(1)).toMatchObject({ r: rz, t: [1, 2, 3], n: rz });   // a rigid part's normal matrix is its rotation
    expect(t.read(2).t).toEqual([0, 0, 0]);
    t.set(null, ['A', 'B']);
    expect(t.read(1).r).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });
  it('the mesh hook lands in the standard material shader and moves position and normal', () => {
    const out = poseVertexShader(THREE.ShaderLib.standard.vertexShader);
    expect(out).toContain('transformed = ckPosePoint(transformed, aPart);');
    expect(out).toContain('objectNormal = ckPoseDir(objectNormal, aPart);');
    expect(out).toContain('uniform highp sampler2D uPoseTex;');
  });
  it('the line hook lands in the fat line shader and moves both ends of a segment', () => {
    const out = poseLineVertexShader(new LineMaterial().vertexShader);
    expect(out).toContain('ckPosePoint( instanceStart, aPart )');
    expect(out).toContain('ckPosePoint( instanceEnd, aPart )');
  });
  it('the hull hook lands in the silhouette shader', () => {
    const m = makeHullMaterial();
    installHullPose(m, new PoseTexture(1));
    expect(m.vertexShader).toContain('ckPosePoint(position, aPart)');
    expect(m.vertexShader).toContain('ckPoseDir(normal, aPart)');
  });
});
