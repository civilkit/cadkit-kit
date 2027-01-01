// Objects that no step and no warning speaks of. A result that could not be read step by step, or that is drawn from its stored solid, is told
// about; what it is made from would be passed over without a word. Each of them is found here, with the nearest object above it that stopped the
// reading. No kernel here.
import type { Obj } from './fcdoc';
import { baseName } from './partwb';
import { isGeometry, linksOf, NOT_MADE_FROM } from './results';

const counts = (o: Obj) => (isGeometry(o) && o.type !== 'PartDesign::Body') || /^App::\w*Python$/.test(o.type);

/**
 * `told`: the objects a step or a warning speaks of. `stops`: those of them that are not rebuilt from what they are made of.
 * The result is `[object, the stop it lies behind]`; the second is empty when all above it was rebuilt.
 */
export function behind(objs: ReadonlyMap<string, Obj>, results: readonly string[], told: ReadonlySet<string>, stops: ReadonlySet<string>): Array<[string, string]> {
  const out: Array<[string, string]> = [], done = new Set(results), go = results.map((n) => ({ n, above: '' }));
  for (let at = go.shift(); at; at = go.shift()) {
    const { n, above } = at, o = objs.get(n);
    if (!o) continue;
    if (counts(o) && !told.has(n)) out.push([n, above]);
    const from = [...o.props].flatMap(([k, p]) => (k === 'Group' || k === 'Tip' || !NOT_MADE_FROM.has(k) ? linksOf(p) : []));
    if (/^PartDesign::(?!Body)/.test(o.type)) from.push(baseName(objs as Map<string, Obj>, o)); // (in old documents a feature stands on the one its sketch is put on)
    for (const m of from) if (m && !done.has(m)) { done.add(m); go.push({ n: m, above: stops.has(n) ? n : above }); }
  }
  return out;
}
