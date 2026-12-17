// The looks of the GPU renderer (Photo preview and the GPU Render image): Studio, the light studio the viewport and renders use by
// default, and Dark studio. Dark studio changes only the backdrop and the lighting: it draws the environment image
// dark_studio_env.hdr (from tools/gen_studio_env.mjs --dark: a navy-to-slate seamless backdrop with a lighter pool around the part,
// a large soft key from the upper left and a cool fill from the right), with the shadow-catching floor and a soft backdrop blur.
// Every part keeps its own colour, finish and texture: the GLB the renderers already take is passed through untouched, and nothing
// in the path tracer changes.
export type RenderLook = 'studio' | 'dark';
export const RENDER_LOOKS: readonly RenderLook[] = ['studio', 'dark'];
/** The environment image of Dark studio, relative to the app base. */
export const DARK_ENV_FILE = 'rayzee/dark_studio_env.hdr';
/** The Rendering properties preset Dark studio sets: no exposure shift, full environment light, a soft backdrop, floor shadow on. */
export const DARK_PRESET = { exposureEv: 0, envIntensity: 1, backdropBlur: 0.85, floorShadow: true } as const;
/** A saved or typed look: 'dark' is Dark studio (the earlier 'clay' value maps to it, so saved settings keep working), anything
 *  else is Studio. */
export function parseLook(raw: unknown): RenderLook { return raw === 'dark' || raw === 'clay' ? 'dark' : 'studio'; }
