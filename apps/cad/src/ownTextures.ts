// The user's own pictures as surface textures. They travel in the part file (viewer-side data like the underlay pictures: the kernel
// never sees them), so a part opens looking the same anywhere and the online library is not needed:
//   doc.textures = [{ id: 'own_…', name, map: { mime, data (base64) }, normal?, rough? }]
import type { SurfaceTexture, TextureMaps } from '@kit/viewport';
import { t } from './i18n';

export const TEXTURES_KEY = 'textures';
/** A picked file of more than this is refused. */
export const MAX_TEXTURE_BYTES = 12 * 1024 * 1024;
const MIMES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
export const TEXTURE_ACCEPT = Object.keys(MIMES).map((e) => '.' + e);
/** The size of one tile a new picture starts at, mm. */
const START_SCALE = 400;

export type MapKind = 'normal' | 'rough';
export interface OwnMap { mime: string; data: string }
export interface OwnTexture { id: string; name: string; map: OwnMap; normal?: OwnMap; rough?: OwnMap }

const mapOf = (v: unknown): OwnMap | undefined => {
  const m = v as Partial<OwnMap> | null | undefined;
  return m && typeof m.mime === 'string' && Object.values(MIMES).includes(m.mime) && typeof m.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(m.data) ? { mime: m.mime, data: m.data } : undefined;
};

/** The records of a document, each made safe to use (a hand-edited file may hold anything). */
const checked = new WeakMap<object, OwnTexture[]>();
export function texturesOf(doc: unknown): OwnTexture[] {
  const raw = (doc as { textures?: unknown } | null | undefined)?.textures;
  if (!Array.isArray(raw)) return [];
  const had = checked.get(raw);
  if (had) return had;
  const out = (raw as Array<Record<string, unknown> | null>).flatMap((r) => {
    const map = mapOf(r?.map);
    if (!r || !map || typeof r.id !== 'string' || !/^own_[a-z0-9_]{1,60}$/.test(r.id)) return [];
    const normal = mapOf(r.normal), rough = mapOf(r.rough);
    return [{ id: r.id, name: typeof r.name === 'string' && r.name.trim() ? r.name.slice(0, 120) : 'texture', map, ...(normal ? { normal } : {}), ...(rough ? { rough } : {}) }];
  });
  checked.set(raw, out);
  return out;
}

const url = (m: OwnMap): string => `data:${m.mime};base64,${m.data}`;
export const mapsOfOwn = (r: OwnTexture): TextureMaps => ({ map: url(r.map), ...(r.normal ? { normal: url(r.normal) } : {}), ...(r.rough ? { rough: url(r.rough) } : {}) });

// ---- the open part's pictures, for the viewport and the renderers ----
let source: () => OwnTexture[] = () => [];
export function setOwnTextureSource(f: () => OwnTexture[]): void { source = f; }
export const isOwnTexture = (id: string): boolean => id.startsWith('own_');
export function ownMaps(id: string): TextureMaps | null {
  const r = source().find((x) => x.id === id);
  return r ? mapsOfOwn(r) : null;
}

/** The ids whose pictures are new or different since the last call with this `seen` (an added map, an undo, another part): load them again. */
export function changedTextures(seen: Map<string, string>, list: readonly OwnTexture[] = source()): string[] {
  const now = new Map(list.map((r) => [r.id, [r.map, r.normal, r.rough].map((m) => m?.data.length ?? 0).join('|')] as const));
  const out = [...now].filter(([id, sig]) => seen.get(id) !== sig).map(([id]) => id);
  seen.clear();
  for (const [id, sig] of now) seen.set(id, sig);
  return out;
}

// ---- adding and removing ----
export interface OwnTextureHost {
  document(): unknown;
  write(list: OwnTexture[]): void;
  pick(): Promise<{ name: string; bytes?: Uint8Array } | null>;
  /** make a big picture smaller, so the part file stays small */
  shrink(bytes: Uint8Array, mime: string): Promise<{ bytes: Uint8Array; mime: string }>;
  notify(text: string, level: 'warn' | 'error'): void;
}
export type OwnTextureItem = OwnTexture & { thumb: string };
export interface OwnTextureControls {
  list(): OwnTextureItem[];
  add(): Promise<SurfaceTexture | null>;
  addMap(id: string, kind: MapKind): Promise<void>;
  removeMap(id: string, kind: MapKind): void;
  remove(id: string): void;
}

const base64 = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

export function ownTextureControls(h: OwnTextureHost): OwnTextureControls {
  const all = () => texturesOf(h.document());
  const picture = async (): Promise<{ name: string; map: OwnMap } | null> => {
    const f = await h.pick();
    if (!f) return null;
    const mime = MIMES[f.name.toLowerCase().split('.').pop() ?? ''];
    if (!mime) { h.notify(t('surface.texture.badType', { name: f.name }), 'warn'); return null; }
    if (!f.bytes) { h.notify(t('surface.texture.unreadable', { name: f.name }), 'error'); return null; }
    if (f.bytes.byteLength > MAX_TEXTURE_BYTES) { h.notify(t('surface.texture.tooBig', { name: f.name, max: MAX_TEXTURE_BYTES / 1048576 }), 'warn'); return null; }
    try {
      const s = await h.shrink(f.bytes, mime);
      return { name: f.name.replace(/\.[^.]+$/, ''), map: { mime: s.mime, data: base64(s.bytes) } };
    } catch { h.notify(t('surface.texture.unreadable', { name: f.name }), 'error'); return null; }
  };
  return {
    list: () => all().map((r) => ({ ...r, thumb: url(r.map) })),
    async add() {
      const p = await picture();
      if (!p) return null;
      const id = 'own_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      h.write([...all(), { id, name: p.name, map: p.map }]);
      return { source: 'file', id, name: p.name, scale: START_SCALE };
    },
    async addMap(id, kind) {
      const p = await picture();
      if (p) h.write(all().map((r) => (r.id === id ? { ...r, [kind]: p.map } : r)));
    },
    removeMap(id, kind) { h.write(all().map((r) => { if (r.id !== id) return r; const out = { ...r }; delete out[kind]; return out; })); },
    remove(id) { h.write(all().filter((r) => r.id !== id)); },
  };
}

/** The longest side a picture is kept at, and the size above which it is encoded again. */
const MAX_SIDE = 2048, KEEP_BYTES = 1.5 * 1024 * 1024;

/** `shrink` in the browser. A picture small enough is kept as it is; without a canvas it is kept too. */
export async function shrinkImage(bytes: Uint8Array, mime: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const bm = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }));
  try {
    const k = Math.min(1, MAX_SIDE / Math.max(bm.width, bm.height));
    if ((k === 1 && bytes.byteLength <= KEEP_BYTES) || typeof OffscreenCanvas === 'undefined') return { bytes, mime };
    const cv = new OffscreenCanvas(Math.max(1, Math.round(bm.width * k)), Math.max(1, Math.round(bm.height * k)));
    cv.getContext('2d')!.drawImage(bm, 0, 0, cv.width, cv.height);
    const out = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    return { bytes: new Uint8Array(await out.arrayBuffer()), mime: 'image/jpeg' };
  } finally { bm.close(); }
}
