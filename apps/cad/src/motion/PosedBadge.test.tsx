import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { signal } from '@preact/signals';
import { PosedBadge } from './PosedBadge';
import { videoProgress } from '../render/photoSettings';
import type { MotionStore } from './store';

describe('the motion pose badge', () => {
  afterEach(() => { videoProgress.value = null; cleanup(); });
  const store = { pose: signal(new Map()), reset: () => {} } as unknown as MotionStore;
  it('stays off the picture while a video of the study is being rendered', () => {
    videoProgress.value = { phase: 'render', done: 1, of: 24 };
    render(<PosedBadge store={store} />);
    expect(screen.queryByTestId('motion-posed')).toBeNull();
  });
  it('is there for a pose otherwise', () => {
    render(<PosedBadge store={store} />);
    expect(screen.queryByTestId('motion-posed')).not.toBeNull();
  });
});
