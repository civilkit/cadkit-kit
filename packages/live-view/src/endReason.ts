// Why a pull goes no further, in plain words, from the errors of the part built just past the end (`feature:code`).
import { nounOf } from '../../live-pull/src/words';
import type { PartJson } from './types';

const SAID: Record<string, (what: string) => string> = {
  missingEdge: (w) => `past this an edge that ${w} runs along is gone`,
  blendOverflow: (w) => `past this there is no room left for ${w}`,
  cutNoEffect: (w) => `past this ${w} no longer cuts into the part`,
  openProfile: (w) => `past this the outline of ${w} is no longer closed`,
};
export function endReason(part: PartJson, errors: string[]): string | undefined {
  const [id, code] = (errors[0] ?? '').split(':');
  if (!id || !code) return undefined;
  // as the history list names it: by its name, else "the chamfer", or "chamfer 2" when there are more
  const all = part.features as Array<{ id: string; name?: string; type: string }>, f = all.find((x) => x.id === id), noun = nounOf(f as never), same = all.filter((x) => nounOf(x as never) === noun);
  const what = f?.name ? `"${f.name}"` : same.length > 1 ? `${noun} ${same.indexOf(f!) + 1}` : `the ${noun}`;
  return (SAID[code] ?? ((w: string) => `past this ${w} cannot be built`))(what);
}
