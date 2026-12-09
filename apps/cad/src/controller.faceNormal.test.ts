import { describe, it, expect } from 'vitest';
import { Controller, type ViewSink, type KernelFactory } from './controller';
import { createStore } from '@kit/store';

// faceNormalAt reads the shown mesh only, so a hand-made mesh is enough: one face (F1) of two triangles in the XY plane facing +Z, and a second face (F2) facing +X.
function controllerWith(mesh: unknown): Controller {
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} } as unknown as ViewSink;
  const c = new Controller({ store: createStore(), view, kernel: (() => { throw new Error('no kernel'); }) as unknown as KernelFactory });
  (c as unknown as { lastView: unknown }).lastView = { mesh };
  return c;
}
const mesh = {
  positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 5, 0, 0, 5, 1, 0, 5, 0, 1],
  normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 2, 0, 0, 2, 0, 0, 2, 0, 0],
  triFace: [0, 0, 1],
  faceIds: ['F1', 'F2'],
};

describe('Controller.faceNormalAt', () => {
  it('gives the unit normal of the face at the mesh vertex nearest the point', () => {
    const c = controllerWith(mesh);
    expect(c.faceNormalAt('F1', [0.1, 0.1, 0.2])).toEqual([0, 0, 1]);
    expect(c.faceNormalAt('F2', [5, 0.2, 0.1])).toEqual([1, 0, 0]);   // a stored normal of length 2 comes back as length 1
  });
  it('is null for a face that is not shown, or when no mesh is shown', () => {
    expect(controllerWith(mesh).faceNormalAt('F9', [0, 0, 0])).toBeNull();
    expect(controllerWith(undefined).faceNormalAt('F1', [0, 0, 0])).toBeNull();
  });
});
