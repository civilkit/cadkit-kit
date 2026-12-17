// Rendering properties: the left-panel form for Photo preview (samples, exposure, environment light, backdrop blur, floor shadow,
// environment). The state lives in photoSettings.ts; PhotoPreview.tsx draws the overlay with these settings. Shown as the "Render"
// left tab and opened automatically when Photo preview starts from the ribbon.
import type { JSX } from 'preact';
import { lookStore } from '../appContext';
import { t } from '../i18n';
import { useSignals } from '../useSignals';
import { PHOTO_DEFAULTS, PHOTO_SPP, STUDIO_MIN_BLUR, photoPreviewOn, photoSettings, resetPhotoSettings, setPhotoPreview, setPhotoSettings, type PhotoSpp } from './photoSettings';
import { DARK_PRESET, parseLook, type RenderLook } from './renderLook';
import './render.css';

const sppText: Record<PhotoSpp, string> = { 8: 'photo.spp.fast', 16: 'photo.spp.standard', 32: 'photo.spp.high' };
const ev = (v: number): string => t('rprops.ev', { value: `${v > 0 ? '+' : ''}${v.toFixed(1)}` });
const pct = (v: number): string => t('rprops.percent', { value: Math.round(v * 100) });

/** The "Rendering properties" panel body (left tab Render). */
export function RenderPanel(): JSX.Element {
  useSignals(() => { photoPreviewOn.value; photoSettings.value; lookStore.look.value; });
  const on = photoPreviewOn.value, s = photoSettings.value;
  const env = lookStore.look.value.environment ?? null;
  const pickLook = (v: RenderLook): void => {
    if (v === 'dark') setPhotoSettings({ ...DARK_PRESET, look: 'dark', env: 'studio' });
    else setPhotoSettings({ exposureEv: PHOTO_DEFAULTS.exposureEv, envIntensity: PHOTO_DEFAULTS.envIntensity, backdropBlur: PHOTO_DEFAULTS.backdropBlur, floorShadow: PHOTO_DEFAULTS.floorShadow, env: PHOTO_DEFAULTS.env, look: 'studio' });
  };
  return (
    <div class="rprops" data-testid="render-panel">
      <div class="rprops-head">
        <span class="rprops-title">{t('rprops.title')}</span>
        <button type="button" class="rprops-btn" data-testid="rprops-reset" onClick={() => resetPhotoSettings()}>{t('rprops.reset')}</button>
      </div>
      <div class="rprops-sec-head">
        <span class="rprops-sec-title">{t('photo.panel.title')}</span>
        {on
          ? <button type="button" class="rprops-btn" data-testid="rprops-stop" onClick={() => setPhotoPreview(false)}>{t('photo.close')}</button>
          : <button type="button" class="rprops-btn ok" data-testid="rprops-start" onClick={() => setPhotoPreview(true)}>{t('photo.start')}</button>}
      </div>
      {on ? null : <p class="rprops-note">{t('photo.panel.off')}</p>}
      <label class="rprops-row" title={t('rprops.lookTip')}>
        <span>{t('rprops.look')}</span>
        <select data-testid="rprops-look" aria-label={t('rprops.look')} value={s.look} onChange={(e) => pickLook(parseLook((e.currentTarget as HTMLSelectElement).value))}>
          <option value="studio">{t('rprops.look.studio')}</option>
          <option value="dark">{t('rprops.look.dark')}</option>
        </select>
      </label>
      <label class="rprops-row">
        <span>{t('photo.quality')}</span>
        <select data-testid="rprops-spp" aria-label={t('photo.quality')} value={String(s.spp)} onChange={(e) => setPhotoSettings({ spp: Number((e.currentTarget as HTMLSelectElement).value) as PhotoSpp })}>
          {PHOTO_SPP.map((n) => <option key={n} value={String(n)}>{t(sppText[n])}</option>)}
        </select>
      </label>
      <label class="rprops-row" title={t('rprops.resolutionTip')}>
        <span>{t('rprops.resolution')}</span>
        <select data-testid="rprops-resolution" aria-label={t('rprops.resolution')} value={s.resolution} onChange={(e) => setPhotoSettings({ resolution: (e.currentTarget as HTMLSelectElement).value === 'fast' ? 'fast' : 'display' })}>
          <option value="display">{t('rprops.resolution.display')}</option>
          <option value="fast">{t('rprops.resolution.fast')}</option>
        </select>
      </label>
      <label class="rprops-range">
        <span>{t('rprops.exposure')}</span><em data-testid="rprops-exposure-val">{ev(s.exposureEv)}</em>
        <input type="range" data-testid="rprops-exposure" aria-label={t('rprops.exposure')} min={-2} max={2} step={0.1} value={String(s.exposureEv)} onInput={(e) => setPhotoSettings({ exposureEv: Number((e.currentTarget as HTMLInputElement).value) })} />
      </label>
      <label class="rprops-range">
        <span>{t('rprops.envIntensity')}</span><em data-testid="rprops-env-val">{pct(s.envIntensity)}</em>
        <input type="range" data-testid="rprops-env-intensity" aria-label={t('rprops.envIntensity')} min={0.2} max={2} step={0.05} value={String(s.envIntensity)} onInput={(e) => setPhotoSettings({ envIntensity: Number((e.currentTarget as HTMLInputElement).value) })} />
      </label>
      <label class="rprops-range" title={s.env === 'studio' && s.look === 'studio' ? t('rprops.backdropBlurTip') : undefined}>
        <span>{t('rprops.backdropBlur')}</span><em data-testid="rprops-blur-val">{pct(s.backdropBlur)}</em>
        <input type="range" data-testid="rprops-blur" aria-label={t('rprops.backdropBlur')} min={s.env === 'studio' && s.look === 'studio' ? STUDIO_MIN_BLUR : 0} max={1} step={0.05} value={String(s.backdropBlur)} onInput={(e) => setPhotoSettings({ backdropBlur: Number((e.currentTarget as HTMLInputElement).value) })} />
      </label>
      <label class="rprops-check">
        <input type="checkbox" data-testid="rprops-floor" checked={s.floorShadow} onChange={(e) => setPhotoSettings({ floorShadow: (e.currentTarget as HTMLInputElement).checked })} />
        <span>{t('rprops.floorShadow')}</span>
      </label>
      {s.look === 'dark' ? null : (
        <label class="rprops-row">
          <span>{t('rprops.environment')}</span>
          <select data-testid="rprops-env" aria-label={t('rprops.environment')} value={s.env} onChange={(e) => setPhotoSettings({ env: (e.currentTarget as HTMLSelectElement).value === 'scene' ? 'scene' : 'studio' })}>
            <option value="studio">{t('rprops.env.studio')}</option>
            <option value="scene" disabled={!env}>{env ? t('rprops.env.scene', { name: env.name ?? env.id }) : t('rprops.env.none')}</option>
          </select>
        </label>
      )}
      <p class="rprops-note">{t('rprops.adjustNote')}</p>
    </div>
  );
}
