// A number box that is left alone while it is typed in ("12." is not a number yet, and writing 12 back would eat the point), whose edits
// are one undo step, and which does not take the browser's own text undo (that would set a value, and key it, behind the app's undo).
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { numberAttrs } from '@kit/ui';
import type { MotionStore } from './store';

export function NumberBox({ value, label, store, onValue }: { value: number; label: string; store?: MotionStore; onValue(v: number): void }): JSX.Element {
  const ref = useRef<HTMLInputElement>(null);
  const shown = String(+value.toFixed(3));
  useEffect(() => { const el = ref.current; if (el && el !== el.ownerDocument.activeElement) el.value = shown; }, [shown]);
  useEffect(() => () => store?.endEdit(), [store]);
  return (
    <input {...numberAttrs('signed')} ref={ref} type="number" step="any" defaultValue={shown} aria-label={label}
      onFocus={() => store?.beginEdit()} onBlur={(ev) => { (ev.currentTarget as HTMLInputElement).value = shown; store?.endEdit(); }}
      onKeyDown={(ev) => { if (ev.key === 'Enter') (ev.currentTarget as HTMLInputElement).blur(); }}
      onBeforeInput={(ev) => { if (/^history/.test((ev as unknown as InputEvent).inputType)) ev.preventDefault(); }}
      onInput={(ev) => { const v = parseFloat((ev.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) onValue(v); }} />
  );
}
