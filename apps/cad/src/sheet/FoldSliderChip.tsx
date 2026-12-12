// The fold slider on screen while no editor is open: the committed printed plate shown part way folded (0 flat as printed, 1 at the hinge angles).
import type { JSX } from 'preact';
import { t } from '../i18n';
import { setFoldFraction, useFoldFraction } from './foldFraction';

export function FoldSliderChip(): JSX.Element {
  const f = useFoldFraction();
  return (
    <div class="fold-chip" data-testid="fold-chip">
      <span class="fold-chip-label">{t('opt.sheet.foldFraction')}</span>
      <input type="range" min="0" max="1" step="0.01" value={f} aria-label={t('opt.sheet.foldFraction')} data-testid="fold-chip-slider" onInput={(e) => setFoldFraction(+(e.currentTarget as HTMLInputElement).value)} />
      <span class="fold-chip-value">{Math.round(f * 100)}%</span>
      <button type="button" class="fold-chip-reset" disabled={f === 1} title={t('opt.sheet.foldReset')} onClick={() => setFoldFraction(1)}>{t('opt.sheet.foldReset')}</button>
    </div>
  );
}
