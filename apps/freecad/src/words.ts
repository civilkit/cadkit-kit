// What the page says about a part.
import { type FcKind, type FcResult, type FcResultStep, DRAWN_ONLY, hasHistory, NO_HISTORY } from '@kit/fcstd';

/** The kinds of the page: a part that is not complete or could not be fully checked is there to see, a file that was not opened is not. */
export type Kind = FcKind | 'drawn' | 'unchecked';
export const KINDS: readonly Kind[] = ['full', 'partial', 'drawn', 'solid', 'unchecked', 'none'];
export const KIND_NAME: Record<Kind, string> = { full: 'Full history', partial: 'Part of the history', drawn: 'Drawn from its shape', solid: 'Exact solid', unchecked: 'Not complete or not checked', none: 'Not opened' };
type Seen = Pick<FcResult, 'kind' | 'unchecked' | 'reason'> & { part?: { features: readonly unknown[] } };
export const kindOf = (r: Seen): Kind => (r.kind === 'none' && (r.unchecked || r.part?.features.length) ? 'unchecked' : r.kind === 'full' && r.reason === DRAWN_ONLY ? 'drawn' : r.kind);

/** `PartDesign::LinearPattern` as `Linear pattern`. */
export const typeName = (t: string): string => t.replace(/^.*::/, '').replace(/([a-z])([A-Z])/g, (_a, x: string, y: string) => `${x} ${y.toLowerCase()}`);
/** A reason of the importer in the words of this page: one sentence, no FreeCAD class names. */
export function tidy(s = ''): string {
  return s.replace(/\s+/g, ' ')
    .replace(/ \((?:geometry|sketchGeometry|constraints?): .*\)(?=;|\.|$)/g, (m) => (/BSplineCurve/.test(m) ? ' because it holds a spline' : ''))
    .replace(/\b(?:PartDesign|Part|Sketcher|App|Draft|Spreadsheet)::([A-Za-z]+)/g, (_a, t: string) => typeName(t).replace(/^./, (c) => c.toLowerCase()))
    .replace(/\b(is|are) not mapped(?: yet)?\b/g, 'cannot be rebuilt yet').replace(/\bcannot be mapped\b/g, 'cannot be rebuilt')
    .trim().replace(/[.;]+$/, '');
}
const drawnWords = (n: number) => (n === 1 ? '1 part was drawn from its shape' : `${n} parts were drawn from their shape`);
/** The result in one line. */
export function headline(r: Seen & Pick<FcResult, 'upTo' | 'steps'> & { imported?: number; drawn?: number; notFollowing?: readonly unknown[] }): string {
  if (r.unchecked) return 'Not fully checked';
  if (kindOf(r) === 'unchecked') return 'Some solids are missing';
  const solids = r.imported ? [r.imported === 1 ? '1 part is an imported solid' : `${r.imported} parts are imported solids`] : [], drawn = r.drawn ? [drawnWords(r.drawn)] : [];
  const n = r.notFollowing?.length ?? 0, still = n ? [n === 1 ? "1 sketch doesn't follow its face" : `${n} sketches don't follow their face`] : [];
  if (kindOf(r) === 'drawn') return solids.length ? [...drawn, ...solids].join(', ') : KIND_NAME.drawn;
  if (r.kind === 'full') return [KIND_NAME.full, ...solids, ...drawn, ...still].join(', ');
  if (r.kind !== 'partial') return KIND_NAME[kindOf(r)];
  if (drawn.length && !hasHistory(r.steps)) return `${drawn[0]}, the rest is an exact solid`;
  return `History ${r.upTo ? `up to ${r.upTo}` : `for ${r.steps.filter((s) => s.state === 'rebuilt').length} of ${r.steps.length} steps`}, ${drawn.map((d) => `${d}, `).join('')}the rest as an exact solid${still.map((s) => `, ${s}`).join('')}`;
}
/** A reason in plain words; `details` holds the importer's or the kernel's own text when the plain one leaves something out. */
export interface Plain { text: string; details: string }
/** What a person can do something with, for the reasons that speak of the kernel's work. The first that fits. */
const PLAIN: ReadonlyArray<[RegExp, string]> = [
  [/^(?:the rebuilt history is not the stored solid|the (?:volume|area) differs by|an edge of it lies|its centre of mass is|its material lies|it is \d+ solids? instead|its surface could not)/, 'it came out different from the shape in the file'],
  [/^the rebuilt history has .*cannot be drawn$/, 'some faces of the rebuilt part cannot be drawn'],
  [/^the solid could not be fully checked: .*cannot be drawn$/, 'some of its faces cannot be drawn'],
  [/^the solid could not be fully checked/, 'it could not be shown to be the solid in the file'],
  [/not found on the body$/, 'its edges were not found again on the rebuilt part'],
  [/is not on the body$/, 'its face was not found again on the rebuilt part'],
  [/^the kernel (?:could not rebuild it|stopped)/, 'the CAD kernel stopped at this one'],
  [/^F\d+(?:\.[\w.]+)?: /, 'the CAD kernel could not make this one'],
  [/^the history could not be read/, 'the history in the file cannot be read'],
];
function plainOf(why: string): Plain {
  const unread = /^(.{1,80}?) could not be read: /.exec(why);
  if (unread) return { text: unread[1] === 'its solid' ? 'its solid could not be read' : `could not be read: ${unread[1]}`, details: why }; // (names as they are)
  const hit = PLAIN.find(([re]) => re.test(why));
  if (hit) return { text: hit[1], details: why };
  // the first statement says it; what follows in brackets, after a colon or a semicolon goes into the details
  const short = why.length > 90 || /\bF\d+\b/.test(why) ? why.split(/; |: | \(/)[0] : why;
  return /\bF\d+\b/.test(short) || short.length > 140 ? { text: 'it could not be rebuilt', details: why } : { text: short, details: short === why ? '' : why };
}
/** Why it is not the full history; empty when it is. `Loft: ...` names the step, anything else goes on from "Exact solid". */
export function because(r: Pick<FcResult, 'kind' | 'reason' | 'steps'> & Partial<Pick<FcResult, 'notFollowing'>>): Plain {
  const still = r.kind === 'full' || r.kind === 'partial' ? r.notFollowing ?? [] : [];
  if (!still.length) return whyNot(r);
  const why = whyNot(r), names = still.slice(0, 3).map((s) => s.label).join(', ') + (still.length > 3 ? ` and ${still.length - 3} more` : '');
  return { text: why.text || `${names}: ${still.length === 1 ? 'stays in its place' : 'they stay in their places'} when a size below changes`, details: [why.details, ...still.map((s) => `${s.label} stays in its place: ${tidy(s.why)}`)].filter(Boolean).join('. ') };
}
function whyNot(r: Pick<FcResult, 'kind' | 'reason' | 'steps'>): Plain {
  const why = tidy(r.reason), big = (t: string) => t.replace(/^./, (c) => c.toUpperCase());
  if (kindOf(r) === 'drawn') return { text: big(why), details: '' };
  if (r.kind === 'full' || !why) return { text: '', details: '' };
  if (r.kind === 'solid' && r.reason === NO_HISTORY) return { text: big(why), details: '' };
  // the name is that of a step of the part, so a colon in a label or in a text of the kernel does not matter
  const step = r.steps.map((s) => s.label).filter((l) => l && why.startsWith(`${tidy(l)}: `)).sort((a, b) => b.length - a.length)[0], name = step ? tidy(step) : '';
  const p = plainOf(name ? why.slice(name.length + 2) : why);
  if (name) return { text: `${name}: ${p.text}`, details: p.details };
  return { text: r.kind === 'none' || /^[^:]{1,60}: /.test(p.text) ? big(p.text) : `Because ${p.text}`, details: p.details };
}
export function stepNote(s: FcResultStep): Plain {
  if (s.state === 'rebuilt') return { text: s.drawn ? 'Drawn from its shape, without a history in the file' : '', details: '' };
  if (s.imported) return { text: 'Imported solid, without a history in the file', details: '' };
  const p = plainOf(tidy(s.why)), first = s.state === 'held' ? 'Exact solid' : 'Left out';
  return { text: p.text ? `${first}: ${p.text}` : first, details: p.details };
}

/** `lost`: how many of the `done` files could not be opened. */
export function countLine(done: number, lost: number, all: number, others: number): string {
  const n = (k: number, one = 'file', many = 'files') => `${k} ${k === 1 ? one : many}`, bad = lost ? `, ${lost} could not be opened` : '';
  return (done < all ? `${done} of ${n(all)} done${bad}` : lost === all ? `${n(all)} could not be opened` : `${n(all - lost)} opened${bad}`)
    + (others ? `. ${n(others, 'other file', 'other files')} in there ${others === 1 ? 'is' : 'are'} not from FreeCAD` : '');
}
