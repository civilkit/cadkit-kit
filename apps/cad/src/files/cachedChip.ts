// The status-bar chip shown while the part on screen is a stored snapshot and the kernel is still rebuilding it; for a Python CAD import
// shown as a preview first it says so instead (the picture is rough, not the stored view of the exact part).
import type { StatusItem } from '@kit/ui';
import { t } from '../i18n';
import type { PyPreviewState } from './pycadPreview';

export const cachedChip = (cached: boolean, preview: PyPreviewState | null = null, now: number = Date.now()): StatusItem | null => {
  if (preview?.failed) return { label: t('files.pycad.preview.chip'), value: t('files.pycad.preview.failedChip'), tone: 'err', title: t('files.pycad.preview.failedTip', { reason: preview.failed }) };
  if (!cached) return null;
  if (preview) return { label: t('files.pycad.preview.chip'), value: t(preview.parts > 1 ? 'files.pycad.preview.building' : 'files.pycad.preview.buildingOne', { bodies: preview.bodies, parts: preview.parts, seconds: Math.max(0, Math.round((now - preview.startedAt) / 1000)) }), tone: 'warn', title: t('files.pycad.preview.tip') };
  return { label: t('files.cache.chip'), value: t('files.cache.rebuilding'), tone: 'warn', title: t('files.cache.tip') };
};
