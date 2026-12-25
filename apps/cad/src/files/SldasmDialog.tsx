// Import a SolidWorks assembly: which part files it needs, which were supplied, and the import. See files/sldasmImport.ts.
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import './files.css';
import './strings';
import { partFileFor, type AssemblyFile, type AssemblyInfo } from './sldasmImport';

export interface SldasmDialogProps {
  name: string;
  /** the part files that came with the assembly */
  files: AssemblyFile[];
  read(): Promise<{ ok: true; info: AssemblyInfo } | { ok: false; message: string }>;
  pick(): Promise<AssemblyFile[]>;
  /** import with these files; the reason it failed, or null */
  run(files: AssemblyFile[], joints: boolean, progress: (file: string, done: number, total: number) => void): Promise<string | null>;
  onClose(): void;
}

export function SldasmDialog(p: SldasmDialogProps) {
  const [info, setInfo] = useState<AssemblyInfo | null>(null);
  const [error, setError] = useState('');
  const [files, setFiles] = useState(p.files);
  const [joints, setJoints] = useState(false);
  const [busy, setBusy] = useState('');
  const running = useRef(false);
  useEffect(() => { void p.read().then((r) => (r.ok ? setInfo(r.info) : setError(r.message))); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !running.current) { e.stopPropagation(); p.onClose(); } };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, []);
  const add = async () => {
    const more = await p.pick();
    setFiles((old) => [...old.filter((f) => !more.some((m) => m.name.toLowerCase() === f.name.toLowerCase())), ...more]);
  };
  const go = async () => {
    running.current = true; setError(''); setBusy(t('files.asm.building'));
    const why = await p.run(files, joints, (file, done, total) => setBusy(t('files.asm.busy', { file, n: done + 1, total }))).catch((e: Error) => e.message);
    running.current = false; setBusy('');
    if (why) setError(why); else p.onClose();
  };
  const title = t('files.asm.title', { name: p.name });
  return (
    <div class="dlg-back">
      <div class="dlg discard-dlg asm-import" role="dialog" aria-modal="true" aria-label={title} data-testid="asm-import">
        <div class="dlg-head"><b>{title}</b></div>
        <div class="discard-body asm-import-body">
          {info ? (
            <>
              <p class="asm-import-count">{t('files.asm.count', { count: info.count, hidden: info.hidden })}</p>
              <b>{t('files.asm.parts')}</b>
              <ul class="asm-import-parts">
                {info.parts.map((part) => {
                  const state = partFileFor(part, files) ? 'ready' : 'missing';
                  return <li key={part} data-part={part} data-state={state}><span>{part}</span><small>{t(state === 'ready' ? 'files.asm.ready' : 'files.asm.missing')}</small></li>;
                })}
              </ul>
              <button type="button" class="btn" disabled={!!busy} onClick={() => void add()}>{t('files.asm.add')}</button>
              <label class="import-kind-check">
                <input type="checkbox" checked={joints} disabled={!!busy} onChange={(e) => setJoints((e.currentTarget as HTMLInputElement).checked)} />
                <span>{t('files.asm.joints')}<small>{t('files.asm.joints.hint')}</small></span>
              </label>
            </>
          ) : error ? null : <p>{t('files.asm.reading')}</p>}
          {busy ? <p class="asm-import-busy" role="status">{busy}</p> : null}
          {error ? <p class="asm-import-error" role="alert">{error}</p> : null}
        </div>
        <div class="discard-actions">
          <button type="button" class="btn" disabled={!!busy} onClick={p.onClose}>{t('files.asm.cancel')}</button>
          <button type="button" class="btn primary" disabled={!info || !!busy} onClick={() => void go()}>{t('files.asm.import')}</button>
        </div>
      </div>
    </div>
  );
}
