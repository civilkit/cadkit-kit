// The tree rows of the reference images (underlays): one per image, below the reference rows.
// The id is `underlay:<id>`; the eye shows or hides it, the pencil (or click) opens Image to trace.
import type { RefRow } from '@kit/ui';
import { t } from './i18n';
import { underlaysOf } from './underlay';

export const UNDERLAY_ROW = 'underlay:';

export function treeUnderlayRows(doc: unknown): RefRow[] {
  return underlaysOf(doc).map((u) => ({
    id: UNDERLAY_ROW + u.id,
    label: t('ul.row', { name: u.name }),
    icon: 'sketch-underlay',
    editable: true,
    editLabel: t('ul.rowEdit'),
    shown: u.visible,
  }));
}
