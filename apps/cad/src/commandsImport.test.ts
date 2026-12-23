// The command list is read by tests, the key sheet and tools with no window: loading it must not start the app (appContext boots a kernel worker).
import { describe, expect, it, vi } from 'vitest';

vi.mock('./appContext', () => { throw new Error('the command list loaded the app context'); });

describe('loading the command list', () => {
  it('does not load the app', async () => {
    await expect(import('./commands')).resolves.toHaveProperty('buildCommands');
  });
});
