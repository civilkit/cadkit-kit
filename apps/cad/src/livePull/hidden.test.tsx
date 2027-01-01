// The face drag is held back: it told a user a false limit on some quick drags. Nothing may switch it on, not even a saved setting.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import { WORKSPACE_PRESETS } from '@kit/store';
import { SettingsDialog } from '../SettingsDialog';
import { t } from '../i18n';
import { livePullOn } from './state';

afterEach(() => { cleanup(); localStorage.clear(); });

describe('face drag held back', () => {
  it('is off, also where an earlier setting had it on', () => {
    expect(livePullOn({ handles: true })).toBe(false);
    expect(livePullOn({ handles: true, livePull: true })).toBe(false);
  });
  it('Settings offers neither the pull nor its frame counter', () => {
    render(<SettingsDialog workspace={WORKSPACE_PRESETS.plasticity} onChange={() => {}} onPreset={() => {}} onClose={() => {}} />);
    for (const tab of screen.queryAllByRole('tab')) {
      fireEvent.click(tab);
      expect(screen.queryByText(t('settings.livePull'))).toBeNull();
      expect(screen.queryByText(t('settings.frameMeter'))).toBeNull();
    }
  });
});
