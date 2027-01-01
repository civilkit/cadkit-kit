// The one notice of a FreeCAD import: full history, history up to a step, or exact solid, with the reason in plain words.
import { DRAWN_ONLY, type FcResult, hasHistory, NO_HISTORY } from '@kit/fcstd';

type T = (key: string, vars?: Record<string, string | number>) => string;
const plain = (s = '') => s.replace(/\s+/g, ' ').trim().replace(/[.;]+$/, '').slice(0, 240);

export function fcstdNotice(r: Pick<FcResult, 'kind' | 'reason' | 'steps' | 'upTo' | 'part'> & { imported?: number; drawn?: number; notFollowing?: readonly unknown[] }, name: string, t: T): { text: string; level: 'info' | 'warn' | 'error' } {
  const total = r.steps.length, rebuilt = r.steps.filter((s) => s.state === 'rebuilt').length, reason = plain(r.reason);
  const solids = r.imported ? [r.imported === 1 ? t('files.fcstd.importedPart') : t('files.fcstd.importedParts', { count: r.imported })] : [];
  const drawn = r.drawn ? [r.drawn === 1 ? t('files.fcstd.drawnPart') : t('files.fcstd.drawnParts', { count: r.drawn })] : [];
  const n = r.notFollowing?.length ?? 0, still = n ? [n === 1 ? t('files.fcstd.stillSketch') : t('files.fcstd.stillSketches', { count: n })] : [];
  if (r.kind === 'full' && r.reason === DRAWN_ONLY) return { text: solids.length ? t('files.fcstd.drawnWith', { name, parts: [...drawn, ...solids].join(', ') }) : t('files.fcstd.drawnOnly', { name }), level: 'info' };
  if (r.kind === 'full' && (solids.length || drawn.length || still.length)) return { text: t('files.fcstd.fullWith', { name, parts: [...solids, ...drawn, ...still].join(', ') }), level: 'info' };
  if (r.kind === 'partial' && drawn.length && !hasHistory(r.steps)) return { text: t('files.fcstd.drawnSome', { name, parts: drawn[0], reason }), level: 'warn' };
  if (r.kind === 'full') return { text: t('files.fcstd.full', { name, total }), level: 'info' };
  if (r.kind === 'partial') return { text: [r.upTo ? t('files.fcstd.partial', { name, rebuilt, total, upTo: r.upTo, reason }) : t('files.fcstd.some', { name, rebuilt, total, reason }), ...[...drawn, ...still].map((d) => `${d}.`)].join(' '), level: 'warn' };
  if (r.kind === 'solid' && r.reason === NO_HISTORY) return { text: t('files.fcstd.exactPlain', { name }), level: 'info' };
  if (r.kind === 'solid') return { text: total && reason ? t('files.fcstd.exact', { name, reason }) : t('files.fcstd.exactPlain', { name }), level: total ? 'warn' : 'info' };
  return r.part.features.length ? { text: t('files.fcstd.unchecked', { name, reason }), level: 'warn' } : { text: t('files.fcstd.failed', { name, message: reason }), level: 'error' };
}
