// What the kernel says about one refused feature beyond its code: the `detail` (what exactly went wrong) and the `hint` (what to change).
// They arrive in the error's params and in the regen hints; the Details line of the problem popover and the refusal toast both show them.
import type { RegenErr } from '@kit/viewdata';

/** A hint that only points at the field table is no advice. */
const POINTER = /see the features field table/i;

/** The kernel's detail and hint of an error, in that order, each once, as plain sentences (empty when it said neither). */
export function detailLines(e: Pick<RegenErr, 'params' | 'hint'> | null | undefined): string[] {
  const out: string[] = [];
  for (const v of [e?.params?.detail, e?.hint, e?.params?.hint]) {
    if (typeof v !== 'string') continue;
    const s = v.trim().slice(0, 400);
    if (s && !POINTER.test(s) && !out.some((o) => o === s || o.includes(s) || s.includes(o))) out.push(s);
  }
  return out;
}

/** The Details text of a problem: the code and the feature, then the kernel's detail and hint, one per line. */
export function problemDetails(code: string, label: string, e: Pick<RegenErr, 'params' | 'hint'>): string {
  return [`${code} · ${label}`, ...detailLines(e)].join('\n');
}

/** A refusal's text with the kernel's specific `detail` ahead of the generic cause and its advice (hint) after it, so what exactly went wrong comes first (and Copy has all of it); the text as it was when the kernel said neither. A line the text already says is not repeated. */
export function withDetail(text: string, e: Pick<RegenErr, 'params' | 'hint'> | null | undefined): string {
  // the kernel wrote this refusal's plain cause and action itself: its detail and hint are the developer's wording of the same two things (with feature ids), so they stay in Details and are not stacked on the text
  if (typeof e?.params?.cause === 'string' && typeof e.params.action === 'string' && e.params.cause.trim() && e.params.action.trim()) return text;
  // a line the text already says (the same words, or with don't for do not) is shown once, in the text
  const have = norm(text);
  const lines = detailLines(e).filter((l) => !have.includes(norm(l)));
  if (!lines.length) return text;
  const d = e?.params?.detail;
  const first = typeof d === 'string' ? lines.find((l) => d.trim().startsWith(l) || l === d.trim().slice(0, 400)) : undefined;
  const lead = first ? [first] : [];
  const after = lines.filter((l) => l !== first);
  return [...lead.map(sentence), text, ...after].join(' ');
}
const sentence = (x: string): string => (/[.!?]$/.test(x) ? x : x + '.').replace(/^./, (c) => c.toUpperCase());
/** A sentence for comparing: lower case, n't spelled out, nothing but words and single spaces. */
const norm = (x: string): string => ` ${x.toLowerCase().replace(/[\u2019']/g, "'").replace(/(\w)n't\b/g, '$1 not').replace(/[^a-z0-9]+/g, ' ').trim()} `;
