// Lazy-loaded rigid-body physics package (@kit/physics) backed by Rapier3D WASM.
// Importing from @kit/physics loads zero Rapier bytes until `createPhysicsWorld()` or `loadRapier()` is called.
export { isRapierLoaded, loadRapier, type RapierModule } from './loader';
export { createPhysicsWorld } from './world';
export { decomposeConcaveMesh, isMeshConcave, signedMeshVolumeM3 } from './decompose';
export type { DecomposedBox, DecomposeResult } from './decompose';
export type {
  PhysicsBodyKind,
  PhysicsBodyMesh,
  PhysicsBodySpec,
  PhysicsJointKind,
  PhysicsJointSpec,
  PhysicsWorldHandle,
  PhysicsWorldOptions,
  RigidPose,
  Vec3,
} from './types';
