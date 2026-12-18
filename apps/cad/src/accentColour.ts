// Your own accent colour (Settings > General > Accent colour): the theme's --accent, --accent-soft and --on-accent are derived
// from one colour in OKLCH. The colour is kept as chosen where it reads against the panel (3:1, the WCAG level for UI parts);
// otherwise only its lightness moves (darker on a light theme, lighter on a dark one), hue and chroma stay. Text on it is
// white or near-black, whichever reaches 4.5:1.

type RGB = [number, number, number];
type LCH = [number, number, number];

const toLin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToRgb(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
}
export const rgbToHex = (c: RGB): string => '#' + c.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('');

export function rgbToOklch([r, g, b]: RGB): LCH {
  const [lr, lg, lb] = [toLin(r), toLin(g), toLin(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
}
function oklchToLinear([L, C, H]: LCH): RGB {
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
/** In sRGB; a colour outside it keeps its lightness and hue and loses chroma until it fits. */
export function oklchToRgb(c: LCH): RGB {
  let [L, C, H] = c;
  for (let i = 0; i < 40; i++) {
    const lin = oklchToLinear([L, C, H]);
    if (lin.every((x) => x >= -1e-4 && x <= 1 + 1e-4)) return lin.map(toGam) as RGB;
    C *= 0.92;
  }
  return oklchToLinear([L, 0, H]).map((x) => toGam(Math.min(1, Math.max(0, x)))) as RGB;
}

const lum = (c: RGB): number => { const [r, g, b] = c.map(toLin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: RGB, b: RGB): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

export interface AccentSet { accent: string; soft: string; on: string; }

/** The accent tokens for `hex` on a theme whose panel is `panelHex`. Null for a colour that does not parse. */
export function accentFor(hex: string, panelHex: string): AccentSet | null {
  const rgb = hexToRgb(hex), panel = hexToRgb(panelHex);
  if (!rgb || !panel) return null;
  const dark = lum(panel) < 0.2;
  let [L, C, H] = rgbToOklch(rgb);
  let col = rgb;
  for (let i = 0; i < 60 && contrast(col, panel) < 3; i++) { L += dark ? 0.01 : -0.01; col = oklchToRgb([L, C, H]); }
  const soft = oklchToRgb(dark ? [0.3, Math.min(C, 0.08), H] : [0.95, Math.min(C, 0.04), H]);
  const white: RGB = [1, 1, 1], ink: RGB = hexToRgb('#06121f')!;
  const on = contrast(col, white) >= 4.5 ? white : contrast(col, ink) >= contrast(col, white) ? ink : white;
  return { accent: rgbToHex(col), soft: rgbToHex(soft), on: rgbToHex(on) };
}

const PROPS = ['--accent', '--accent-soft', '--on-accent', '--on-accent-2'];
/** Set (or with null, clear) the accent override on the page, for the theme it shows now (its --panel). */
export function applyAccent(hex: string | null, root: HTMLElement = document.documentElement): void {
  for (const p of PROPS) root.style.removeProperty(p);
  if (!hex) return;
  const panel = getComputedStyle(root).getPropertyValue('--panel').trim();
  const a = accentFor(hex, panel || '#ffffff');
  if (!a) return;
  root.style.setProperty('--accent', a.accent);
  root.style.setProperty('--accent-soft', a.soft);
  root.style.setProperty('--on-accent', a.on);
  root.style.setProperty('--on-accent-2', a.on);
}

const KEY = 'cad.accent';
export const savedAccent = (): string | null => { try { const v = localStorage.getItem(KEY); return v && hexToRgb(v) ? v : null; } catch { return null; } };
export function saveAccent(hex: string | null): void { try { if (hex) localStorage.setItem(KEY, hex); else localStorage.removeItem(KEY); } catch { /* private mode */ } }
/** Apply the saved accent now, and again when the system switches light and dark (the Auto theme follows it). */
export function startAccent(): void {
  applyAccent(savedAccent());
  if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyAccent(savedAccent()));
}
