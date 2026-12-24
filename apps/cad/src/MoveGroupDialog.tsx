import { useEffect, useRef, useState } from 'preact/hooks';
import { numberAttrs } from '@kit/ui';
import { t } from './i18n';

/** "Move this folder": X, Y and Z in mm, every body the folder made moves together. Each change previews; Move (or Enter) commits one undo step,
 *  Escape cancels. Laid out as the positioning ball's number dialogs (Edit distance, Edit position): label left, the number and its unit right. */
export function MoveGroupDialog(p: { name: string; count: number; onChange(delta: [number, number, number]): void; onMove(delta: [number, number, number]): void; onCancel(): void }) {
  const [text, setText] = useState<[string, string, string]>(['0', '0', '0']);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); first.current?.select(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onCancel(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const num = (s: string): number | null => { if (s.trim() === '') return 0; const n = Number(s); return Number.isFinite(n) ? n : null; };
  const vals = text.map(num);
  const valid = vals.every((v) => v !== null);
  const delta = (valid ? vals : [0, 0, 0]) as [number, number, number];
  const set = (i: number, raw: string): void => {
    const next = [...text] as [string, string, string];
    next[i] = raw;
    setText(next);
    const v = next.map(num);
    if (v.every((x) => x !== null)) p.onChange(v as [number, number, number]);
  };
  const canMove = valid && delta.some((x) => x !== 0);
  return (
    <div class="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget) p.onCancel(); }}>
      <div class="dlg tb-dlg" role="dialog" aria-label={t('moveGroup.title', { name: p.name })} data-testid="move-group-dialog"
        onKeyDown={(e) => { if (e.key === 'Enter' && canMove) { e.preventDefault(); p.onMove(delta); } }}>
        <div class="dlg-head"><b>{t('moveGroup.title', { name: p.name })}</b></div>
        <div class="set-body">
          {(['X', 'Y', 'Z'] as const).map((a, i) => (
            <label class="set-row" key={a}><span>{t('moveGroup.axis', { axis: a })}</span>
              <span class="tb-field">
                <input {...numberAttrs('signed')} type="text" value={text[i]} ref={i === 0 ? first : undefined} aria-label={t('moveGroup.axis', { axis: a })}
                  aria-invalid={vals[i] === null} data-testid={`move-group-${a.toLowerCase()}`} onInput={(e) => set(i, (e.currentTarget as HTMLInputElement).value)} />
                <span class="tb-unit">mm</span>
              </span>
            </label>
          ))}
          <div class="tb-note">{t('moveGroup.text', { count: String(p.count) })}</div>
        </div>
        <div class="dlg-foot">
          <button class="rb-btn" data-testid="move-group-cancel" onClick={p.onCancel}>{t('ui.cancel')}</button>
          <button class="rb-btn tb-ok" data-testid="move-group-ok" disabled={!canMove} onClick={() => p.onMove(delta)}>{t('moveGroup.move')}</button>
        </div>
      </div>
    </div>
  );
}
