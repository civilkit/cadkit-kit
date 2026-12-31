// Rendering properties: the left-panel form for Photo preview (samples, exposure, environment light, backdrop blur, floor shadow,
// environment). The state lives in photoSettings.ts; PhotoPreview.tsx draws the overlay with these settings. Shown as the "Render"
// left tab and opened automatically when Photo preview starts from the ribbon.
import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { Button, CheckField, EditorSection, Note, NumField, SegField, SelectField, SliderField } from '@kit/ui';
import { CLIP_FORMATS, type ClipFormat } from '../motion/exportClip';
import { lookStore } from '../appContext';
import { LookEditor } from '../BodiesPanel';
import type { BodyRow } from '../bodies';
import type { LibraryControls } from '../SurfaceControls';
import { copiedLook, identicalRows, type LookPatch } from './partLook';
import { t } from '../i18n';
import { useSignals } from '../useSignals';
import { PHOTO_DEFAULTS, PHOTO_SPP, STUDIO_MIN_BLUR, ownEnv, photoPart, photoPreviewOn, photoSettings, resetPhotoSettings, setPhotoPreview, setPhotoSettings, videoProgress, videoRequest, type PhotoEnv, type PhotoSpp, type VideoRequest } from './photoSettings';
import { ENV_ACCEPT, GROUNDS, envBlob, type Ground } from './ground';
import { DARK_PRESET, parseLook, type RenderLook } from './renderLook';
import './render.css';

const sppText: Record<PhotoSpp, string> = { 8: 'photo.spp.fast', 16: 'photo.spp.standard', 32: 'photo.spp.high' };
const ev = (v: number): string => t('rprops.ev', { value: `${v > 0 ? '+' : ''}${v.toFixed(1)}` });
const pct = (v: number): string => t('rprops.percent', { value: Math.round(v * 100) });

/** The model's bodies, so that a part clicked in the preview can be given its own look here. */
export interface RenderParts {
  rows: BodyRow[];
  /** face areas, to find the identical parts (asked only once a part is picked) */
  areas(): ReadonlyMap<string, number>;
  onLook(keys: string[], patch: LookPatch): void;
  library?: LibraryControls;
}

/** The clicked part: its look, and the switch that gives the look to every part of the same shape. */
function PartSection(p: { parts: RenderParts }): JSX.Element {
  const [all, setAll] = useState<string | null>(null);   // the part "all identical" was ticked for: another click starts unticked
  const key = photoPart.value;
  const row = p.parts.rows.find((r) => r.key === key);
  if (!row) return <p class="rprops-note" data-testid="rprops-part-hint">{t('rprops.part.hint')}</p>;
  const same = identicalRows(p.parts.rows, row.key, p.parts.areas()).map((r) => r.key);
  const together = all === row.key;
  return (
    <div class="rprops-part" data-testid="rprops-part">
      <div class="rprops-sec-head">
        <span class="rprops-sec-title">{row.name}</span>
        <Button kind="ghost" testid="rprops-part-done" onClick={() => { photoPart.value = null; }}>{t('rprops.part.done')}</Button>
      </div>
      {same.length > 1 ? <CheckField name="allIdentical" label={t('rprops.part.all', { n: same.length })} value={together} onChange={(v) => {
        setAll(v ? row.key : null);
        // a part with no look of its own must not wipe the looks the others have
        if (v && Object.keys(row.look).length) p.parts.onLook(same, copiedLook(row.look));
      }} /> : null}
      <LookEditor row={row} onLook={(patch) => p.parts.onLook(together ? same : [row.key], patch)} {...(p.parts.library ? { library: p.parts.library } : {})} />
    </div>
  );
}

/** A path-traced turntable or motion video of the view. */
function VideoSection(p: { hasStudy: boolean }): JSX.Element {
  const [o, setO] = useState<VideoRequest>({ source: 'turntable', seconds: 6, fps: 12, long: 1280, format: 'webm' });
  const source = p.hasStudy ? o.source : 'turntable';
  const busy = videoRequest.value !== null, at = videoProgress.value;
  return (
    <EditorSection id="render.video" title={t('rprops.video')} help={t('rprops.video.help')} defaultClosed>
      <SegField name="video-source" value={source} choices={['turntable', 'motion'] as const} text={(c) => t(`rprops.video.${c}`)}
        disabled={(c) => (c === 'motion' && !p.hasStudy ? t('rprops.video.noStudy') : null)} onChange={(v) => setO({ ...o, source: v })} />
      {source === 'turntable' ? <NumField name="video-seconds" label={t('rprops.video.length')} unit="s" value={o.seconds} min={1} max={60} onChange={(v) => { if (typeof v === 'number' && v > 0) setO({ ...o, seconds: Math.min(60, v) }); }} /> : null}
      <SelectField name="video-fps" label={t('rprops.video.fps')} value={String(o.fps)} options={[['12', '12'], ['24', '24']]} onChange={(v) => setO({ ...o, fps: v === '24' ? 24 : 12 })} />
      <SelectField name="video-size" label={t('rprops.video.size')} value={String(o.long)} options={[['1280', '1280 px'], ['1920', '1920 px']]} onChange={(v) => setO({ ...o, long: v === '1920' ? 1920 : 1280 })} />
      <SelectField name="video-format" label={t('rprops.video.format')} value={o.format} options={CLIP_FORMATS.map((f) => [f, t(`motion.clip.fmt.${f}`)])} onChange={(v) => setO({ ...o, format: v as ClipFormat })} />
      {busy ? (
        <>
          <Note id="video-progress">{at ? t(`rprops.video.${at.phase}`, { n: Math.min(at.of, at.done + 1), of: at.of }) : t('photo.working')}</Note>
          <Button act="cancel-video" onClick={() => { videoRequest.value = null; }}>{t('rprops.video.cancel')}</Button>
        </>
      ) : <Button kind="primary" act="render-video" onClick={() => { videoRequest.value = { ...o, source }; }}>{t('rprops.video.go')}</Button>}
    </EditorSection>
  );
}

/** Light the preview with an HDRI file of the user's (it stays in this session only). */
function loadEnv(file: File): void {
  let blob: Blob;
  try { blob = envBlob(file); } catch { return; }   // the picker only offers .hdr and .exr
  if (ownEnv.value) URL.revokeObjectURL(ownEnv.value.url);
  ownEnv.value = { name: file.name, url: URL.createObjectURL(blob) };
  setPhotoSettings({ env: 'file', backdropBlur: 0 });
}

function LoadHdri(): JSX.Element {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button act="load-hdri" title={t('rprops.env.loadTip')} onClick={() => picker.current?.click()}>{t('rprops.env.load')}</Button>
      <input ref={picker} type="file" hidden data-testid="rprops-hdri-file" accept={ENV_ACCEPT} onChange={(e) => {
        const input = e.currentTarget as HTMLInputElement, file = input.files?.[0];
        if (file) loadEnv(file);
        input.value = '';   // the same file can be picked again
      }} />
    </>
  );
}

/** The "Rendering properties" panel body (left tab Render). */
export function RenderPanel(props: { parts?: RenderParts; hasStudy?: boolean }): JSX.Element {
  useSignals(() => { photoPreviewOn.value; photoSettings.value; photoPart.value; videoRequest.value; videoProgress.value; ownEnv.value; lookStore.look.value; });
  const own = ownEnv.value;
  const on = photoPreviewOn.value, s = photoSettings.value;
  const env = lookStore.look.value.environment ?? null;
  const pickLook = (v: RenderLook): void => {
    if (v === 'dark') setPhotoSettings({ ...DARK_PRESET, look: 'dark', env: 'studio' });
    else setPhotoSettings({ exposureEv: PHOTO_DEFAULTS.exposureEv, envIntensity: PHOTO_DEFAULTS.envIntensity, backdropBlur: PHOTO_DEFAULTS.backdropBlur, ground: PHOTO_DEFAULTS.ground, env: PHOTO_DEFAULTS.env, look: 'studio' });
  };
  return (
    <div class="rprops" data-testid="render-panel">
      <div class="rprops-head">
        <span class="rprops-title">{t('rprops.title')}</span>
        <Button kind="ghost" testid="rprops-reset" onClick={() => resetPhotoSettings()}>{t('rprops.reset')}</Button>
      </div>
      <div class="rprops-sec-head">
        <span class="rprops-sec-title">{t('photo.panel.title')}</span>
        {on
          ? <Button testid="rprops-stop" onClick={() => setPhotoPreview(false)}>{t('photo.close')}</Button>
          : <Button kind="primary" testid="rprops-start" onClick={() => setPhotoPreview(true)}>{t('photo.start')}</Button>}
      </div>
      {on ? null : <p class="rprops-note">{t('photo.panel.off')}</p>}
      {on && props.parts ? <PartSection parts={props.parts} /> : null}
      <SelectField name="look" testid="rprops-look" label={t('rprops.look')} title={t('rprops.lookTip')} value={s.look}
        options={[['studio', t('rprops.look.studio')], ['dark', t('rprops.look.dark')]]} onChange={(v) => pickLook(parseLook(v))} />
      <SelectField name="spp" testid="rprops-spp" label={t('photo.quality')} value={String(s.spp)} options={PHOTO_SPP.map((n) => [String(n), t(sppText[n])])} onChange={(v) => setPhotoSettings({ spp: Number(v) as PhotoSpp })} />
      <SelectField name="resolution" testid="rprops-resolution" label={t('rprops.resolution')} title={t('rprops.resolutionTip')} value={s.resolution}
        options={[['display', t('rprops.resolution.display')], ['fast', t('rprops.resolution.fast')]]} onChange={(v) => setPhotoSettings({ resolution: v === 'fast' ? 'fast' : 'display' })} />
      <SliderField name="exposure" testid="rprops-exposure" textId="rprops-exposure-val" label={t('rprops.exposure')} min={-2} max={2} step={0.1} value={s.exposureEv} text={ev(s.exposureEv)} onInput={(v) => setPhotoSettings({ exposureEv: v })} />
      <SliderField name="envIntensity" testid="rprops-env-intensity" textId="rprops-env-val" label={t('rprops.envIntensity')} min={0.2} max={2} step={0.05} value={s.envIntensity} text={pct(s.envIntensity)} onInput={(v) => setPhotoSettings({ envIntensity: v })} />
      <SliderField name="backdropBlur" testid="rprops-blur" textId="rprops-blur-val" label={t('rprops.backdropBlur')} title={s.env === 'studio' && s.look === 'studio' ? t('rprops.backdropBlurTip') : undefined}
        min={s.env === 'studio' && s.look === 'studio' ? STUDIO_MIN_BLUR : 0} max={1} step={0.05} value={s.backdropBlur} text={pct(s.backdropBlur)} onInput={(v) => setPhotoSettings({ backdropBlur: v })} />
      <SelectField name="ground" testid="rprops-ground" label={t('rprops.ground')} value={s.ground} options={GROUNDS.map((g) => [g, t(`rprops.ground.${g}`)])} onChange={(v) => {
        const ground = v as Ground;
        setPhotoSettings({ ground, ...(ground === 'hdri' ? { backdropBlur: 0 } : {}) });   // a blurred floor is no floor (the studio keeps its least blur)
      }} />
      <CheckField name="dof" testid="rprops-dof" label={t('rprops.dof')} value={s.dof} onChange={(v) => setPhotoSettings({ dof: v })} />
      {s.dof ? (
        <>
          <SliderField name="dofBlur" testid="rprops-dof-blur" textId="rprops-dof-val" label={t('rprops.dofBlur')} min={0.01} max={0.2} step={0.01} value={s.dofBlur} text={pct(s.dofBlur)} onInput={(v) => setPhotoSettings({ dofBlur: v })} />
          <Note>{t('rprops.dofTip')}</Note>
        </>
      ) : null}
      {s.look === 'dark' ? null : (
        <SelectField name="environment" testid="rprops-env" label={t('rprops.environment')} value={s.env} onChange={(v) => setPhotoSettings({ env: v as PhotoEnv })}
          options={[['studio', t('rprops.env.studio')],
            env ? ['scene', t('rprops.env.scene', { name: env.name ?? env.id })] : ['scene', t('rprops.env.none'), t('rprops.env.none')],
            ...(own ? [['file', t('rprops.env.file', { name: own.name })] as [string, string]] : [])]} />
      )}
      {s.look === 'dark' ? null : <LoadHdri />}
      {on ? <VideoSection hasStudy={!!props.hasStudy} /> : null}
      <p class="rprops-note">{t('rprops.adjustNote')}</p>
    </div>
  );
}
