import { describe, expect, it } from 'vitest';
import { DARK_ENV_FILE, DARK_PRESET, RENDER_LOOKS, parseLook } from './renderLook';
import { PHOTO_DEFAULTS, sanitizePhotoSettings } from './photoSettings';
import { DEFAULT_RENDER_SETTINGS, sanitizeRenderSettings } from './renderScene';

describe('render looks', () => {
  it('Studio is the default; Dark studio has its own environment image and preset', () => {
    expect(RENDER_LOOKS).toEqual(['studio', 'dark']);
    expect(PHOTO_DEFAULTS.look).toBe('studio');
    expect(DEFAULT_RENDER_SETTINGS.look).toBe('studio');
    expect(DARK_ENV_FILE).toBe('rayzee/dark_studio_env.hdr');
    expect(DARK_PRESET).toEqual({ exposureEv: 0, envIntensity: 1, backdropBlur: 0.85, floorShadow: true });
  });

  it('a saved look of dark stays dark, the earlier clay value maps to dark, and anything else is studio', () => {
    expect(parseLook('dark')).toBe('dark');
    expect(parseLook('clay')).toBe('dark');
    expect(parseLook('studio')).toBe('studio');
    expect(parseLook('noir')).toBe('studio');
    expect(parseLook(undefined)).toBe('studio');
    // the stored settings of Photo preview and Render image both go through the same migration
    expect(sanitizePhotoSettings({ look: 'clay' }).look).toBe('dark');
    expect(sanitizePhotoSettings({ look: 'dark' }).look).toBe('dark');
    expect(sanitizeRenderSettings({ look: 'clay' }).look).toBe('dark');
    expect(sanitizeRenderSettings({ look: 'dark' }).look).toBe('dark');
    expect(sanitizeRenderSettings({ look: 'noir' }).look).toBe('studio');
  });

  it('Dark studio sets its backdrop blur without the studio minimum, and keeps the part as it is', () => {
    expect(sanitizePhotoSettings({ look: 'dark', backdropBlur: 0.2, env: 'studio' })).toMatchObject({ look: 'dark', backdropBlur: 0.2 });
    expect(sanitizeRenderSettings({ look: 'dark', floor: false })).toMatchObject({ look: 'dark', floor: false });
  });
});
