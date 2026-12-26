import { SurfaceControls, type LibraryControls } from './SurfaceControls';
import { EnvironmentPicker } from './EnvironmentPicker';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useViewportTap } from './useViewportTap';
import { Icon, Tip } from '@kit/ui';
import { FINISHES, finishParams } from '@kit/viewport';
import { FINISH_LABEL_KEY, SWATCH_DEFAULT, type BodyLookSpec } from './bodies';
import type { AppearanceTarget } from './appearanceTarget';
import { displayPanel } from './displayPanelState';
import { BODY_SHADERS, SKIES, type BodyShader, type SkyId } from './shaderPresets';
import type { ComponentChildren } from 'preact';
import type { DisplayLayer, Display } from '@kit/store';
import { DISPLAY_STYLES, LIGHT_PRESETS, BACKGROUND_MODES, MATERIAL_PRESETS, EDGE_WIDTHS, PALETTE, type DisplayStyle, type LightPreset, type BackgroundMode, type MaterialPreset, type EdgeWidth, type Appearance, type SceneEnvironment } from '@kit/viewport';
import type { AnalysisOptions } from '@kit/viewport';
import { AnalysisSection } from './AnalysisControls';
import { t } from './i18n';
import { safeStorage } from '@kit/platform';
import { SKETCH_SHOW_KEYS, type SketchShow } from './sketchPrefs';
import { DIM_DISPLAYS, type DimDisplay } from '@kit/sketch';

/** The look half of the popover: display style, appearance of the part, lighting and background (see look.ts). */
export interface LookControls {
  style: DisplayStyle; ghostOpacity: number; light: LightPreset; background: BackgroundMode;
  intensity: number; reflections: boolean; edgeWidth: EdgeWidth; silhouette: boolean;
  appearance: Appearance;
  /** the HDRI environment for the reflections (none: the built-in studio light) */
  environment?: SceneEnvironment;
  onEnvironment?(e: SceneEnvironment | undefined): void;
  /** the component an appearance change applies to (an assembly's selected component), if any */
  componentName?: string;
  onLook(patch: { style?: DisplayStyle; ghostOpacity?: number; light?: LightPreset; background?: BackgroundMode; intensity?: number; reflections?: boolean; edgeWidth?: EdgeWidth; silhouette?: boolean }): void;
  onAppearance(patch: Partial<Appearance>): void;
  /** the online texture library, when the app has one */
  library?: LibraryControls;
  /** What the Appearance section applies to: the selected bodies (count > 0) or the whole part; the writes for bodies go to the same data as the Bodies tab. */
  target?: AppearanceTarget;
  onBodyLook?(keys: string[], patch: Partial<Record<keyof BodyLookSpec, BodyLookSpec[keyof BodyLookSpec] | undefined>>): void;
  /** Body shader and sky (the shader commands' state) */
  shader?: { body: BodyShader; sky: SkyId | null; onBody(id: BodyShader): void; onSky(id: SkyId): void };
  /** Bodies that carry their own opacity under 100 percent, anywhere in the part (they stay see-through whatever the display style); onClear makes them all opaque. */
  seeThrough?: { count: number; onClear(): void };
  anyHidden: boolean;
  onShowAll(): void;
}

export const DISPLAY_LAYERS: DisplayLayer[] = ['edges', 'sketches', 'curves', 'planes', 'axes', 'grid', 'relations', 'dimensions', 'threads', 'tangent', 'issues'];

/** A button on the viewport that opens a small checklist of display layers. Hiding a layer never changes the document. */
export function DisplayMenu(p: { /** Perspective or parallel projection (Style tab). */ projection?: { ortho: boolean; onChange(ortho: boolean): void }; /** The ground grid's spacing in mm (0 = automatic, follows the zoom) and how to change it */ groundGrid?: { spacing: number; onSpacing(mm: number): void }; /** Shown right under the Display button (the Section chip), so the two can never sit on top of each other. */ children?: ComponentChildren; display: Display; onToggle(layer: DisplayLayer, on: boolean): void; /** Given only while a sketch is open: the sketch's own show toggles, so there is one Display menu. */ sketch?: { show: SketchShow; onToggle(key: keyof SketchShow, on: boolean): void; /** how many dimensions are drawn */ dimDisplay?: DimDisplay; onDimDisplay?(v: DimDisplay): void; /** the Line tool's typed angles make dimensions; right angles as a square */ typedAngleDims?: boolean; rightAngleSquare?: boolean; onFlag?(key: 'typedAngleDims' | 'rightAngleSquare', on: boolean): void }; look?: LookControls; analysis?: { opts: AnalysisOptions; onChange(patch: Partial<AnalysisOptions>): void } }) {
  const [open, setOpenState] = useState(displayPanel.peek());
  useEffect(() => displayPanel.subscribe((v) => setOpenState(v)), []);
  const setOpen = (f: boolean | ((o: boolean) => boolean)): void => { displayPanel.value = typeof f === 'function' ? f(displayPanel.peek()) : f; };
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<DisplayTab>(() => readTab());
  // Under the rail by default. When the window is too short for the tab to fit there, it moves up beside the cube instead (SPEC 3.3), so it never scrolls or runs off the screen.
  const [place, setPlace] = useState<'below' | 'beside'>('below');
  useLayoutEffect(() => {
    const el = pop.current, host = box.current;
    if (!open || !el || !host) return;
    const measure = (): void => {
      const was = el.getAttribute('data-place');
      el.setAttribute('data-place', 'below'); el.style.maxHeight = 'none';
      const natural = el.scrollHeight, room = host.clientHeight - el.offsetTop;
      el.style.maxHeight = ''; if (was) el.setAttribute('data-place', was);
      setPlace(natural > room + 1 && host.clientHeight > 0 ? 'beside' : 'below');
    };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(host);
    return () => ro?.disconnect();
  }, [open, tab]);
  const pickTab = (id: DisplayTab): void => { setTab(id); safeStorage.set(TAB_KEY, id); };
  // 1 to 5 switch tabs while the panel has the focus, Left and Right move along the bar
  const onPanelKey = (e: KeyboardEvent): void => {
    const el = e.target as HTMLElement;
    if (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'checkbox' && (el as HTMLInputElement).type !== 'range' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
    const n = Number(e.key);
    if (!e.altKey && !e.ctrlKey && !e.metaKey && n >= 1 && n <= DISPLAY_TABS.length) { e.preventDefault(); pickTab(DISPLAY_TABS[n - 1]); return; }
    if (el.getAttribute('role') === 'tab' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      const i = DISPLAY_TABS.indexOf(tab), next = DISPLAY_TABS[(i + (e.key === 'ArrowRight' ? 1 : DISPLAY_TABS.length - 1)) % DISPLAY_TABS.length];
      pickTab(next); setTimeout(() => (pop.current?.querySelector(`[data-tab="${next}"][role="tab"]`) as HTMLElement | null)?.focus(), 0);
    }
  };
  const closePanel = useCallback(() => setOpen(false), []);
  useViewportTap(open, closePanel);   // a click or tap on empty viewport space closes it; a drag (orbit, pan) does not
  useEffect(() => {
    if (!open) return;
    // Esc and its button close it too
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      const editable = !!el && el.nodeType === 1 && !box.current?.contains(el) && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
      if (!editable) setOpen(false); };
    addEventListener('keydown', esc);
    return () => { removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div class="display-menu" data-ovr-reserve="right" ref={box}>
      {p.children}
      {open ? (
        <div class="display-pop glass" role="group" aria-label={t('display.label')} data-place={place} onKeyDown={onPanelKey} ref={pop}>
          <div class="dm-head">
            <span class="dm-title">{t('display.label')}</span>
            <Tip label={t('display.close')} keys="Esc" side="bottom"><button type="button" class="dm-close" aria-label={t('display.close')} onClick={() => setOpen(false)}><Icon name="close" size={14} /></button></Tip>
          </div>
          <div class="dm-tabs" role="tablist" aria-label={t('display.label')}>
            {DISPLAY_TABS.map((id, i) => (
              <Tip key={id} label={t('display.tab.' + id + '.tip')} keys={String(i + 1)} side="bottom">
                <button type="button" role="tab" id={'dm-tab-' + id} aria-selected={tab === id} aria-controls="dm-body" tabIndex={tab === id ? 0 : -1} data-tab={id} class={tab === id ? 'on' : ''} onClick={() => pickTab(id)}>{t('display.tab.' + id)}</button>
              </Tip>
            ))}
          </div>
          <div class="dm-body" id="dm-body" role="tabpanel" aria-labelledby={'dm-tab-' + tab} data-tab={tab}>
            {tab === 'layers' ? <LayersTab p={p} /> : null}
            {tab === 'style' && p.look ? <StyleTab look={p.look} {...(p.projection ? { projection: p.projection } : {})} /> : null}
            {tab === 'scene' && p.look ? <SceneTab look={p.look} /> : null}
            {tab === 'appearance' && p.look ? <AppearanceTab look={p.look} /> : null}
            {tab === 'analysis' && p.analysis ? <AnalysisSection opts={p.analysis.opts} onChange={p.analysis.onChange} /> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const BG_SWATCH: Record<BackgroundMode, string> = {
  theme: 'linear-gradient(135deg, #2a2f36 50%, #e9edf2 50%)', light: '#e9edf2', dark: '#1b1f24', gradient: 'linear-gradient(180deg, #8fa3bd, #1d2430)',
};
const SKY_SWATCH: Record<SkyId, string> = {
  dawn: 'linear-gradient(180deg, #f0a97a, #6b7fa8)', noon: 'linear-gradient(180deg, #7fb4ea, #cfe4f7)', dusk: 'linear-gradient(180deg, #d9693c, #3b2f5c)', night: 'linear-gradient(180deg, #0b1026, #2b3566)', catia: 'linear-gradient(180deg, #4e2a5c, #a02a82)',
};
const SHADER_SWATCH: Record<BodyShader, string> = {
  standard: 'linear-gradient(135deg, #dfe6ef, #8c97a6)', metallic: 'linear-gradient(135deg, #f5f7fa, #8d949e 55%, #e6e9ee)', edges: 'repeating-linear-gradient(45deg, #1b1f24 0 2px, #cdd3da 2px 5px)',
  piano: 'radial-gradient(circle at 30% 28%, #5a5f66, #0a0b0d 55%)', zebra: 'repeating-linear-gradient(90deg, #111 0 3px, #f3f3f3 3px 6px)',
};

/** A round swatch row: one radio group, the active one carries the accent ring. */
function Swatches<T extends string>(p: { label: string; values: readonly T[]; value: T | null; fill: (v: T) => string; name: (v: T) => string; set: (v: T) => void; kind: string }) {
  return (
    <div class="dm-sw" role="radiogroup" aria-label={p.label} data-kind={p.kind}>
      {p.values.map((v) => (
        <Tip key={v} label={p.name(v)} side="top"><button type="button" role="radio" aria-checked={p.value === v} aria-label={p.name(v)} data-v={v}
          class={'dm-swatch' + (p.value === v ? ' on' : '')} style={{ background: p.fill(v) }} onClick={() => p.set(v)} /></Tip>
      ))}
    </div>
  );
}

/** What the Appearance section applies to, stated first. */
export function AppliesTo({ look }: { look: LookControls }) {
  const tg = look.target;
  const text = look.componentName ? t('display.appearanceOf', { name: look.componentName })
    : tg && tg.count > 1 ? t('display.appliesBodies', { n: tg.count })
    : tg && tg.count === 1 ? t('display.appliesBody') : t('display.appliesPart');
  return <div class="applies-to" data-applies={look.componentName ? 'component' : tg && tg.count ? 'bodies' : 'part'} role="status" aria-live="polite">{text}</div>;
}

const MIXED = 'mixed';
function BodyAppearance({ look, tg }: { look: LookControls; tg: AppearanceTarget }) {
  const set = (patch: Partial<Record<keyof BodyLookSpec, BodyLookSpec[keyof BodyLookSpec] | undefined>>): void => look.onBodyLook?.(tg.keys, patch);
  const NO_PBR = { metallic: undefined, roughness: undefined };
  const fin = tg.finish === MIXED ? MIXED : (tg.finish ?? '');
  const finOf = tg.finish === MIXED || tg.finish === undefined ? undefined : (tg.finish as Parameters<typeof finishParams>[0]);
  const opacity = tg.opacity === MIXED ? null : Math.round(((tg.opacity as number | undefined) ?? 1) * 100);
  const rough = tg.roughness === MIXED ? null : Math.round(((tg.roughness as number | undefined) ?? finishParams(finOf).roughness) * 100);
  return (
    <>
      <Row label={t('display.color')} value={tg.color === MIXED ? t('display.mixed') : tg.color ?? ''}>
        <div class="dm-sw wrap" role="group" aria-label={t('display.color')} data-body-look="color">
          {PALETTE.map((c) => (
            <Tip key={c} label={c} side="top"><button type="button" class={'dm-swatch swatch' + (tg.color === c ? ' on' : '')} style={{ background: c }} aria-label={c} aria-pressed={tg.color === c} onClick={() => set({ color: c })} /></Tip>
          ))}
          <input type="color" aria-label={t('bodies.color')} value={tg.color && tg.color !== MIXED ? tg.color : SWATCH_DEFAULT} onInput={(e) => set({ color: (e.currentTarget as HTMLInputElement).value })} />
          {tg.color === MIXED ? <span class="mixed-tag" data-mixed="color">{t('display.mixed')}</span> : null}
        </div>
      </Row>
      <Row label={t('bodies.finish')} value={fin === MIXED ? t('display.mixed') : undefined}>
        <select aria-label={t('bodies.finish')} data-body-look="finish" value={fin} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; if (v !== MIXED) set({ finish: v ? (v as never) : undefined, ...NO_PBR }); }}>
          {fin === MIXED ? <option value={MIXED}>{t('display.mixed')}</option> : null}
          <option value="">{t('bodies.finish.default')}</option>
          {FINISHES.map((f) => <option key={f} value={f}>{t(FINISH_LABEL_KEY[f])}</option>)}
        </select>
      </Row>
      <Row label={t('bodies.opacity')} value={opacity === null ? t('display.mixed') : `${opacity}%`}>
        <input type="range" aria-label={t('bodies.opacity')} data-body-look="opacity" min="5" max="100" step="1" value={opacity ?? 100} aria-valuetext={opacity === null ? t('display.mixed') : `${opacity}%`}
          onInput={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value) / 100; set({ opacity: v >= 1 ? undefined : v }); }} onDblClick={() => set({ opacity: undefined })} />
        {opacity === null || opacity < 100 ? <button type="button" class="dm-btn dm-reset" data-reset="opacity" onClick={() => set({ opacity: undefined })}>{t('display.resetOpacity')}</button> : null}
        {opacity === null ? <span class="mixed-tag" data-mixed="opacity">{t('display.mixed')}</span> : null}
      </Row>
      <Row label={t('bodies.roughness')} value={rough === null ? t('display.mixed') : `${rough}%`}>
        <input type="range" aria-label={t('bodies.roughness')} data-body-look="roughness" min="0" max="100" step="1" value={rough ?? 50} aria-valuetext={rough === null ? t('display.mixed') : `${rough}%`}
          onInput={(e) => set({ roughness: Number((e.currentTarget as HTMLInputElement).value) / 100 })} />
        {rough === null ? <span class="mixed-tag" data-mixed="roughness">{t('display.mixed')}</span> : null}
      </Row>
      <button type="button" class="dm-btn display-showall" onClick={() => set({ color: undefined, opacity: undefined, finish: undefined, clearcoat: undefined, texture: undefined, ...NO_PBR })}>{t('display.bodyReset')}</button>
    </>
  );
}

export const DISPLAY_TABS = ['layers', 'style', 'scene', 'appearance', 'analysis'] as const;
export type DisplayTab = (typeof DISPLAY_TABS)[number];
const TAB_KEY = 'cad.display.tab';
const readTab = (): DisplayTab => { const v = safeStorage.get(TAB_KEY); return (DISPLAY_TABS as readonly string[]).includes(v ?? '') ? (v as DisplayTab) : 'layers'; };

/** One row of the panel: the label (96 px column) with the current value under it, the control on the right. A row that does nothing now collapses to one muted line (label and the reason): no greyed dead control takes height. */
export function Row(p: { label: string; value?: string; off?: string | null; testid?: string; children: ComponentChildren }) {
  if (p.off) {
    return (
      <div class="dm-row off" data-testid={p.testid} data-off="1">
        <div class="dm-lab"><span>{p.label}</span><small>{p.off}</small></div>
      </div>
    );
  }
  return (
    <div class="dm-row" data-testid={p.testid}>
      <div class="dm-lab"><span>{p.label}</span>{p.value ? <small>{p.value}</small> : null}</div>
      <fieldset class="dm-ctl">{p.children}</fieldset>
    </div>
  );
}
function Seg<T extends string>(p: { label: string; values: readonly T[]; value: T; name: (v: T) => string; set: (v: T) => void; kind?: string }) {
  return (
    <div class="dm-seg" role="radiogroup" aria-label={p.label} data-kind={p.kind}>
      {p.values.map((v) => <button key={v} type="button" role="radio" aria-checked={p.value === v} data-v={v} class={p.value === v ? 'on' : ''} onClick={() => p.set(v)}>{p.name(v)}</button>)}
    </div>
  );
}
function Switch(p: { label: string; on: boolean; set(on: boolean): void; attr?: Record<string, string> }) {
  return <button type="button" role="switch" aria-checked={p.on} aria-label={p.label} class={'dm-switch' + (p.on ? ' on' : '')} {...(p.attr ?? {})} onClick={() => p.set(!p.on)}><span /></button>;
}

type DisplayProps = Parameters<typeof DisplayMenu>[0];

function LayersTab({ p }: { p: DisplayProps }) {
  const shown = DISPLAY_LAYERS.filter((l) => p.display[l]).length;
  const hidden = p.look?.anyHidden ?? false;
  return (
    <>
      <div class="dm-quick">
        <span aria-live="polite">{t('display.layersShown', { n: shown, total: DISPLAY_LAYERS.length })}</span>
        <button type="button" class="dm-btn" onClick={() => DISPLAY_LAYERS.forEach((l) => { if (!p.display[l]) p.onToggle(l, true); })}>{t('display.allOn')}</button>
        <button type="button" class="dm-btn" onClick={() => DISPLAY_LAYERS.forEach((l) => { if (p.display[l]) p.onToggle(l, false); })}>{t('display.allOff')}</button>
      </div>
      <div class="dm-grid">
        {DISPLAY_LAYERS.map((layer) => (
          <label key={layer} class={'dm-toggle' + (p.display[layer] ? ' on' : '')}>
            <input type="checkbox" checked={p.display[layer]} onChange={(e) => p.onToggle(layer, (e.currentTarget as HTMLInputElement).checked)} />
            <span>{t('layer.' + layer)}</span>
          </label>
        ))}
      </div>
      <Row label={t('display.gridSpacing')} value="mm" off={!p.groundGrid ? null : p.display.grid ? null : t('display.gridOff')} testid="ground-grid-spacing">
        {p.groundGrid ? (
          <input type="number" min="0" step="any" value={p.groundGrid.spacing > 0 ? p.groundGrid.spacing : ''} placeholder={t('display.gridAuto')} aria-label={t('display.gridSpacing')}
            onChange={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value); p.groundGrid!.onSpacing(Number.isFinite(v) && v > 0 ? v : 0); }} />
        ) : null}
      </Row>
      {p.look ? (
        <Row label={t('display.hiddenBodies')} value={hidden ? undefined : t('display.nothingHidden')}>
          <button type="button" class="dm-btn display-showall" disabled={!hidden} onClick={p.look.onShowAll}>{t('cmd.show-all')}</button>
        </Row>
      ) : null}
      {p.sketch ? (
        <div class="display-sketch" role="group" aria-label={t('display.sketch')}>
          <div class="dm-group">{t('display.sketch')}</div>
          <div class="dm-grid">
            {SKETCH_SHOW_KEYS.map((k) => (
              <label key={k} class={'dm-toggle' + (p.sketch!.show[k] ? ' on' : '')}>
                <input type="checkbox" data-sketch-show={k} checked={p.sketch!.show[k]} onChange={(e) => p.sketch!.onToggle(k, (e.currentTarget as HTMLInputElement).checked)} />
                <span>{t('app.sketch.show.' + k)}</span>
              </label>
            ))}
          </div>
          {p.sketch.onDimDisplay ? (
            <Row label={t('app.sketch.dimDisplay')} testid="dim-display">
              <div class="dm-seg" role="radiogroup" aria-label={t('app.sketch.dimDisplay')}>
                {DIM_DISPLAYS.map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={p.sketch!.dimDisplay === v} class={p.sketch!.dimDisplay === v ? 'on' : ''} data-dim-display={v} onClick={() => p.sketch!.onDimDisplay!(v)}>
                    {v === 'all' ? t('app.sketch.dimDisplay.all') : v === 'driving' ? t('app.sketch.dimDisplay.driving') : t('app.sketch.dimDisplay.selected')}
                  </button>
                ))}
              </div>
            </Row>
          ) : null}
          {p.sketch.onFlag ? (['typedAngleDims', 'rightAngleSquare'] as const).map((k) => (
            <label key={k} class={'dm-toggle wide' + (p.sketch![k] !== false ? ' on' : '')}>
              <input type="checkbox" data-sketch-flag={k} checked={p.sketch![k] !== false} onChange={(e) => p.sketch!.onFlag!(k, (e.currentTarget as HTMLInputElement).checked)} />
              <span>{k === 'typedAngleDims' ? t('app.sketch.typedAngleDims') : t('app.sketch.rightAngleSquare')}</span>
            </label>
          )) : null}
        </div>
      ) : null}
    </>
  );
}

function StyleTab({ look, projection }: { look: LookControls; projection?: { ortho: boolean; onChange(ortho: boolean): void } }) {
  return (
    <>
      <Row label={t('display.style')} value={t('style.' + look.style)}>
        <div class="dm-seg icons" role="radiogroup" aria-label={t('display.style')} data-kind="style">
          {DISPLAY_STYLES.map((v) => (
            <Tip key={v} label={t('style.' + v)} side="bottom"><button type="button" role="radio" aria-checked={look.style === v} aria-label={t('style.' + v)} data-v={v}
              class={look.style === v ? 'on' : ''} onClick={() => look.onLook({ style: v })}><Icon name={'style-' + v} size={18} /></button></Tip>
          ))}
        </div>
      </Row>
      <Row label={t('display.opacity')} off={look.style === 'ghost' ? null : t('display.ghostOnly')} value={`${Math.round(look.ghostOpacity * 100)}%`}>
        <input type="range" aria-label={t('display.opacity')} min="0.05" max="1" step="0.05" value={look.ghostOpacity}
          onInput={(e) => look.onLook({ ghostOpacity: Number((e.currentTarget as HTMLInputElement).value) })} />
      </Row>
      {look.seeThrough && look.seeThrough.count > 0 ? (
        <Row label={t('display.seeThrough')} value={t('display.seeThroughN', { n: look.seeThrough.count })} testid="see-through">
          <button type="button" class="dm-btn" onClick={look.seeThrough.onClear}>{t('display.makeOpaque')}</button>
        </Row>
      ) : null}
      <Row label={t('display.edgeWidth')} off={look.style === 'shaded' ? t('display.noEdges') : null} value={t('edge.' + look.edgeWidth)}>
        <Seg label={t('display.edgeWidth')} values={EDGE_WIDTHS} value={look.edgeWidth} name={(v) => t('edge.' + v)} set={(v) => look.onLook({ edgeWidth: v })} kind="edge" />
      </Row>
      <Row label={t('display.silhouette')}>
        <Switch label={t('display.silhouette')} on={look.silhouette} set={(on) => look.onLook({ silhouette: on })} />
      </Row>
      {projection ? (
        <Row label={t('display.projection')} value={projection.ortho ? t('display.projection.parallel') : t('display.projection.perspective')}>
          <div class="dm-seg" role="radiogroup" aria-label={t('display.projection')} data-kind="projection">
            <button type="button" role="radio" aria-checked={!projection.ortho} class={!projection.ortho ? 'on' : ''} onClick={() => projection.onChange(false)} title={t('app.view.perspective')}>{t('display.projection.perspective')}</button>
            <button type="button" role="radio" aria-checked={projection.ortho} class={projection.ortho ? 'on' : ''} onClick={() => projection.onChange(true)} title={t('app.view.parallel')}>{t('display.projection.parallel')}</button>
          </div>
        </Row>
      ) : null}
    </>
  );
}

function SceneTab({ look }: { look: LookControls }) {
  const skyOn = look.shader?.sky ?? null;
  const noEnv = look.light === 'flat' || look.light === 'technical' ? t('display.notUsedBy', { name: t('light.' + look.light) }) : null;
  return (
    <>
      <Row label={t('display.background')} off={skyOn ? t('display.replacedBySky') : null} value={t('bg.' + look.background)}>
        <Swatches kind="background" label={t('display.background')} values={BACKGROUND_MODES} value={look.background} fill={(v) => BG_SWATCH[v]} name={(v) => t('bg.' + v)} set={(v) => look.onLook({ background: v })} />
      </Row>
      {look.shader ? (
        <Row label={t('display.sky')} value={skyOn ? t('cmd.sky-' + skyOn) : t('display.none')}>
          <div class="dm-sw" role="radiogroup" aria-label={t('display.sky')} data-kind="sky">
            <Tip label={t('display.none')} side="top"><button type="button" role="radio" aria-checked={skyOn === null} aria-label={t('display.none')} data-v="none" class={'dm-swatch none' + (skyOn === null ? ' on' : '')} onClick={() => { if (skyOn) look.shader!.onSky(skyOn); }} /></Tip>
            {SKIES.map((s) => (
              <Tip key={s.id} label={t('cmd.sky-' + s.id)} side="top"><button type="button" role="radio" aria-checked={skyOn === s.id} aria-label={t('cmd.sky-' + s.id)} data-v={s.id}
                class={'dm-swatch' + (skyOn === s.id ? ' on' : '')} style={{ background: SKY_SWATCH[s.id] }} onClick={() => look.shader!.onSky(s.id)} /></Tip>
            ))}
          </div>
        </Row>
      ) : null}
      <Row label={t('display.lighting')} value={t('light.' + look.light)}>
        <div class="dm-sw" role="radiogroup" aria-label={t('display.lighting')} data-kind="lighting">
          {LIGHT_PRESETS.map((l) => (
            <Tip key={l} label={t('light.' + l)} side="top"><button type="button" role="radio" aria-checked={look.light === l} aria-label={t('light.' + l)} data-v={l}
              class={'dm-swatch preset-ball preset-' + l + (look.light === l ? ' on' : '')} onClick={() => look.onLook({ light: l })} /></Tip>
          ))}
        </div>
      </Row>
      <Row label={t('display.intensity')} value={`${Math.round(look.intensity * 100)}%`}>
        <input type="range" aria-label={t('display.intensity')} min="0.3" max="2" step="0.05" value={look.intensity}
          onInput={(e) => look.onLook({ intensity: Number((e.currentTarget as HTMLInputElement).value) })} />
      </Row>
      {look.library?.listHdris && look.onEnvironment ? (
        <Row label={t('display.environment')} off={noEnv}><EnvironmentPicker environment={look.environment} onEnvironment={look.onEnvironment} library={look.library} /></Row>
      ) : null}
      <Row label={t('display.reflections')} off={noEnv}>
        <Switch label={t('display.reflections')} on={look.reflections} set={(on) => look.onLook({ reflections: on })} />
      </Row>
    </>
  );
}

function AppearanceTab({ look }: { look: LookControls }) {
  const pick = <T extends string>(label: string, id: string, values: readonly T[], value: T, prefix: string, set: (v: T) => void) => (
    <Row label={label} value={t(prefix + value)}>
      <select aria-label={label} id={id} value={value} onChange={(e) => set((e.currentTarget as HTMLSelectElement).value as T)}>
        {values.map((v) => <option key={v} value={v}>{t(prefix + v)}</option>)}
      </select>
    </Row>
  );
  const bodies = !look.componentName && look.target && look.target.count > 0 && look.onBodyLook ? look.target : null;
  return (
    <>
      <AppliesTo look={look} />
      {look.shader ? (
        <Row label={t('display.shader')} value={t('cmd.shader-' + look.shader.body)}>
          <Swatches kind="shader" label={t('display.shader')} values={BODY_SHADERS} value={look.shader.body} fill={(v) => SHADER_SWATCH[v]} name={(v) => t('cmd.shader-' + v)} set={(v) => look.shader!.onBody(v)} />
        </Row>
      ) : null}
      {bodies ? <BodyAppearance look={look} tg={bodies} /> : (
        <>
          <Row label={t('display.color')} value={look.appearance.color}>
            <div class="dm-sw wrap" role="group" aria-label={t('display.color')} data-part-look="color">
              {PALETTE.map((c) => (
                <Tip key={c} label={c} side="top"><button type="button" class={'dm-swatch swatch' + (look.appearance.color === c ? ' on' : '')} style={{ background: c }}
                  aria-label={c} aria-pressed={look.appearance.color === c} onClick={() => look.onAppearance({ color: c })} /></Tip>
              ))}
              <input type="color" class={PALETTE.includes(look.appearance.color as never) ? undefined : 'on'} aria-label={t('bodies.color')} title={t('bodies.color')} value={look.appearance.color} onInput={(e) => look.onAppearance({ color: (e.currentTarget as HTMLInputElement).value })} />
            </div>
          </Row>
          {pick(t('display.material'), 'dm-material', MATERIAL_PRESETS as readonly MaterialPreset[], look.appearance.material, 'material.', (v) => look.onAppearance({ material: v }))}
          <SurfaceControls appearance={look.appearance} onAppearance={look.onAppearance} {...(look.library ? { library: look.library } : {})} />
        </>
      )}
    </>
  );
}
