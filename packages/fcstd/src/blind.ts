// A face the kernel does not draw as it is (a hole in the picture, or one side turned in) in a part whose numbers are right: the step it comes with.
import type { FcImport, FcStep } from './import';
import { measurePart, isWhy, undrawn, type FcKernel } from './stored';

/** The first step after which the part is not drawn whole, when its stored shape can stand in for it; null when there is none. */
export async function blindStep(k: FcKernel, imp: FcImport): Promise<FcStep | null> {
  const all = imp.part.features, own = (id: unknown) => imp.steps.find((s) => s.features.includes(id as string));
  // (sketches alone, or a part that does not build up to there, say nothing)
  const bad = async (n: number) => { const m = await measurePart(k, { ...imp.part, features: all.slice(0, n) }); return !isWhy(m) && m.volume > 0 && (await undrawn(k)) > 0; };
  let good = 0, first = all.length;
  while (first - good > 1) { const at = (good + first) >> 1; if (await bad(at)) first = at; else good = at; }
  // (a step without a shape of its own, as the tool of a boolean, is part of the next one of its body)
  const made = own(all[first - 1]?.id), s = made && (made.shape ? made : imp.steps.slice(imp.steps.indexOf(made)).find((x) => x.body === made.body && x.shape));
  return s && !s.held ? s : null;
}
