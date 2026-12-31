// What the stress panel asks of the solver (tetra-fem, public/fea/) and what it answers, with faces by name. Units mm, N, MPa.
export type FeaVec = [number, number, number];
export interface FeaSurface { faces: string[]; positions: ArrayLike<number>; triFace: ArrayLike<number>; failed: readonly unknown[]; volume: number }
export interface FeaSetup {
  material: { youngsModulus: number; poissonsRatio: number; yieldStrength?: number; /** t/mm^3 */ density?: number };
  supports: Array<{ face: string }>;
  loads?: Array<{ face: string; force?: FeaVec; pressure?: number }>;
  /** acceleration, mm/s^2 */
  gravity?: FeaVec;
  maxSize?: number;
  maxNodes?: number;
}
export interface FeaPeak { value: number; node: number; position: FeaVec; faces: string[] }
export interface FeaResult {
  ok: true;
  nodes: FeaVec[];
  boundaryFaces: Array<{ face: string; nodes: number[] }>;
  displacements: FeaVec[];
  vonMises: number[];
  stress: number[][];
  reactions: Array<{ face: string; force: FeaVec }>;
  appliedForce: FeaVec;
  maxVonMises: FeaPeak;
  maxDisplacement: FeaPeak;
  yieldSafetyFactor?: number;
  report: { nodes: number; elements: number; minQuality: number; volume: number; residual: number };
  warnings: string[];
  notChecked: string[];
}
export interface FeaRefusal { ok: false; error: { code: string; message: string; faces: string[] } }
