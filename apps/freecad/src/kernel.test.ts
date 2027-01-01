import { describe, expect, it } from 'vitest';
import { Lane, type LaneTools } from './kernel';

const part = (n: number) => ({ format: 'ck-part', version: 1, name: 'x', seq: 1, features: Array.from({ length: n }, () => ({})) });
function tools(open: (k: { request(m: Record<string, unknown>): Promise<unknown> }, name: string, why?: string) => Promise<unknown>) {
  const log: string[] = []; let made = 0;
  const t: LaneTools = {
    start: async () => { const id = ++made; let shut = false; return { request: async (m: Record<string, unknown>) => { log.push(`${id}:${String(m.who)}`); await new Promise((r) => { setTimeout(r, 5); }); return shut || m.who === 'trap' ? { ok: false, trap: 'closed' } : { ok: true }; }, close: () => { shut = true; } } as never; },
    open: (async (k: never, _b: Uint8Array, name: string, o: { noHistory?: string }) => open(k, name, o.noHistory)) as never,
  };
  return { t, log, made: () => made };
}
const file = (name: string) => ({ name, arrayBuffer: async () => new ArrayBuffer(0) }) as unknown as File; // (jsdom's File cannot be read)
const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });

describe('one kernel after the other', () => {
  it('a file that was cut off never asks the next kernel anything', async () => {
    const s = tools(async (k, name) => { for (let i = 0; i < (name === 'slow' ? 50 : 3); i++) await k.request({ who: name }).catch(() => { throw new Error('gone'); }); return { kind: 'full', part: part(0) }; });
    const lane = new Lane(s.t), slow = lane.open(file('slow.FCStd')).then(() => 'came', (e: Error) => e.message);
    await wait(30); lane.restart();
    expect((await lane.open(file('next.FCStd'))).result.kind).toBe('full');
    expect(await slow).toBe('gone'); await wait(60);
    expect(s.log.filter((x) => x.startsWith('2:'))).toEqual(['2:next', '2:next', '2:next']); expect(s.made()).toBe(2);
  });
  it('two files at once on one lane go one after the other', async () => {
    const s = tools(async (k, name) => { for (let i = 0; i < 3; i++) await k.request({ who: name }); return { kind: 'full', part: part(0) }; }), lane = new Lane(s.t);
    await Promise.all(['a', 'b'].map((n) => lane.open(file(`${n}.FCStd`))));
    expect(s.log).toEqual(['1:a', '1:a', '1:a', '1:b', '1:b', '1:b']);
  });
  it('a kernel that stops is replaced, and the file comes as its exact solid with that reason', async () => {
    const s = tools(async (k, name, why) => { await k.request({ who: why ? name : 'trap' }); return why ? { kind: 'solid', reason: why, part: part(0) } : { kind: 'none', part: part(0) }; });
    const r = await new Lane(s.t).open(file('a.FCStd'));
    expect(r.result).toMatchObject({ kind: 'solid', reason: 'the CAD kernel stopped while it rebuilt the history' }); expect(s.log).toEqual(['1:trap', '2:a']);
  });
});
