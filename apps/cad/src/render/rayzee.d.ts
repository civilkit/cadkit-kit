// The parts of rayzee 12.16 the RT preview calls (the package ships no type declarations).
declare module 'rayzee' {
  export interface RayzeeDenoisingManager {
    finalDenoise?: boolean;
    applyOIDNEnabled?(on: boolean): void;
    _syncGBufferStages?(): void;
  }
  export interface RayzeeCamera {
    up: { set(x: number, y: number, z: number): void };
    position: { set(x: number, y: number, z: number): void };
    fov: number;
    aspect: number;
    updateProjectionMatrix(): void;
    setViewOffset(fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number): void;
    lookAt(x: number, y: number, z: number): void;
    updateMatrixWorld(force?: boolean): void;
  }
  export interface RayzeeFrame {
    width: number;
    height: number;
    data: Uint8Array;
    source: string;
    issues?: unknown[];
  }
  export interface RayzeeApp {
    loadModel(url: string): Promise<void>;
    loadEnvironment(url: string): Promise<void>;
    setCanvasSize(width: number, height: number): void;
    renderFrames(count: number, options?: { reset?: boolean }): Promise<void>;
    runFinalDenoise(): Promise<void>;
    renderToBuffer(options: { source: string; colorSpace?: string; preserveAlpha?: boolean }): Promise<RayzeeFrame>;
    denoisingManager?: RayzeeDenoisingManager;
    settings?: { setMany(updates: Record<string, unknown>, options?: Record<string, unknown>): void };
    cameraManager?: { camera?: RayzeeCamera; controls?: { target: { set(x: number, y: number, z: number): void } } };
    camera?: RayzeeCamera;
    dispose(): void;
  }
  export function configureAssets(overrides: Record<string, unknown>): void;
  export function openHeadless(options: { width?: number; height?: number; hostMemoryGB?: number; settings?: Record<string, unknown> }): Promise<RayzeeApp>;
}
