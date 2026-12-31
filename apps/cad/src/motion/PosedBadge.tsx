// Over the view outside the Motion tab while it shows a motion pose: the parts are not where the model has them, and Reset puts them back.
import type { JSX } from 'preact';
import { t } from '../i18n';
import { videoProgress } from '../render/photoSettings';
import type { MotionStore } from './store';
import { useSig } from './useStore';

export function PosedBadge({ store }: { store: MotionStore }): JSX.Element | null {
  const posed = useSig(() => store.pose.value !== null && videoProgress.value === null);   // a render video poses the parts itself
  if (!posed) return null;
  return (
    <div class="busy-overlay plane-pick-bar" role="status" data-testid="motion-posed">
      <span>{t('motion.posed')}</span>
      <button class="busy-cancel" onClick={() => store.reset()}>{t('motion.posedReset')}</button>
    </div>
  );
}
