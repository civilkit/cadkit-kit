// Surface controls of the Display popover: roughness, metalness and clearcoat of the part's material, and (for woods, or when switched on)
// the procedural grain: ring spacing, contrast, tone and direction. Each change is a patch of the appearance's `pbr` / `look`; a value
// not touched is not stored, so a later change of material still brings its own values.
import { Button, CheckField, SliderField } from '@kit/ui';
import { ContextMenu } from './ContextMenu';
import type { JSX } from 'preact';
import { DEFAULT_RELIEF, materialParams, type Appearance, type PbrParams, type ProceduralLook, type SurfaceTexture } from '@kit/viewport';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from './i18n';
import { POLY, type HdriAsset, type TextureAsset } from './onlineLibrary';
import { textAttrs } from '@kit/ui';
import type { MapKind, OwnTextureControls, OwnTextureItem } from './ownTextures';

const pct = (v: number): number => Math.round(v * 100);
export const GRAIN_DEFAULTS = { scale: 4, contrast: 0.5, tone: '#3a2616' } as const;

/** The appearance patch for one PBR slider: the value merged into the existing overrides. */
export function pbrPatch(a: Appearance, key: keyof PbrParams, value: number): Partial<Appearance> {
  const next: PbrParams = { ...(a.pbr ?? {}), [key]: value };
  return { pbr: next };
}
/** The patch for one grain field; switching the grain on starts from the wood defaults (or what was set before), off keeps the settings
 *  and marks the grain off, so the grain a wood material brings does not show through. */
type GrainChange = Partial<ProceduralLook>;
export function grainPatch(a: Appearance, change: GrainChange | null): Partial<Appearance> {
  const { off: _off, ...rest } = a.look ?? { kind: 'wood' as const };
  if (change === null) return { look: { ...rest, kind: 'wood', off: true } };
  return { look: { ...rest, kind: 'wood', ...change } };
}

/** What the texture picker needs from the online library (see onlineRuntime.ts). */
export interface LibraryControls { enabled: boolean; onEnable(): void; list(): Promise<TextureAsset[]>; /** the HDRI environments, when the library has them */ listHdris?(): Promise<HdriAsset[]>; /** the user's own pictures, kept in the part */ own?: OwnTextureControls }

const mapLabel: Record<MapKind, [name: string, remove: string]> = { normal: ['surface.texture.normalMap', 'surface.texture.removeNormal'], rough: ['surface.texture.roughMap', 'surface.texture.removeRough'] };

/** The row menu of one of the user's own pictures: what acts on the file, kept apart from taking the texture off the body. */
function TextureMenu(p: { onDelete(): void }): JSX.Element {
  const [open, setOpen] = useState(false);
  const was = useRef(false);   // the menu closes on the press that lands on its own button: that click must not open it again
  return (
    <span class="tex-menu" onPointerDown={() => { was.current = open; }}>
      <Button kind="ghost" icon="more" label={t('surface.texture.more')} expanded={open} act="texture-more" onClick={() => { setOpen(!was.current); was.current = false; }} />
      {open ? <ContextMenu x={0} y={0} items={[{ id: 'delete', label: t('surface.texture.delete'), enabled: true }]} onRun={() => { setOpen(false); p.onDelete(); }} onClose={() => setOpen(false)} /> : null}
    </span>
  );
}

/** The texture in use: its picture and name, its maps (own pictures), and how it is laid on. */
function TextureBlock(p: { tx: SurfaceTexture; onAppearance(patch: Partial<Appearance>): void; library: LibraryControls; open: boolean; onChoose(): void }): JSX.Element {
  const { tx } = p;
  const own = tx.source === 'file' ? p.library.own : undefined;
  const item: OwnTextureItem | undefined = own?.list().find((x) => x.id === tx.id);
  // a library picture is on the internet: nothing is fetched until online libraries are allowed
  const thumb = tx.source === 'file' ? item?.thumb : p.library.enabled ? POLY.thumb(tx.id) : undefined;
  const set = (patch: Partial<SurfaceTexture>): void => p.onAppearance({ texture: { ...tx, ...patch } });
  const scale = tx.scale ?? 400, relief = tx.relief ?? DEFAULT_RELIEF;
  const mapRow = (kind: MapKind): JSX.Element => {
    const m = item?.[kind], [name, remove] = mapLabel[kind];
    return (
      <div class="tex-row tex-maprow" data-path={'texture-' + kind} title={kind === 'normal' ? t('surface.texture.addNormalTip') : undefined}>
        <span class="tex-label">{t(name)}</span>
        {m
          ? <span class="tex-ctl"><img class="tex-thumb small" src={`data:${m.mime};base64,${m.data}`} alt="" /><Button kind="ghost" icon="close" label={t(remove)} onClick={() => own!.removeMap(tx.id, kind)} /></span>
          : <span class="tex-ctl"><Button icon="plus" act="add-map" onClick={() => void own!.addMap(tx.id, kind)}>{t('surface.texture.add')}</Button></span>}
      </div>
    );
  };
  return (
    <div class="tex-block" role="group" aria-label={t('surface.texture.title')} data-testid="texture-block">
      <div class="tex-row tex-main">
        {thumb ? <img class="tex-thumb" src={thumb} alt="" /> : <span class="tex-thumb" aria-hidden="true" />}
        <span class="tex-name" title={tx.name ?? tx.id}>{tx.name ?? tx.id}</span>
        <Button expanded={p.open} act="texture-change" onClick={p.onChoose}>{t('surface.texture.change')}</Button>
        <Button kind="ghost" icon="close" label={t('surface.texture.remove')} act="texture-remove" onClick={() => p.onAppearance({ texture: undefined })} />
        {own ? <TextureMenu onDelete={() => { own.remove(tx.id); p.onAppearance({ texture: undefined }); }} /> : null}
      </div>
      <div class="tb-note" data-testid="texture-credit">
        {tx.source === 'file' ? t('surface.texture.inFile')
          : <>{t('surface.texture.credit', { author: tx.author ?? 'Poly Haven' })} <a href={POLY.page(tx.id)} target="_blank" rel="noopener noreferrer">{'polyhaven.com'}</a></>}
      </div>
      {own ? <>{mapRow('normal')}{mapRow('rough')}</> : null}
      <SliderField name="texture-size" label={t('surface.texture.size')} min={50} max={2000} step={10} value={scale} text={`${scale} mm`} onInput={(v) => set({ scale: v })} />
      <SliderField name="relief" label={t('surface.texture.relief')} min={0} max={1} step={0.01} value={relief} text={`${pct(relief)}%`} onInput={(v) => set({ relief: v })} />
      <CheckField name="detile" label={t('surface.texture.detile')} value={!!tx.detile} onChange={(v) => set({ detile: v || undefined })} />
    </div>
  );
}

export function TexturePicker(p: { appearance: Appearance; onAppearance(patch: Partial<Appearance>): void; library: LibraryControls }): JSX.Element {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<TextureAsset[] | null>(null);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState('');
  const tx = p.appearance.texture;
  useEffect(() => {
    if (!open || !p.library.enabled) return;
    let live = true; setErr(false);
    p.library.list().then((l) => { if (live) setItems(l); }, () => { if (live) setErr(true); });
    return () => { live = false; };
  }, [open, p.library.enabled]);
  const own = p.library.own;
  const pickOwn = (id: string, name: string): void => p.onAppearance({ texture: { source: 'file', id, name, scale: tx?.id === id ? tx.scale ?? 400 : 400 } });
  const shown = (items ?? []).filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div class="texture-picker" data-testid="texture-picker">
      {tx
        ? <TextureBlock tx={tx} onAppearance={p.onAppearance} library={p.library} open={open} onChoose={() => setOpen(!open)} />
        : <Button block expanded={open} act="texture-change" onClick={() => setOpen(!open)}>{t('surface.texture.choose')}</Button>}
      {open ? (
        <div class="tex-pop" role="group" aria-label={t('surface.texture.title')}>
          {own ? (
            <>
              <Button block onClick={() => void own.add().then((x) => { if (x) p.onAppearance({ texture: x }); })}>{t('surface.texture.own')}</Button>
              <div class="tex-grid" role="listbox" aria-label={t('surface.texture.own')}>
                {own.list().map((a) => (
                  <button key={a.id} type="button" role="option" aria-selected={tx?.id === a.id} class={'tex-item' + (tx?.id === a.id ? ' on' : '')} title={a.name} data-texture={a.id} onClick={() => pickOwn(a.id, a.name)}>
                    <img src={a.thumb} alt="" width={64} height={64} /><span>{a.name}</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {!p.library.enabled ? (
            <div data-testid="texture-off">
              <div class="tb-note">{t('surface.texture.off')}</div>
              <Button block onClick={p.library.onEnable}>{t('surface.texture.allow')}</Button>
            </div>
          ) : (
            <>
              <input {...textAttrs} type="search" enterKeyHint="search" class="mat-search" value={q} placeholder={t('surface.texture.search')} aria-label={t('surface.texture.search')} onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)} />
              {err ? <div class="tb-note" role="alert">{t('surface.texture.failed')}</div> : items === null ? <div class="tb-note">{t('surface.texture.loading')}</div> : null}
              <div class="tex-grid" role="listbox" aria-label={t('surface.texture.title')}>
                {shown.map((a) => (
                  <button key={a.id} type="button" role="option" aria-selected={tx?.id === a.id} class={'tex-item' + (tx?.id === a.id ? ' on' : '')} title={`${a.name}${a.authors.length ? ' / ' + a.authors.join(', ') : ''}`} data-texture={a.id}
                    onClick={() => p.onAppearance({ texture: { source: 'polyhaven', id: a.id, scale: a.scale, name: a.name, ...(a.authors.length ? { author: a.authors.join(', ') } : {}) } })}>
                    <img src={a.thumb} alt="" loading="lazy" width={64} height={64} /><span>{a.name}</span>
                  </button>
                ))}
              </div>
              <div class="tb-note">{t('surface.texture.licence')} <a href={POLY.license} target="_blank" rel="noopener noreferrer">{'polyhaven.com/license'}</a></div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function SurfaceControls(p: { appearance: Appearance; onAppearance(patch: Partial<Appearance>): void; library?: LibraryControls }): JSX.Element {
  const a = p.appearance;
  const base = materialParams(a.material);
  const rough = a.pbr?.roughness ?? base.roughness, metal = a.pbr?.metalness ?? base.metalness, coat = a.pbr?.clearcoat ?? 0;
  const g = a.look && !a.look.off ? a.look : undefined;
  const range = (id: string, label: string, v: number, min: number, max: number, step: number, set: (n: number) => void, text?: string): JSX.Element => (
    <label class="display-field">
      <span>{label}</span>
      <input type="range" id={id} aria-label={label} min={min} max={max} step={step} value={v} aria-valuetext={text ?? `${pct(v)}%`} onInput={(e) => set(Number((e.currentTarget as HTMLInputElement).value))} />
    </label>
  );
  const reset = (): void => p.onAppearance({ pbr: undefined, look: undefined, texture: undefined });
  return (
    <div class="surface-controls" role="group" aria-label={t('surface.title')} data-testid="surface-controls">
      {range('sc-rough', t('surface.roughness'), rough, 0, 1, 0.01, (n) => p.onAppearance(pbrPatch(a, 'roughness', n)))}
      {range('sc-metal', t('surface.metalness'), metal, 0, 1, 0.01, (n) => p.onAppearance(pbrPatch(a, 'metalness', n)))}
      {range('sc-coat', t('surface.clearcoat'), coat, 0, 1, 0.01, (n) => p.onAppearance(pbrPatch(a, 'clearcoat', n)))}
      <label class="display-row">
        <input type="checkbox" id="sc-grain" checked={!!g} onChange={(e) => p.onAppearance(grainPatch(a, (e.currentTarget as HTMLInputElement).checked ? {} : null))} />
        <span>{t('surface.grain')}</span>
      </label>
      {g ? (
        <div class="surface-grain" data-testid="grain-controls">
          {range('sc-scale', t('surface.grain.scale'), g.scale ?? GRAIN_DEFAULTS.scale, 0.5, 20, 0.5, (n) => p.onAppearance(grainPatch(a, { scale: n })), `${g.scale ?? GRAIN_DEFAULTS.scale} mm`)}
          {range('sc-contrast', t('surface.grain.contrast'), g.contrast ?? GRAIN_DEFAULTS.contrast, 0, 1, 0.01, (n) => p.onAppearance(grainPatch(a, { contrast: n })))}
          <label class="display-field">
            <span>{t('surface.grain.tone')}</span>
            <input type="color" id="sc-tone" aria-label={t('surface.grain.tone')} value={g.tone ?? GRAIN_DEFAULTS.tone} onInput={(e) => p.onAppearance(grainPatch(a, { tone: (e.currentTarget as HTMLInputElement).value }))} />
          </label>
          <label class="display-field">
            <span>{t('surface.grain.direction')}</span>
            <select id="sc-axis" aria-label={t('surface.grain.direction')} value={g.axis ?? ''} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; p.onAppearance(grainPatch(a, { axis: v === '' ? undefined : (v as 'x' | 'y' | 'z') })); }}>
              <option value="">{t('surface.grain.auto')}</option>
              {(['x', 'y', 'z'] as const).map((v) => <option key={v} value={v}>{v.toUpperCase()}</option>)}
            </select>
          </label>
        </div>
      ) : null}
      {p.library ? <TexturePicker appearance={a} onAppearance={p.onAppearance} library={p.library} /> : null}
      <button type="button" class="display-reset" disabled={!a.pbr && !a.look && !a.texture} onClick={reset}>{t('surface.reset')}</button>
    </div>
  );
}
