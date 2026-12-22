// Pie (marking) menus: the pure part. A pie is a ring of up to 8 existing command ids; a flick from the centre towards a slice picks it. No DOM here.
import type { Command } from '@kit/ui';

export interface PieDef { /** The command id that opens it (also its key binding id in the keymap). */ id: string; /** Catalogue key of its title. */ title: string; /** Command ids, clockwise from the top. At most PIE_SLOTS. */ items: string[] }

export const PIE_SLOTS = 8;
/** Pixels the pointer must move from the centre before a slice is chosen; inside it nothing is. */
export const PIE_DEAD_ZONE = 28;
/** Radius of the ring the slice buttons sit on. */
export const PIE_RADIUS = 132;
/** The ring: wedges between PIE_INNER and PIE_OUTER pixels from the centre with PIE_GAP pixels between them, a hub of radius PIE_HUB inside, icons at PIE_ICON_R. */
export const PIE_INNER = 58, PIE_OUTER = 150, PIE_HUB = 52, PIE_GAP = 4, PIE_ICON_R = 104;
/** A key released sooner than this after opening the pie leaves it open (click or flick to choose). */
export const PIE_TAP_MS = 280;

/** The four pies, by the ribbon's own command ids: curves, surfaces, edit (trim, knit and friends) and SubD (the Edit SubD actions). Keys: see PIE_KEYS. */
export const PIES: PieDef[] = [
  { id: 'pie-curves', title: 'pie.curves', items: ['sketch-here', 'add-helix', 'add-project-curve', 'add-edit-curve', 'add-offset-curve', 'add-composite-curve', 'add-pipe', 'sketch-pick-plane'] },
  { id: 'pie-surfaces', title: 'pie.surfaces', items: ['add-surface-planar', 'add-surface-extrude', 'add-surface-revolve', 'add-surface-loft', 'add-sweep-surface', 'add-blend-surface', 'add-fill', 'add-extend'] },
  { id: 'pie-edit', title: 'pie.edit', items: ['add-fillet', 'add-trim-surface', 'add-knit', 'add-thicken', 'add-offset-surface', 'add-freeform', 'add-delete-face', 'add-split-face'] },
  { id: 'pie-subd', title: 'pie.subd', items: ['subd-select-loop', 'subd-select-ring', 'subd-insert-loop', 'subd-extrude', 'subd-crease', 'subd-delete-faces', 'subd-mirror-half', 'subd-select-creased'] },
];
export const PIE_IDS = PIES.map((p) => p.id);
export const isPieId = (id: string): boolean => PIE_IDS.includes(id);
/** The keys the pies ship on (rebindable in the keyboard shortcuts like any other). A, D and W are free in the model view; while sketching the sketch tools own the letters. */
export const PIE_KEYS: Record<string, string> = { 'pie-curves': 'A', 'pie-surfaces': 'D', 'pie-edit': 'W', 'pie-subd': 'R' };

export const pieById = (id: string): PieDef | undefined => PIES.find((p) => p.id === id);

/** One slice as drawn and picked. */
export interface PieSlot { index: number; id: string; label: string; enabled: boolean; why?: string; /** Position on the ring relative to the centre. */ x: number; y: number }

/** Where slice `i` of `n` sits: 0 at the top, clockwise. */
export function slotPosition(i: number, n: number, r = PIE_RADIUS): { x: number; y: number } {
  const a = (i / n) * Math.PI * 2;
  return { x: Math.round(Math.sin(a) * r * 100) / 100, y: Math.round(-Math.cos(a) * r * 100) / 100 };
}

/** The slice a pointer offset (from the centre) points at, or -1 inside the dead zone. Slice i is centred on its angle and spans 360/n degrees. */
export function sliceAt(dx: number, dy: number, n: number, dead = PIE_DEAD_ZONE): number {
  if (n <= 0 || Math.hypot(dx, dy) < dead) return -1;
  const a = Math.atan2(dx, -dy);   // 0 at the top, clockwise
  const turn = (a + Math.PI * 2) % (Math.PI * 2);
  return Math.round(turn / ((Math.PI * 2) / n)) % n;
}

/** Move the highlight with the arrow keys: Left / Up go anticlockwise, Right / Down clockwise; from nothing, Up starts at the top. */
export function stepSlice(cur: number, key: string, n: number): number {
  if (n <= 0) return -1;
  if (cur < 0) return key === 'ArrowLeft' || key === 'ArrowUp' ? 0 : key === 'ArrowDown' ? Math.floor(n / 2) : key === 'ArrowRight' ? Math.floor(n / 4) : -1;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (cur - 1 + n) % n;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (cur + 1) % n;
  return cur;
}

/** The slices of a pie against the live command table: label, and whether the command can run now. A command the build does not have is dropped. */
export function pieSlots(def: PieDef, cmds: Command[]): PieSlot[] {
  const rows = def.items.slice(0, PIE_SLOTS).map((id) => cmds.find((c) => c.id === id)).filter((c): c is Command => !!c);
  return rows.map((c, i) => ({ index: i, id: c.id, label: c.label.replace(/^✓ /, ''), enabled: c.enabled?.() ?? true, ...(c.why?.() ? { why: c.why() } : {}), ...slotPosition(i, rows.length) }));
}

/** Keep the centre so the whole ring stays on screen. */
export function clampCentre(x: number, y: number, w: number, h: number, r = PIE_OUTER + 14): { x: number; y: number } {
  return { x: Math.min(Math.max(x, r), Math.max(r, w - r)), y: Math.min(Math.max(y, r), Math.max(r, h - r)) };
}

export type KeyUpOutcome = 'pick' | 'stay' | 'cancel';
/** What releasing the opening key does: pick the highlighted slice; a quick tap with nothing highlighted keeps the pie open for a click; a long hold released over nothing cancels. */
export function onOpenKeyUp(highlight: number, enabled: boolean, heldMs: number): KeyUpOutcome {
  if (highlight >= 0) return enabled ? 'pick' : 'cancel';
  return heldMs < PIE_TAP_MS ? 'stay' : 'cancel';
}

/** SVG path of wedge `i` of `n`: an annular sector between `rIn` and `rOut`, centred on the slice's angle (0 at the top, clockwise), `gap` pixels clear of its neighbours
 *  (the same width at every radius). `ox`, `oy` move the origin (a clip-path is measured from the corner of its box). */
export function wedgePath(i: number, n: number, rIn = PIE_INNER, rOut = PIE_OUTER, gap = PIE_GAP, ox = 0, oy = 0): string {
  const span = (Math.PI * 2) / n, mid = i * span;
  const pt = (r: number, a: number) => `${Math.round((ox + Math.sin(a) * r) * 100) / 100} ${Math.round((oy - Math.cos(a) * r) * 100) / 100}`;
  const ao = gap / 2 / rOut, ai = gap / 2 / rIn;
  const large = span - 2 * ao > Math.PI ? 1 : 0;
  return `M ${pt(rOut, mid - span / 2 + ao)} A ${rOut} ${rOut} 0 ${large} 1 ${pt(rOut, mid + span / 2 - ao)} L ${pt(rIn, mid + span / 2 - ai)} A ${rIn} ${rIn} 0 ${large} 0 ${pt(rIn, mid - span / 2 + ai)} Z`;
}
