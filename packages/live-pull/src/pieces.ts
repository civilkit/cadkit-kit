// A long piece of thinking on the thread that also draws, cut into short ones: when its time is up it stops, and starts again from the top
// later, with the answers it had already. Only for work that takes the same way every time.

interface Run { had: unknown[]; at: number; until: number; fresh: boolean; inside: boolean }
let run: Run | null = null;
const PAUSE = new Error('to be continued');

/** One answer that takes a while to work out (a solve of a sketch, a look whether outlines meet). Outside `inPieces` this is just `f()`. */
export function piece<T>(f: () => T): T {
  const r = run;
  if (!r || r.inside) return f();
  if (r.at < r.had.length) return r.had[r.at++] as T;
  if (r.fresh && performance.now() > r.until) throw PAUSE;          // at least one new answer each time, or it would never end
  r.inside = true;
  try {
    const v = f();
    r.had.push(v);
    r.at++;
    r.fresh = true;
    return v;
  } finally { r.inside = false; }
}

/** `f()`, no more than about `ms` at a time; `rest` is waited for in between. Undefined when `rest` says to give up. */
export async function inPieces<T>(f: () => T, ms: number, rest: () => Promise<boolean | void> = () => new Promise((r) => { setTimeout(r, 0); })): Promise<T | undefined> {
  const had: unknown[] = [];
  for (;;) {
    const before = run;
    run = { had, at: 0, until: performance.now() + ms, fresh: false, inside: false };
    try { return f(); } catch (e) { if (e !== PAUSE) throw e; } finally { run = before; }
    if ((await rest()) === false) return undefined;
  }
}
