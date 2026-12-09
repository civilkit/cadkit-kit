import { describe, expect, it } from 'vitest';
import { BridgeClient } from './client';

const CODE = '51234-ABCD-EFGH-JKMN-PQRS';
type Route = (url: string, init?: RequestInit) => Response | Promise<Response> | 'hang';
function fakeFetch(route: Route): typeof fetch {
  return ((url: string, init?: RequestInit) => {
    const r = route(String(url), init);
    if (r !== 'hang') return Promise.resolve(r);
    return new Promise<Response>((_, rej) => { init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))); });
  }) as unknown as typeof fetch;
}
const bye = (u: string) => u.endsWith('/bridge/bye');
const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const client = (route: Route, now = () => 0) => new BridgeClient({ app: { name: 'T' }, allowEdit: () => false, handle: async () => ({}), fetch: fakeFetch(route), now, retryMs: 5 });

describe('BridgeClient.ping (Test connection)', () => {
  it('says the app is not connected before pairing', async () => {
    expect(await client(() => json(200, {})).ping()).toEqual({ ok: false, code: 'app_not_connected' });
  });
  it('is ok when the service answers no_asset (a good session, nothing staged), with the time it took', async () => {
    let t = 100;
    const c = client((u) => u.endsWith('/bridge/hello') ? json(200, { session: 's1', pollMs: 50 }) : bye(u) ? json(200, {}) : u.includes('/bridge/asset/') ? (t += 7, json(404, { error: { code: 'no_asset' } })) : 'hang', () => t);
    await c.connect(CODE);
    expect(await c.ping()).toEqual({ ok: true, ms: 7 });
    await c.disconnect();
  });
  it('reports an ended session on 401 and an unreachable service when the request fails', async () => {
    let mode: 'ended' | 'gone' = 'ended';
    const c = client((u) => {
      if (u.endsWith('/bridge/hello')) return json(200, { session: 's1', pollMs: 50 });
      if (bye(u)) return json(200, {});
      if (u.includes('/bridge/asset/')) { if (mode === 'gone') throw new Error('network'); return json(401, { error: { code: 'no_session' } }); }
      return 'hang';
    });
    await c.connect(CODE);
    expect(await c.ping()).toEqual({ ok: false, code: 'session_ended' });
    mode = 'gone';
    expect(await c.ping()).toEqual({ ok: false, code: 'unreachable' });
    await c.disconnect();
  });
});
