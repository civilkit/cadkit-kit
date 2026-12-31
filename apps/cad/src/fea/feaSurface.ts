// The body on screen as the analysis wants it: the kernel's export tessellation with face names, and the exact volume.
import type { FeaSurface } from './types';
import type { Controller } from '../controller';

export async function surfaceOf(controller: Pick<Controller, 'exportMesh' | 'massProps'>, quality: 'normal' | 'fine'): Promise<FeaSurface | null> {
  const report = await controller.exportMesh({ quality }), mass = await controller.massProps();
  const volume = (mass as { volume?: number } | null)?.volume;
  if (!report || !volume || !(volume > 0)) return null;
  const m = report.mesh;
  return { faces: [...m.faceIds], positions: m.positions, triFace: m.triFace, failed: report.failed, volume };
}
