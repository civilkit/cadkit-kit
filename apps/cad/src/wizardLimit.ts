// Typed sizes in the wizards stay inside sane limits: a case 99999 mm wide kept the kernel busy for about 95 s. A length field that names no
// maximum of its own is limited to WIZARD_LENGTH_MAX; a typed value above the limit is set to it, and the field says so in plain words.
import { t } from './i18n';

export const WIZARD_LENGTH_MAX = 5000;

/** Only a length field that names no maximum of its own gets the general one: a field with its own max keeps the wizard's own range message. */
export const maxOf = (p: { max?: number; unit?: string; cap?: number }): number | undefined => p.cap ?? (p.max === undefined && p.unit === 'mm' ? WIZARD_LENGTH_MAX : undefined);

// `cap`: a limit a field names for itself (grid units: a 99999 x 99999 tray hung the page), whatever its unit.
/** The value to use for what was typed; above the field's maximum it is the maximum, written back into the box with a note beside the field. */
export function limited(v: number, p: { max?: number; unit?: string; cap?: number }, input?: HTMLInputElement | null): number {
  const lim = maxOf(p);
  const field = input?.closest?.('.fedit-fld') ?? null;
  if (lim !== undefined && Math.abs(v) > lim) {
    const to = v < 0 ? -lim : lim;
    if (input) input.value = String(to);
    field?.setAttribute('data-capped', t('wizard.limit', { max: `${lim}${p.unit ? ' ' + p.unit : ''}` }));
    return to;
  }
  field?.removeAttribute('data-capped');
  return v;
}
