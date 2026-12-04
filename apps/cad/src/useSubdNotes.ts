// The tree note of each SubD feature: its conversion report from the kernel ("24 faces, 0 exact, max deviation 0.035 mm").
// Fetched after the SubD features change (their cages and levels are the key), not on every render.
import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n';
import { fmtDeviation, type SubdReport } from './subdCreators';

/** The note text of one report. Exact faces are the exact limit surface; the deviation is measured on the others. */
export function subdNote(r: SubdReport): string {
  if (r.exactFaces === r.faces) return t('subd.noteExact', { faces: r.faces });
  return t('subd.note', { faces: r.faces, exact: r.exactFaces, dev: fmtDeviation(r.maxDeviation) });
}

/** Notes by feature id from the reports (entries without an id are skipped). */
export function subdNotes(reports: unknown[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of reports as SubdReport[]) if (r && typeof r.id === 'string' && typeof r.faces === 'number') out[r.id] = subdNote(r);
  return out;
}

type Ctl = { subdReports(): Promise<unknown[]> };
type Doc = { features: Array<{ type: string }> } | null | undefined;

export function useSubdNotes(controller: Ctl, doc: Doc): Record<string, string> {
  const subds = doc ? doc.features.filter((f) => f.type === 'subd') : [];
  const key = subds.length ? JSON.stringify(subds) : '';
  const [notes, setNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!key) { setNotes({}); return; }
    let live = true;
    void controller.subdReports().then((r) => { if (live) setNotes(subdNotes(r)); });
    return () => { live = false; };
  }, [key]);
  return notes;
}
