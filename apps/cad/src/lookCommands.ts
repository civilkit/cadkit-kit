// Commands for display styles, lighting, background and hiding (see look.ts). Pure: the handlers come in as `LookActions`.
import type { Command } from '@kit/ui';
import { DISPLAY_STYLES, LIGHT_PRESETS, BACKGROUND_MODES, type DisplayStyle, type LightPreset, type BackgroundMode } from '@kit/viewport';
import { t } from './i18n';
import { viewShortcut } from './savedViews';
import { BODY_SHADERS, SKIES, type BodyShader, type SkyId } from './shaderPresets';

export interface LookActions {
  style(): DisplayStyle;
  setStyle(s: DisplayStyle): void;
  light(): LightPreset;
  setLight(l: LightPreset): void;
  background(): BackgroundMode;
  setBackground(b: BackgroundMode): void;
  /** Studio render (contact shadow + AO on a still view); optional so a host without it shows no command */
  /** Photo preview (the WebGPU ray-traced still of the current view): on or off, flip it, and whether a document is open. Optional so a host without it shows no command. */
  photoPreview?: { on(): boolean; toggle(): void; enabled?(): boolean };
  studio?(): boolean;
  setStudio?(on: boolean): void;
  studioEdges?(): 'normal' | 'light' | 'none';
  setStudioEdges?(m: 'normal' | 'light' | 'none'): void;
  /** Per-surface history dots: the dots shown or not, and the list of the one selected face (null when no single face is selected). */
  faceHistory?: { on(): boolean; toggle(): void; canOpen(): boolean; open(): void };
  /** The Display panel: the one home of style, scene and appearance; the command opens or closes it. */
  panel?: { open(): boolean; toggle(): void };
  /** Back to the view before the last move of the camera. */
  previous?: { can(): boolean; run(): void };
  /** Saved views: how many there are, the name of one, switch to one, save the current view as a new one. */
  views?: { count(): number; name(i: number): string; apply(i: number): void; saveCurrent(): void };
  /** Shader menu: a body shader (Standard, Metallic, Edge only, Piano black, Zebra) and a sky for a time of day. Optional so a host without it shows no command. */
  shader?: { body(): BodyShader; setBody(id: BodyShader): void; sky(): SkyId | null; toggleSky(id: SkyId): void };
  /** Hide the body of the selected faces, or the selected sketch / plane / curve. */
  hideSelection(): void;
  canHide(): boolean;
  showAll(): void;
  anyHidden(): boolean;
}

/** Alt+1..5 pick the style (the plain digits are the standard views). */
export const STYLE_KEYS: Record<DisplayStyle, string> = { shaded: 'Alt+1', shadedEdges: 'Alt+2', wireframe: 'Alt+3', hiddenLines: 'Alt+4', ghost: 'Alt+5' };

export function lookCommands(a: LookActions): Command[] {
  const cmds: Command[] = [];
  for (const s of DISPLAY_STYLES) cmds.push({ id: `style-${s}`, label: t('style.' + s), tab: 'View', group: 'Style', keys: STYLE_KEYS[s], pressed: () => a.style() === s, run: () => a.setStyle(s) });
  cmds.push({ id: 'hide-selection', label: t('cmd.hide-selection'), tab: 'View', group: 'Show', keys: 'H', enabled: a.canHide, run: a.hideSelection });
  cmds.push({ id: 'show-all', label: t('cmd.show-all'), tab: 'View', group: 'Show', keys: 'Alt+H', enabled: a.anyHidden, run: a.showAll });
  if (a.previous) { const pv = a.previous; cmds.push({ id: 'view-previous', label: t('cmd.view-previous'), tip: t('tip.view-previous'), tab: 'View', group: 'Views', keys: 'Shift+Z', enabled: pv.can, why: () => (pv.can() ? undefined : t('why.view-previous')), run: pv.run }); }
  if (a.panel) { const pn = a.panel; cmds.push({ id: 'display-panel', label: t('cmd.display-panel'), tip: t('tip.display-panel'), tab: 'View', group: 'Display', pressed: pn.open, run: pn.toggle }); }
  if (a.views) {
    const vw = a.views;
    cmds.push({ id: 'view-save-current', label: t('cmd.view-save-current'), tip: t('tip.view-save-current'), tab: 'View', group: 'Views', run: vw.saveCurrent });
    const labels = [t('cmd.view-saved-1'), t('cmd.view-saved-2'), t('cmd.view-saved-3'), t('cmd.view-saved-4'), t('cmd.view-saved-5'), t('cmd.view-saved-6'), t('cmd.view-saved-7'), t('cmd.view-saved-8'), t('cmd.view-saved-9')];
    for (let i = 0; i < 9; i++) cmds.push({ id: `view-saved-${i + 1}`, label: i < vw.count() ? vw.name(i) : labels[i], tip: t('tip.view-saved'), tab: 'View', group: 'Views', keys: viewShortcut(i), enabled: () => i < vw.count(), why: () => (i < vw.count() ? undefined : t('why.view-saved')), run: () => vw.apply(i) });
  }
  if (a.shader) {
    const sh = a.shader;
    const names: Record<BodyShader, [string, string]> = {
      standard: [t('cmd.shader-standard'), t('tip.shader-standard')], metallic: [t('cmd.shader-metallic'), t('tip.shader-metallic')], edges: [t('cmd.shader-edges'), t('tip.shader-edges')],
      piano: [t('cmd.shader-piano'), t('tip.shader-piano')], zebra: [t('cmd.shader-zebra'), t('tip.shader-zebra')],
    };
    for (const id of BODY_SHADERS) cmds.push({ id: `shader-${id}`, label: names[id][0], tip: names[id][1], tab: 'View', group: 'Appearance', pressed: () => sh.body() === id, run: () => sh.setBody(id) });
    const skies: Record<SkyId, string> = { dawn: t('cmd.sky-dawn'), noon: t('cmd.sky-noon'), dusk: t('cmd.sky-dusk'), night: t('cmd.sky-night'), catia: t('cmd.sky-catia') };
    for (const s of SKIES) cmds.push({ id: `sky-${s.id}`, label: skies[s.id], tip: t('tip.sky'), tab: 'View', group: 'Appearance', pressed: () => sh.sky() === s.id, run: () => sh.toggleSky(s.id) });
  }
  if (a.faceHistory) {
    const fh = a.faceHistory;
    cmds.push({ id: 'view-face-history', label: t('cmd.view-face-history'), tip: t('tip.view-face-history'), tab: 'View', group: 'Show', pressed: fh.on, run: fh.toggle });
    cmds.push({ id: 'face-history', label: t('cmd.face-history'), tip: t('tip.face-history'), tab: 'Select', group: 'Pick', enabled: fh.canOpen, why: () => (fh.canOpen() ? undefined : t('why.face-history')), run: fh.open });
  }
  for (const l of LIGHT_PRESETS) cmds.push({ id: `light-${l}`, label: t('light.' + l), tab: 'View', group: 'Lighting', pressed: () => a.light() === l, run: () => a.setLight(l) });
  for (const b of BACKGROUND_MODES) cmds.push({ id: `bg-${b}`, label: t('bg.' + b), tab: 'View', group: 'Background', pressed: () => a.background() === b, run: () => a.setBackground(b) });
  if (a.photoPreview) { const pp = a.photoPreview; cmds.push({ id: 'photo-preview', label: t('cmd.photo-preview'), tip: t('tip.photo-preview'), tab: 'View', group: 'Render', keywords: 'render ray trace traced path tracer photo picture still webgpu preview', pressed: () => pp.on(), ...(pp.enabled ? { enabled: () => pp.enabled!() } : {}), run: pp.toggle }); }
  const { studio, setStudio } = a;
  if (studio && setStudio) cmds.push({ id: 'studio-render', label: t('cmd.studio-render'), tab: 'View', group: 'Background', pressed: studio, run: () => setStudio(!studio()) });
  const { studioEdges, setStudioEdges } = a;
  if (studioEdges && setStudioEdges) for (const m of ['none', 'light', 'normal'] as const) cmds.push({ id: `studio-edges-${m}`, label: t('cmd.studio-edges-' + m), tab: 'View', group: 'Background', pressed: () => studioEdges() === m, run: () => setStudioEdges(m) });
  return cmds;
}
