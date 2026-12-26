// What an edit did to the references of later features, in plain words.
import { t } from './i18n';
import { featureLabel } from './featureLabels';

export interface RefWarn { code: string; feature?: string; reason?: string }

/** Says which references the session relinked (it only does so when exactly one face or edge fitted) and returns
 *  those features: the reference check's "changed" warning for them would only repeat it. */
function announceRelinks(store: { notify(text: string, level: 'info'): unknown }, doc: unknown, repairs: Array<{ feature: string }> | undefined): Set<string> {
  const ids = new Set((repairs ?? []).map((r) => r.feature));
  if (ids.size) store.notify(t('diag.relinked', { count: repairs!.length, features: [...ids].map((id) => label(doc, id)).join(', ') }), 'info');
  return ids;
}

function refWarnText(doc: unknown, w: RefWarn): string {
  const key = w.code === 'referenceLost' ? 'diag.ref.lost' : w.code === 'referenceSplit' ? 'diag.ref.split' : 'diag.ref.changed';
  return t(key, { feature: w.feature ? label(doc, w.feature) : t('diag.ref.someFeature') });
}

type Label = typeof featureLabel;

function label(doc: unknown, id: string): string {
  const features = (doc as { features: Array<{ id: string }> }).features;
  const f = features.find((x) => x.id === id) as unknown as Parameters<Label>[1];
  return featureLabel(doc as Parameters<Label>[0], f) || id;
}

/** Notices for one edit's reference warnings. Says the relinks first; "changed" on a relinked feature would only repeat
 *  that. `quiet` drops the warnings that are expected (a mate following a face that only moved). */
export function refWarner(store: { notify(text: string, level: 'info' | 'warn'): unknown }, doc: () => unknown,
  repairs: Array<{ feature: string }> | undefined, quiet: (w: RefWarn) => boolean): (ws: RefWarn[]) => void {
  const relinked = announceRelinks(store, doc(), repairs);
  return (ws) => {
    for (const w of ws) {
      if ((w.code === 'referenceChanged' && relinked.has(w.feature ?? '')) || quiet(w)) continue;
      store.notify(refWarnText(doc(), w), 'warn');
    }
  };
}
