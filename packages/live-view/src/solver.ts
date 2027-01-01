// The pull solver's answers (@kit/live-pull) in the shape a pull on screen needs: the number that ticks beside the pointer, worked out from
// the travel and back, so a typed value lands exactly.
import type { Plan } from '@kit/live-pull';
import { rootVariables, valueOf } from '../../live-pull/src/fields';
import type { PartJson, PullNumber, PullPlan } from './types';

/** "Width 100 mm" taken apart; null when a plan has no number to show ("Move block F4"). */
export function readLabel(s: string): { name: string; value: number; unit: 'mm' | 'deg' } | null {
  const m = /^(.*?)\s+(-?\d+(?:\.\d+)?)\s*(mm|deg)$/.exec(s);
  return m ? { name: m[1], value: Number(m[2]), unit: m[3] as 'mm' | 'deg' } : null;
}

/** How much the number changes per mm of travel. The labels are rounded, so it is read over a long way and cleaned to the simple ratio it is near. */
function rateOf(p: Plan, from: number): number | null {
  const [lo, hi] = p.range, span = hi > -lo ? hi : lo;
  if (Math.abs(span) < 1e-9) return null;
  const at = (d: number) => { try { return readLabel(p.labelAt(d))?.value ?? null; } catch { return null; } };
  const d = Math.sign(span) * Math.min(Math.abs(span) * 0.9, 1000), far = at(d), half = at(d / 2);
  if (far === null || half === null) return null;
  const k = (far - from) / d;
  if (Math.abs((half - from) / (d / 2) - k) > 0.011 / Math.abs(d) * 4 + 1e-4) return null;       // not a straight line: no single rate
  for (const n of [1, 2, 0.5]) if (Math.abs(Math.abs(k) - n) < 0.02 / Math.abs(d) + 1e-4) return Math.sign(k) * n;
  return k;
}

/** A variable's name as words: "plate_width" reads "Plate width". */
const words = (s: string): string => (s.charAt(0).toUpperCase() + s.slice(1)).replace(/_/g, ' ');

export function planFrom(p: Plan): PullPlan {
  const label = readLabel(p.label), now = label && p.kind === 'variable' ? { ...label, name: words(label.name) } : label, rate = now && rateOf(p, now.value), first = p.numbers[0];
  // the number itself when the history holds the one the label shows, else the label's (rounded to hundredths)
  const from = now ? (p.numbers.find((n) => Math.abs(n.from - now.value) < 0.006)?.from ?? now.value) : 0;
  const shown = (d: number): number => { if (rate) return from + rate * d; try { return readLabel(p.labelAt(d))?.value ?? d; } catch { return from; } };
  const name = p.scope === 'matching' && p.count ? `All ${p.count} ${p.what ?? ''}`.trim() : p.label;
  const main: PullNumber = { feature: first?.feature ?? '', field: first?.path ?? '', name: now?.name ?? name, from, unit: now?.unit ?? 'mm', at: now ? shown : (d) => d, ...(now ? {} : { travel: true }) };
  const others: PullNumber[] = p.numbers.slice(1).filter((n) => n.feature !== first.feature).map((n) => ({ feature: n.feature, field: n.path, name: n.name, from: n.from, unit: 'mm', at: () => n.from, quiet: true }));
  return { id: p.id, label: now?.name ?? name, numbers: [main, ...others], range: p.range, docAt: (d) => p.docAt(d) as PartJson, sideEffects: p.sideEffects, moves: p.others, solver: p,
    // the solver settles these while it goes on comparing
    get scope() { return p.scope; }, get pair() { return p.pair; }, count: p.count, what: p.what, opsAt: (d) => p.opsAt(d), ...(p.refine ? { refine: (d: number) => p.refine!(d) } : {}) };
}

/** A number field of a part as a value: plain, or an expression over the part's variables. */
export const fieldValue = (part: PartJson, v: unknown): number | null => valueOf(part as never, v);

/** The steps of the history whose numbers are worked out from this variable. */
export function usersOf(part: PartJson, variable: string): string[] {
  const uses = (v: unknown): boolean => (typeof v === 'string' ? rootVariables(part as never, v.replace(/^=/, '')).includes(variable) : Array.isArray(v) ? v.some(uses) : v !== null && typeof v === 'object' && Object.entries(v).some(([k, x]) => k !== 'name' && k !== 'id' && uses(x)));
  return part.features.filter((f) => uses(f)).map((f) => f.id);
}

/** A plan that changes a variable also lights up the steps that use it. */
function named(part: PartJson, p: PullPlan): PullPlan {
  const v = p.numbers[0];
  if (v.feature || !v.field) return p;
  p.numbers = [v, ...usersOf(part, v.field).map((id): PullNumber => ({ feature: id, field: v.field, name: v.name, from: v.from, unit: v.unit, at: v.at, quiet: true }))];
  return p;
}

/** The solver's plans of one face as a pull on screen needs them. */
export const asPlans = (part: PartJson, plans: Plan[]): PullPlan[] => plans.map((p) => named(part, planFrom(p)));
