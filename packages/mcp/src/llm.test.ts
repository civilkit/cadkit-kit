// @vitest-environment node
// The chat on other models: provider setup from the environment and llm.json, and the tool loop against a FAKE OpenAI-style endpoint
// (a fetch that plays canned event streams). No network, no key, no model.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import { LlmRunner, loadLlmProviders, type LlmProvider } from './llm';
import { startDaemon, type Daemon } from './daemon';
import { requestPairCode } from './shim';
import { BridgeClient } from '@kit/agent-link';
import type { Backend } from './protocol';
import type { ChatEventOut } from './chat';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'llm-')); dirs.push(d); return d; };

describe('provider setup', () => {
  it('a preset is on only when its key is in the environment; the key never reaches the model list', () => {
    const none = loadLlmProviders({}, tmp());
    expect(none).toEqual([]);
    const got = loadLlmProviders({ DEEPSEEK_API_KEY: 'sk-x', GEMINI_API_KEY: 'g-y' }, tmp());
    expect(got.map((p) => p.id).sort()).toEqual(['deepseek', 'gemini']);
    expect(got.find((p) => p.id === 'deepseek')!.models).toContain('deepseek-chat');
  });
  it('llm.json adds a custom endpoint (a local server needs no key) and can replace a preset\'s models', () => {
    const dir = tmp();
    writeFileSync(join(dir, 'llm.json'), JSON.stringify({ providers: { ollama: { baseUrl: 'http://localhost:11434/v1/', noKey: true, models: ['qwen3:14b'] }, deepseek: { apiKey: 'k', models: ['deepseek-v4'] }, bad: { baseUrl: 'ftp://x', noKey: true, models: ['m'] }, 'Bad Id': { baseUrl: 'http://x', noKey: true, models: ['m'] } } }));
    const got = loadLlmProviders({}, dir);
    expect(got.map((p) => p.id).sort()).toEqual(['deepseek', 'ollama']);
    expect(got.find((p) => p.id === 'ollama')).toMatchObject({ baseUrl: 'http://localhost:11434/v1', models: ['qwen3:14b'] });
    expect(got.find((p) => p.id === 'deepseek')!.models).toEqual(['deepseek-v4']);
  });
});

const sse = (...chunks: unknown[]): Response => new Response(chunks.map((c) => `data: ${typeof c === 'string' ? c : JSON.stringify(c)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const delta = (d: Record<string, unknown>) => ({ choices: [{ delta: d }] });
const prov: LlmProvider = { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.example.test/v1', apiKey: 'sk-secret', models: ['deepseek-chat'] };
const run = async (r: LlmRunner, text: string, resume: string | null = null, model = 'deepseek:deepseek-chat') => {
  const ev: ChatEventOut[] = [];
  await r.run({ text, model, resume }, (e) => ev.push(e), new AbortController().signal);
  return ev;
};
const mkBackend = (calls: Array<{ name: string; args: unknown }>): Backend => ({
  tools: () => [{ name: 'app_state', description: 'state', inputSchema: { type: 'object', properties: {} } }, { name: 'run_script', description: 'headless', inputSchema: { type: 'object' } }],
  call: async (name, args) => { calls.push({ name, args }); return { content: [{ type: 'text', text: '{"revision":3}' }] }; },
  resources: () => [], read: async () => null,
});

describe('the tool loop', () => {
  it('streams text, runs an allowed tool, feeds the result back and ends with done; the key is only in the request header', async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    const reqs: Array<{ headers: Record<string, string>; body: any }> = [];
    let n = 0;
    const fetch = (async (_u: string, init: RequestInit) => {
      reqs.push({ headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
      return n++ === 0
        ? sse(delta({ content: 'Looking' }), delta({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'app_', arguments: '' } }] }), delta({ tool_calls: [{ index: 0, function: { name: 'state', arguments: '{}' } }] }), '[DONE]')
        : sse(delta({ content: 'A plate.' }), '[DONE]');
    }) as unknown as typeof globalThis.fetch;
    const r = new LlmRunner({ providers: () => [prov], backend: mkBackend(calls), fetch });
    const ev = await run(r, 'what is there?');
    expect(ev.map((e) => e.type)).toEqual(['session', 'text', 'tool', 'tool_result', 'text', 'done']);
    expect(ev.find((e) => e.type === 'tool')).toMatchObject({ id: 'c1', name: 'app_state' });
    expect(calls).toEqual([{ name: 'app_state', args: {} }]);
    expect(reqs[0].headers.authorization).toBe('Bearer sk-secret');
    expect(reqs[0].body.model).toBe('deepseek-chat');
    expect(reqs[0].body.tools.map((t: any) => t.function.name)).toEqual(['app_state']);   // only the chat allow-list, not run_script
    expect(JSON.stringify(ev)).not.toContain('sk-secret');
    // the second request carries the tool result
    expect(reqs[1].body.messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'c1', content: '{"revision":3}' });
  });
  it('a tool outside the allow-list is refused and reported as denied, and never reaches the backend', async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    let n = 0;
    const fetch = (async () => n++ === 0 ? sse(delta({ tool_calls: [{ index: 0, id: 'c9', function: { name: 'run_script', arguments: '{"code":"x"}' } }] })) : sse(delta({ content: 'ok' }))) as unknown as typeof globalThis.fetch;
    const ev = await run(new LlmRunner({ providers: () => [prov], backend: mkBackend(calls), fetch }), 'go');
    expect(calls).toEqual([]);
    expect(ev.find((e) => e.type === 'tool_result')).toMatchObject({ ok: false, denied: true });
  });
  it('continues a conversation by its session id', async () => {
    const bodies: any[] = [];
    const fetch = (async (_u: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return sse(delta({ content: 'hi' })); }) as unknown as typeof globalThis.fetch;
    const r = new LlmRunner({ providers: () => [prov], backend: mkBackend([]), fetch });
    const first = await run(r, 'one');
    const id = (first[0] as { id: string }).id;
    const second = await run(r, 'two', id);
    expect((second[0] as { id: string }).id).toBe(id);
    expect(bodies[1].messages.map((m: any) => m.content)).toEqual([expect.any(String), 'one', 'hi', 'two']);
  });
  it.each([[401, 'key_rejected'], [403, 'key_rejected'], [429, 'rate_limit'], [503, 'overloaded'], [400, 'model_unsupported'], [404, 'model_unsupported']] as const)('HTTP %i is %s', async (status, code) => {
    const fetch = (async () => new Response('{"error":"nope"}', { status })) as unknown as typeof globalThis.fetch;
    const ev = await run(new LlmRunner({ providers: () => [prov], backend: mkBackend([]), fetch }), 'x');
    expect(ev.at(-1)).toMatchObject({ type: 'error', code });
  });
  it('a provider that is not set up says so, naming it', async () => {
    const ev = await run(new LlmRunner({ providers: () => [], backend: mkBackend([]) }), 'x', null, 'kimi:kimi-k2-0905-preview');
    expect(ev).toEqual([{ type: 'error', code: 'key_missing', detail: 'kimi' }]);
  });
  it('stops at the turn cap', async () => {
    const fetch = (async () => sse(delta({ tool_calls: [{ index: 0, id: 'c', function: { name: 'app_state', arguments: '{}' } }] }))) as unknown as typeof globalThis.fetch;
    const ev = await run(new LlmRunner({ providers: () => [prov], backend: mkBackend([]), fetch }), 'loop');
    expect(ev.at(-1)).toMatchObject({ type: 'error', code: 'cap' });
  });
  it('Stop (abort) ends quietly with no error', async () => {
    const ac = new AbortController();
    const fetch = (async (_u: string, init: RequestInit) => { ac.abort(); throw Object.assign(new Error('aborted'), { name: 'AbortError' }); }) as unknown as typeof globalThis.fetch;
    const ev: ChatEventOut[] = [];
    await new LlmRunner({ providers: () => [prov], backend: mkBackend([]), fetch }).run({ text: 'x', model: 'deepseek:deepseek-chat', resume: null }, (e) => ev.push(e), ac.signal);
    expect(ev.some((e) => e.type === 'error')).toBe(false);
  });
});

describe('the daemon routes', () => {
  let srv: Server | null = null;
  afterEach(() => { srv?.close(); srv = null; });
  it('lists the models of the providers that are set up, and a provider:model turn goes to that endpoint', async () => {
    const hits: string[] = [];
    srv = createServer((req, res) => {
      let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
        hits.push(`${req.url} ${JSON.parse(b).model}`);
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.end(`data: ${JSON.stringify(delta({ content: 'hello from fake' }))}\n\ndata: [DONE]\n\n`);
      });
    });
    await new Promise<void>((r) => srv!.listen(0, '127.0.0.1', r));
    const port = (srv.address() as { port: number }).port;
    const dir = tmp();
    writeFileSync(join(dir, 'llm.json'), JSON.stringify({ providers: { local: { label: 'Local', baseUrl: `http://127.0.0.1:${port}/v1`, noKey: true, models: ['m1'] } } }));
    const backend: Backend = { tools: () => [], call: async () => ({ content: [] }), resources: () => [], read: async () => null };
    const d: Daemon = await startDaemon({ backend, dir, idleMs: 0 });
    const app = new BridgeClient({ app: { name: 'test' }, allowEdit: () => false, handle: async () => ({}), retryMs: 20 });
    try {
      await app.connect(await requestPairCode(d));
      const session = (app as unknown as { session: string }).session;
      const h = { authorization: `Bearer ${session}`, 'content-type': 'application/json' };
      const models = await (await fetch(`http://127.0.0.1:${d.port}/bridge/models`, { headers: h })).json() as { claude: string[]; providers: Array<{ id: string; models: string[] }> };
      expect(models.claude).toContain('sonnet');
      expect(models.providers.find((p) => p.id === 'local')).toMatchObject({ models: ['m1'] });
      expect(JSON.stringify(models)).not.toMatch(/apiKey|authorization/i);
      const r = await fetch(`http://127.0.0.1:${d.port}/bridge/chat`, { method: 'POST', headers: h, body: JSON.stringify({ text: 'hi', model: 'local:m1' }) });
      const ev = (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l));
      expect(ev.map((e) => e.type)).toEqual(['session', 'text', 'done']);
      expect(hits).toEqual(['/v1/chat/completions m1']);
      const unauth = await fetch(`http://127.0.0.1:${d.port}/bridge/models`);
      expect(unauth.status).toBe(401);
    } finally { await app.disconnect(); await d.close(); }
  });
});
