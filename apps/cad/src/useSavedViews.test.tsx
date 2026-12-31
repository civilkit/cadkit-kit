// A part that takes a moment to rebuild must not save "the view it was left in" before anything has been framed: that stored view is put back when the load
// ends and leaves the screen blank.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/preact';
import { useSavedViews, type SavedViewsDeps } from './useSavedViews';
import { app, controller } from './appContext';

// the real appContext starts the kernel in a worker; the hook only needs these four
vi.mock('./appContext', () => ({
  app: { viewport: null }, controller: { document: () => null }, analysisStore: {}, shaderStore: { body: { value: 'standard' }, sky: { value: 'none' }, baseLook: () => null },
  lookStore: { look: { value: {} } }, store: { display: { value: {} } }, base: '',
}));
import { loadViewState } from './viewPersist';

const camera = { pos: [60, 50, 60], target: [0, 0, 0], zoom: 1, ortho: false };
function remember(awaitingFit: boolean, name: string): void {
  vi.spyOn(controller, 'document').mockReturnValue({ name } as never);
  app.viewport = { awaitingFit, cameraState: () => camera, getUpAxis: () => 'z', onFrame: () => () => {} } as never;
  let save = (): void => {};
  function Host() { save = useSavedViews({ commands: [], late: {}, sketching: null } as unknown as SavedViewsDeps).rememberCurrentView; return null; }
  render(<Host />);
  save();
}

afterEach(() => { vi.restoreAllMocks(); app.viewport = null as never; });

describe('remembering the current view', () => {
  it('keeps nothing while the document has not been framed yet', () => {
    remember(true, 'unframed part');
    expect(loadViewState('unframed part')).toBeNull();
  });
  it('keeps the view once it has been framed', () => {
    remember(false, 'framed part');
    expect(loadViewState('framed part')?.camera).toEqual(camera);
  });
});
