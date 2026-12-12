// The on-screen number pad that replaces the phone's own keyboard for value fields: its keys and what each does to the text.
// Pure, so the keys and the editing are tested without a screen.

export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '+' | '-' | '*' | '/' | '(' | ')' | 'del' | 'formula' | 'enter';

/** The pad's rows. `*` and `/` are what the expression reader takes; the pad shows × and ÷. */
export const PAD_ROWS: PadKey[][] = [
  ['7', '8', '9', 'del'],
  ['4', '5', '6', '*'],
  ['1', '2', '3', '/'],
  ['.', '0', '-', '+'],
  ['formula', '(', ')', 'enter'],
];

export const PAD_LABEL: Record<string, string> = { '*': '×', '/': '÷', '-': '−', del: '⌫' };

export interface PadMode { integer?: boolean; plain?: boolean; canNegate?: boolean }

/** Whether a key can be used in this field: a count has no point; a plain number takes no operators, formula key or brackets (a minus only to start a negative number, where the field allows one). */
export function keyEnabled(key: PadKey, m: PadMode, text: string): boolean {
  if (key === '.') return !m.integer;
  if (key === '-') return !m.plain || (m.canNegate !== false && text.trim() === '');
  if (key === '+' || key === '*' || key === '/' || key === '(' || key === ')' || key === 'formula') return !m.plain;
  return true;
}

/** The text and the caret after a key: it replaces the selection (`a` to `b`), or at a caret a Delete takes the character before it. */
export function applyPadKey(text: string, a: number, b: number, key: PadKey): { text: string; caret: number } {
  const lo = Math.max(0, Math.min(a, b)), hi = Math.min(text.length, Math.max(a, b));
  if (key === 'del') {
    if (hi > lo) return { text: text.slice(0, lo) + text.slice(hi), caret: lo };
    if (lo === 0) return { text, caret: 0 };
    return { text: text.slice(0, lo - 1) + text.slice(lo), caret: lo - 1 };
  }
  if (key === 'formula' || key === 'enter') return { text, caret: lo };
  return { text: text.slice(0, lo) + key + text.slice(hi), caret: lo + 1 };
}

/** The pad stands in for the phone's keyboard on a finger device with a small screen; `off` and `on` are for a setting. */
let mode: 'auto' | 'on' | 'off' = 'auto';
export const setNumpadMode = (m: 'auto' | 'on' | 'off'): void => { mode = m; };
export function numpadEnabled(): boolean {
  if (mode !== 'auto') return mode === 'on';
  if (typeof matchMedia !== 'function' || typeof innerWidth !== 'number') return false;
  return matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 500;
}
