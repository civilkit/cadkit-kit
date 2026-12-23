// Edge colouring for the continuity check: each edge is drawn as a thick polyline whose colour runs green to red with how far the two faces are from meeting
// as required at that spot. The numbers come from the kernel's `continuity` request (see apps/cad/src/continuity.ts); this file only draws them.
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

/** One edge to draw: points along it and, for each, how far over its tolerance it is (0 = exact, 1 = at the tolerance, 2 and more = far past it). */
export interface ContinuityPolyline { points: number[][]; ratios: number[]; /** one colour for the whole line, in place of the green-to-red one */ color?: [number, number, number] }

/** Green (0) through yellow (1, the tolerance) to red (2 and above), as 0..1 rgb. NaN reads as grey. */
export function continuityColor(ratio: number): [number, number, number] {
  if (!Number.isFinite(ratio)) return [0.55, 0.55, 0.55];
  const r = Math.min(Math.max(ratio, 0), 2) / 2;   // 0..1
  // hue 120 (green) to 0 (red), a little darker in the middle so yellow stays readable on white
  const h = (1 - r) * 120 / 360;
  const c = new THREE.Color().setHSL(h, 0.85, 0.42);
  return [c.r, c.g, c.b];
}

/** Segment end points and colours for a set of polylines (one segment per pair of neighbouring points, coloured by the worse of its two ends). */
export function continuitySegments(lines: ContinuityPolyline[]): { positions: Float32Array; colors: Float32Array } {
  let n = 0;
  for (const l of lines) n += Math.max(0, Math.min(l.points.length, l.ratios.length) - 1);
  const positions = new Float32Array(n * 6), colors = new Float32Array(n * 6);
  let k = 0;
  for (const l of lines) {
    const m = Math.min(l.points.length, l.ratios.length);
    for (let i = 0; i + 1 < m; i++) {
      const a = l.points[i], b = l.points[i + 1];
      const col = l.color ?? continuityColor(Math.max(l.ratios[i], l.ratios[i + 1]));
      positions.set([a[0], a[1], a[2], b[0], b[1], b[2]], k * 6);
      colors.set([...col, ...col], k * 6);
      k++;
    }
  }
  return { positions, colors };
}

/** Thinner lines hidden behind the part, for a drawing laid on it (the wire mesh). */
export interface ContinuityStyle { width: number; depthTest: boolean }

export class ContinuityLayer {
  private line: LineSegments2 | null = null;
  private readonly mat = new LineMaterial({ color: 0xffffff, linewidth: 5, vertexColors: true, depthTest: false, transparent: true });

  constructor(private readonly scene: THREE.Scene) {}

  /** Draw the polylines (null or none removes them). Returns how many segments are drawn. */
  set(lines: ContinuityPolyline[] | null, style: ContinuityStyle = { width: 5, depthTest: false }): number {
    this.mat.linewidth = style.width; this.mat.depthTest = style.depthTest;
    if (this.line) { this.scene.remove(this.line); this.line.geometry.dispose(); this.line = null; }
    if (!lines || !lines.length) return 0;
    const { positions, colors } = continuitySegments(lines);
    if (!positions.length) return 0;
    const g = new LineSegmentsGeometry();
    g.setPositions(positions);
    g.setColors(colors);
    this.line = new LineSegments2(g, this.mat);
    this.line.renderOrder = 12;
    this.line.userData.pickable = false;
    this.scene.add(this.line);
    return positions.length / 6;
  }
  setResolution(w: number, h: number): void { this.mat.resolution.set(w, h); }
  get active(): boolean { return !!this.line; }
  dispose(): void { this.set(null); this.mat.dispose(); }
}
