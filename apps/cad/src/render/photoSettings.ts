// State and persisted settings of Photo preview (render/PhotoPreview.tsx draws the overlay, render/RenderPanel.tsx the left
// "Rendering properties" panel). Kept apart from both components so either can read and change it.
import { signal } from '@preact/signals-core';
import { parseLook, type RenderLook } from './renderLook';

export const PHOTO_SPP = [8, 16, 32] as const;
export type PhotoSpp = (typeof PHOTO_SPP)[number];
/** The studio HDRI bundled with the app, or the scene's environment (Display > Appearance) when one is set. */
export type PhotoEnv = 'studio' | 'scene';
/** How many pixels the preview traces: the screen's own pixels (sharp text on a HiDPI display), or a fast cap of 2400 px. */
export type PhotoResolution = 'display' | 'fast';

export interface PhotoSettings {
  /** Samples per pixel the preview accumulates to. */
  spp: PhotoSpp;
  /** Exposure in stops (-2..+2); the renderer gets the multiplier 2^ev. */
  exposureEv: number;
  /** Strength of the environment light, 0.2..2. */
  envIntensity: number;
  /** Blur of the backdrop, 0..1 (lighting and reflections stay sharp). The built-in studio keeps at least 0.4: below that
   *  the raw studio HDRI shows (dark at its edges), not a soft backdrop. */
  backdropBlur: number;
  /** Shadow-catching floor under the part. */
  floorShadow: boolean;
  /** Studio light, or the scene's environment when Display > Appearance has one. */
  env: PhotoEnv;
  /** Trace at the screen's pixels (sharp) or at the fast 2400 px cap. */
  resolution: PhotoResolution;
  /** Studio look (the part as the viewport draws it) or Dark studio (the part's own colours on a dark studio backdrop with soft lights). */
  look: RenderLook;
}

export const PHOTO_DEFAULTS: PhotoSettings = { spp: 16, exposureEv: 0, envIntensity: 1, backdropBlur: 0.6, floorShadow: true, env: 'studio', resolution: 'display', look: 'studio' };
/** Most pixels a Display-resolution preview traces at (about 4000 x 2250): a 5K screen's 5120 x 2880 would be slower and heavier still. */
export const MAX_PREVIEW_PIXELS = 9_000_000;
/** The factor from the viewport's CSS pixels to the preview's traced pixels. Display follows the device pixel ratio (up to 2); Fast
 *  caps the long side at 2400 px. */
export function previewScale(cw: number, ch: number, mode: PhotoResolution, dpr: number): number {
  const ratio = Math.min(2, dpr || 1);
  const w = Math.max(1, cw), h = Math.max(1, ch);
  return mode === 'fast' ? Math.min(ratio, 2400 / Math.max(w, h)) : Math.min(ratio, Math.sqrt(MAX_PREVIEW_PIXELS / (w * h)));
}
const KEY = 'cad.photo.settings';
const OLD_SPP_KEY = 'cad.photo.spp';   // early builds kept only the sample count here

const clamp = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const r2 = (v: number): number => Math.round(v * 100) / 100;

/** The least backdrop blur the built-in studio is shown with: sharper than this shows the raw studio HDRI, which is dark. */
export const STUDIO_MIN_BLUR = 0.4;

/** Keep only valid settings (a stale or hand-edited value never breaks the preview); a missing sample count uses `fallbackSpp`. */
export function sanitizePhotoSettings(raw: unknown, fallbackSpp: PhotoSpp = PHOTO_DEFAULTS.spp): PhotoSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const spp = (PHOTO_SPP as readonly unknown[]).includes(r.spp) ? (r.spp as PhotoSpp) : fallbackSpp;
  const env: PhotoEnv = r.env === 'scene' ? 'scene' : 'studio';
  const look: RenderLook = parseLook(r.look);
  const blur = r2(clamp(r.backdropBlur, 0, 1, PHOTO_DEFAULTS.backdropBlur));
  return {
    spp,
    exposureEv: r2(clamp(r.exposureEv, -2, 2, PHOTO_DEFAULTS.exposureEv)),
    envIntensity: r2(clamp(r.envIntensity, 0.2, 2, PHOTO_DEFAULTS.envIntensity)),
    backdropBlur: env === 'studio' && look === 'studio' ? Math.max(STUDIO_MIN_BLUR, blur) : blur,
    floorShadow: typeof r.floorShadow === 'boolean' ? r.floorShadow : PHOTO_DEFAULTS.floorShadow,
    env,
    resolution: r.resolution === 'fast' ? 'fast' : 'display',
    look,
  };
}

function load(): PhotoSettings {
  try {
    const old = Number(localStorage.getItem(OLD_SPP_KEY));
    const fallback = (PHOTO_SPP as readonly number[]).includes(old) ? (old as PhotoSpp) : PHOTO_DEFAULTS.spp;
    return sanitizePhotoSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'), fallback);
  } catch { return PHOTO_DEFAULTS; }
}

/** Whether Photo preview is on (the View ribbon command reads it; moving the viewport sets it back to false). */
export const photoPreviewOn = signal(false);
/** The preview's look settings (persisted). */
export const photoSettings = signal<PhotoSettings>(load());

export function setPhotoPreview(on: boolean): void { photoPreviewOn.value = on; }
export function togglePhotoPreview(): void { photoPreviewOn.value = !photoPreviewOn.value; }
export function setPhotoSettings(patch: Partial<PhotoSettings>): void {
  const next = sanitizePhotoSettings({ ...photoSettings.value, ...patch });
  photoSettings.value = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); localStorage.removeItem(OLD_SPP_KEY); } catch { /* private window */ }
}
export function resetPhotoSettings(): void { setPhotoSettings(PHOTO_DEFAULTS); }
