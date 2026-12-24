import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { planeSheet } from './refplanes';
import { HoverPlane } from './hoverPlane';

const quad = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [0, 0, 0]];

describe('hover plane', () => {
  it('planeSheet is a translucent sheet plus an outline over the four corners; on top it ignores depth', () => {
    const g = planeSheet(quad, 0xe0801a, 0.3, true);
    const [sheet, edge] = g.children as [THREE.Mesh, THREE.LineLoop];
    expect((sheet.material as THREE.MeshBasicMaterial).transparent).toBe(true);
    expect((sheet.material as THREE.MeshBasicMaterial).depthTest).toBe(false);
    expect((edge.geometry as THREE.BufferGeometry).getAttribute('position').count).toBe(4);
    expect(planeSheet(quad, 0x4aa3ff, 0.22, false).children[0] && ((planeSheet(quad, 0x4aa3ff, 0.22, false).children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).depthTest).toBe(true);
  });

  // the layer itself needs only a scene and the two callbacks the viewport gives it (the plane's quad, redrawing the reference sheets)
  const stub = () => {
    const scene = new THREE.Scene();
    const sets: Array<string | null> = [];
    const hover = new HoverPlane(() => scene, (std) => { sets.push(std); }, (id) => (id === 'F3' ? quad.map(([x, y]) => [x!, y!, 5]) : undefined));
    return { hover, sets, scene };
  };

  it('a Plane feature is drawn as a sheet (whatever its own visibility) and removed again on leave', () => {
    const { hover, scene } = stub();
    hover.set({ kind: 'feature', id: 'F3' });
    expect(hover.obj).not.toBeNull();
    expect(scene.children.length).toBe(1);
    const pos = (hover.obj!.children[0] as THREE.Mesh).geometry.getAttribute('position');
    expect(pos.getZ(0)).toBe(5);
    hover.set(null);
    expect(hover.obj).toBeNull();
    expect(scene.children.length).toBe(0);
  });

  it('a standard plane lights its reference sheet, and leaving asks for what was shown before', () => {
    const { hover, sets } = stub();
    hover.set({ kind: 'std', id: 'right' });
    expect(sets).toEqual(['right']);
    hover.set(null);
    expect(sets).toEqual(['right', null]);
  });

  it('an unknown plane draws nothing', () => {
    const { hover } = stub();
    hover.set({ kind: 'feature', id: 'F9' });
    expect(hover.obj).toBeNull();
  });
});
