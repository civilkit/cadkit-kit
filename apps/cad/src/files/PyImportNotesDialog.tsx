// The notes of a Python CAD import, opened from the Details link of its notice: what was built, what is not drawn (grouped by verb, with
// how many times and the first lines of the program), the importer's notes and, when a rough preview was shown first, what it was.
import { useEffect } from 'preact/hooks';
import { t } from '../i18n';
import { groupSkips, groupWhere, type PyImportFacts } from './pycadNotice';
import './files.css';

export interface PyImportNotes extends PyImportFacts {
  notes: readonly string[];
  /** a rough preview was shown first: its size, and how long the exact solids took (or why they failed) */
  preview?: { bodies: number; triangles: number; seconds?: string; failed?: string };
}

export function PyImportNotesDialog(p: { notes: PyImportNotes; onClose(): void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onClose(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const n = p.notes, groups = groupSkips(n.skipped, t);
  const summary = n.parts > 1 ? (n.bodies === 1 ? t('files.pycad.report.summaryPartsBody', { built: n.built, parts: n.parts }) : t('files.pycad.report.summaryParts', { built: n.built, bodies: n.bodies, parts: n.parts }))
    : (n.bodies === 1 ? t('files.pycad.report.summaryOneBody', { built: n.built }) : t('files.pycad.report.summaryOne', { built: n.built, bodies: n.bodies }));
  return (
    <div class="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div class="dlg discard-dlg import-report py-notes" role="dialog" aria-label={t('files.pycad.report.title', { name: n.name })}>
        <div class="dlg-head"><b>{t('files.pycad.report.title', { name: n.name })}</b></div>
        <div class="discard-body">
          <p class="import-summary">{summary} {t('files.pycad.report.check')}</p>
          {groups.length ? (
            <>
              <h4 class="py-notes-head">{t('files.pycad.report.notDrawn', { n: groups.reduce((a, g) => a + g.count, 0) })}</h4>
              <small class="import-note">{t('files.pycad.report.notDrawnHint')}</small>
              <ul class="import-parts">
                {groups.map((g, i) => (
                  <li key={i} class={`import-part ${g.verb ? 'surface' : 'refused'}`} data-verb={g.verb ?? ''}>
                    <div class="import-part-head">{g.text}{g.count > 1 ? <span class="import-outcome"> ({t('files.pycad.report.count', { n: g.count })})</span> : null}</div>
                    {groupWhere(g, t) ? <small class="py-notes-where">{groupWhere(g, t)}</small> : null}
                  </li>
                ))}
              </ul>
            </>
          ) : <p class="import-note">{t('files.pycad.report.allBuilt')}</p>}
          {n.notes.length ? (
            <>
              <h4 class="py-notes-head">{t('files.pycad.report.notes')}</h4>
              <ul class="import-reasons">{n.notes.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </>
          ) : null}
          {n.preview ? (
            <>
              <h4 class="py-notes-head">{t('files.pycad.report.preview')}</h4>
              <small class="import-note">{n.preview.failed ? t('files.pycad.preview.failedTip', { reason: n.preview.failed }) : n.preview.seconds !== undefined ? (n.preview.bodies === 1 ? t('files.pycad.preview.shownBody', { triangles: n.preview.triangles, seconds: n.preview.seconds }) : t('files.pycad.preview.shown', { bodies: n.preview.bodies, triangles: n.preview.triangles, seconds: n.preview.seconds })) : t('files.pycad.preview.tip')}</small>
            </>
          ) : null}
        </div>
        <div class="discard-actions">
          <button class="rb-btn" autofocus onClick={p.onClose}>{t('import.report.close')}</button>
        </div>
      </div>
    </div>
  );
}
