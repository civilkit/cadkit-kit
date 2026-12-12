// A phone while a feature is being edited: a one-line hint card at the top of the canvas (what the command wants, with a cancel cross) and, in place of the bottom
// bar, big OK and Cancel buttons under the thumb. They press the editor's own buttons, so every rule the editor has (a blocked OK shows why) stays in one place.
import type { JSX } from 'preact';
import { Icon } from '@kit/ui';
import { t } from './i18n';

const press = (testId: string): void => { (document.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null)?.click(); };

/** The hint: the command's name and what to do now (pick in the model, or set the values). */
export function CmdHint(p: { name: string; picking: boolean }): JSX.Element {
  return (
    <div class="cmd-hint" role="status" data-testid="cmd-hint">
      <div class="ch-text"><b>{p.name}</b><span>{t(p.picking ? 'app.hint.pick' : 'app.hint.edit')}</span></div>
      <button type="button" class="ch-x" aria-label={t('ui.cancel', undefined, 'Cancel')} data-act="hint-cancel" onClick={() => press('feature-cancel')}><Icon name="close" size={20} /></button>
    </div>
  );
}

/** OK and Cancel for the open editor, drawn where the bottom bar normally is. */
export function PhoneEditBar(): JSX.Element {
  return (
    <div class="phone-edit-bar" role="toolbar" aria-label={t('app.edit.bar')} data-testid="phone-edit-bar">
      <button type="button" class="pe-btn" data-act="cancel" onClick={() => press('feature-cancel')}><Icon name="close" size={22} /><span>{t('ui.cancel', undefined, 'Cancel')}</span></button>
      <button type="button" class="pe-btn pe-ok" data-act="ok" onClick={() => press('feature-ok')}><Icon name="check" size={22} /><span>{t('app.edit.ok')}</span></button>
    </div>
  );
}
