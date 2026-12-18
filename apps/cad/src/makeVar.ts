// "x=" beside a number field (ExprInput, MakeVarContext): a new variable named from the field's label, holding its value; the
// field then follows it. One undo step; a toast says what was made.
import { errorText, type MakeVar } from '@kit/ui';
import { controller, store } from './appContext';
import { t } from './i18n';
import { defineVariable, readVars, varNameFor } from './variables';

export const appMakeVar: MakeVar = async (label, value, unit) => {
  const vars = readVars(controller.document());
  const name = varNameFor(vars, label);
  const r = defineVariable(vars, name, String(value), unit === 'mm' || unit === '°' ? unit : undefined);
  if (!r.ok) { store.notify(errorText(r.code, r.name), 'error'); return null; }
  const done = await controller.applyDocPatch({ variables: r.variables }, `parameter ${name}`);
  if (!done.ok) return null;
  store.notify(t('expr.madeVar', { name, v: String(value) + (unit ? ' ' + unit : '') }), 'info', undefined, { ttl: 5000 });
  return name;
};
