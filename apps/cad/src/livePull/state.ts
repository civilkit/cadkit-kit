// What a pull shows, as signals: each moves with the pointer, so only the small pieces that read them are drawn again, never the app.
import { signal } from '@preact/signals-core';
import type { MeterReading, NumberNow, PullDone, PullState } from '@kit/live-view';

/** Held back: on some quick drags it states a limit that is not there and moves one face where all equal ones could go. */
const LIVE_PULL_SHIPPED = false;
export const livePullOn = (ws: { handles?: boolean; livePull?: boolean }): boolean => LIVE_PULL_SHIPPED && !!ws.handles && ws.livePull !== false;

export const pullNow = signal<PullState | null>(null);
(globalThis as { __pull?: unknown }).__pull = pullNow;   // read by the recorded tests
/** The finished pull that can still be changed over between all equal shapes and only one. */
export const pullDone = signal<PullDone | null>(null);
export const meterNow = signal<MeterReading | null>(null);

/** The number a history row shows while a pull changes it. */
export function noteFor(s: PullState | null, id: string): NumberNow | null {
  return s && (s.phase === 'pulling' || s.phase === 'saving') ? s.numbers.find((n) => n.feature === id) ?? null : null;
}
