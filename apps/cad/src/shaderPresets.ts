// The Shader menu: one pick that sets several viewer-only looks at once (body material, display style, lighting, zebra), plus a sky backdrop for a time of
// day. Nothing here is saved in the part. Choosing "Standard" puts back what was on before the first shader was picked, so a colour chosen in
// Display > Appearance is not lost. The sky is independent of the body shader and is toggled by picking the same hour again.
import { signal } from '@preact/signals-core';
import type { Appearance, DisplayStyle, LightPreset } from '@kit/viewport';
import type { LookStore } from './look';
import type { AnalysisStore } from './analysisState';

export const BODY_SHADERS = ['standard', 'metallic', 'edges', 'piano', 'zebra'] as const;
export type BodyShader = (typeof BODY_SHADERS)[number];
export const SKIES = [{ id: 'dawn', hour: 6.5 }, { id: 'noon', hour: 12 }, { id: 'dusk', hour: 18 }, { id: 'night', hour: 22 }, { id: 'catia', hour: 100 }] as const;
export type SkyId = (typeof SKIES)[number]['id'];

interface Effect { style?: DisplayStyle; light?: LightPreset; appearance?: Appearance; zebra?: boolean }
export const SHADERS: Record<Exclude<BodyShader, 'standard'>, Effect> = {
  metallic: { style: 'shaded', light: 'contrast', appearance: { color: '#c3ccd8', material: 'brushed', pbr: { roughness: 0.22, metalness: 1 } } },
  piano: { style: 'shaded', light: 'contrast', appearance: { color: '#0a0b0d', material: 'plastic', pbr: { roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 } } },
  edges: { style: 'wireframe' },
  zebra: { style: 'shaded', zebra: true },
};

interface Saved { style: DisplayStyle; light: LightPreset; appearance: Appearance | undefined; mode: ReturnType<AnalysisStore['opts']['peek']>['mode'] }

export function createShaderStore() {
  const body = signal<BodyShader>('standard');
  /** hour of the sky backdrop, null for none */
  const sky = signal<number | null>(null);
  let saved: Saved | null = null;
  return {
    body, sky,
    /** Apply a body shader. `part` is the name the body's appearance is kept under. */
    apply(id: BodyShader, look: LookStore, analysis: AnalysisStore, part: string): void {
      if (id === 'standard') {
        if (saved) {
          look.set({ style: saved.style, light: saved.light });
          if (saved.appearance) look.setAppearance(part, saved.appearance);
          else look.setAppearance(part, { color: '#c3ccd8', material: 'default', pbr: undefined, look: undefined, texture: undefined });
          analysis.set({ mode: saved.mode });
        }
        saved = null; sky.value = null; body.value = 'standard';
        return;
      }
      const fx = SHADERS[id];
      const l = look.look.peek();
      if (!saved) saved = { style: l.style, light: l.light, appearance: l.appearances[part], mode: analysis.opts.peek().mode };
      look.set({ ...(fx.style ? { style: fx.style } : {}), ...(fx.light ? { light: fx.light } : {}) });
      if (fx.appearance) look.setAppearance(part, fx.appearance);
      analysis.set({ mode: fx.zebra ? 'zebra' : saved.mode });
      body.value = id;
    },
    /** Choose a sky; the one already shown goes off. */
    toggleSky(id: SkyId): void {
      const h = SKIES.find((s) => s.id === id)!.hour;
      sky.value = sky.value === h ? null : h;
    },
    /** The style and lighting the user had before the first body shader, while one is on (a captured view stores these, not the shader's own); null when none is. */
    baseLook(): { style: DisplayStyle; light: LightPreset } | null { return saved ? { style: saved.style, light: saved.light } : null; },
    skyId(): SkyId | null { return SKIES.find((s) => s.hour === sky.value)?.id ?? null; },
  };
}
export type ShaderStore = ReturnType<typeof createShaderStore>;
