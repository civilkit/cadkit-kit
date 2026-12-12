// The in-app chat on other models (docs/agent-chat.md, "Other models"): OpenRouter, DeepSeek, Kimi (Moonshot), Gemini, OpenAI or any
// OpenAI-compatible endpoint, such as a local Ollama. The tool loop runs HERE, in the local service: the model's tool calls go to the same
// allow-listed app_ tools Claude Code gets, and the same events go back to the page. The key lives only in this process's environment or
// in the service's own llm.json; the page never sees it and never sends one.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Backend } from './protocol';
import { CHAT_TOOLS, MAX_CHAT_TURNS, SYSTEM_PROMPT, type ChatEventOut, type ChatErrorCode, type ChatRequest } from './chat';

export interface LlmProvider { id: string; label: string; baseUrl: string; apiKey?: string; models: string[] }

/** Known endpoints. UNVERIFIED against live accounts: the model ids are starting points, and a provider's own list (llm.json) replaces them. */
export const LLM_PRESETS: Record<string, { label: string; baseUrl: string; keyEnv: string; models: string[] }> = {
  openrouter: { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY', models: ['anthropic/claude-sonnet-4.5', 'deepseek/deepseek-chat', 'moonshotai/kimi-k2', 'google/gemini-2.5-pro'] },
  deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', keyEnv: 'DEEPSEEK_API_KEY', models: ['deepseek-chat'] },
  kimi: { label: 'Kimi', baseUrl: 'https://api.moonshot.ai/v1', keyEnv: 'MOONSHOT_API_KEY', models: ['kimi-k2-0905-preview'] },
  gemini: { label: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyEnv: 'GEMINI_API_KEY', models: ['gemini-2.5-pro', 'gemini-2.5-flash'] },
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY', models: ['gpt-4.1', 'gpt-4.1-mini'] },
};
const ID = /^[a-z0-9_-]{1,32}$/;

interface FileEntry { label?: unknown; baseUrl?: unknown; apiKey?: unknown; apiKeyEnv?: unknown; models?: unknown; noKey?: unknown }

/** The providers that are usable now: a preset or custom entry that has a key (environment variable or llm.json) or says `noKey` (a local server). */
export function loadLlmProviders(env: NodeJS.ProcessEnv, dir: string): LlmProvider[] {
  let file: Record<string, FileEntry> = {};
  try {
    const f = join(dir, 'llm.json');
    if (existsSync(f)) { const j = JSON.parse(readFileSync(f, 'utf8')) as { providers?: Record<string, FileEntry> }; if (j && typeof j.providers === 'object' && j.providers) file = j.providers; }
  } catch { /* an unreadable file means no custom entries */ }
  const out: LlmProvider[] = [];
  for (const id of new Set([...Object.keys(LLM_PRESETS), ...Object.keys(file)])) {
    if (!ID.test(id)) continue;
    const p = LLM_PRESETS[id], e = file[id] ?? {};
    const baseUrl = typeof e.baseUrl === 'string' ? e.baseUrl : p?.baseUrl;
    if (!baseUrl || !/^https?:\/\//.test(baseUrl)) continue;
    const keyEnv = typeof e.apiKeyEnv === 'string' ? e.apiKeyEnv : p?.keyEnv;
    const key = (typeof e.apiKey === 'string' && e.apiKey) || (keyEnv ? env[keyEnv] : undefined) || undefined;
    if (!key && e.noKey !== true) continue;
    const models = (Array.isArray(e.models) ? e.models.filter((m): m is string => typeof m === 'string' && /^[\w./:@+-]{1,200}$/.test(m)) : p?.models) ?? [];
    if (!models.length) continue;
    out.push({ id, label: typeof e.label === 'string' && e.label ? e.label : p?.label ?? id, baseUrl: baseUrl.replace(/\/+$/, ''), ...(key ? { apiKey: key } : {}), models });
  }
  return out;
}

type Msg =
  | { role: 'user' | 'system'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }> }
  | { role: 'tool'; tool_call_id: string; content: string };

const MAX_RESULT_CHARS = 20_000, MAX_HISTORY_CHARS = 300_000, MAX_CONVERSATIONS = 8;
const clip = (s: string, n = 300) => (s.length > n ? s.slice(0, n) + '...' : s).replace(/\s+/g, ' ').trim();
const resultText = (r: { content: Array<{ type: string; text?: string }> }): string => {
  const t = r.content.map((c) => (c.type === 'text' ? c.text ?? '' : '[image not shown to this model]')).join('\n');
  return t.length > MAX_RESULT_CHARS ? t.slice(0, MAX_RESULT_CHARS) + '\n[cut: the result was longer]' : t;
};

export interface LlmOptions { providers(): LlmProvider[]; backend: Backend; fetch?: typeof fetch }

export class LlmRunner {
  private convs = new Map<string, Msg[]>();
  private active = false;
  constructor(private readonly o: LlmOptions) {}
  get busy(): boolean { return this.active; }

  async run(req: ChatRequest, emit: (e: ChatEventOut) => void, signal: AbortSignal): Promise<void> {
    if (this.active) return emit({ type: 'error', code: 'busy' });
    const sep = req.model.indexOf(':');
    const prov = this.o.providers().find((p) => p.id === req.model.slice(0, sep));
    if (!prov) return emit({ type: 'error', code: 'key_missing', detail: req.model.slice(0, sep) });
    const model = req.model.slice(sep + 1);
    this.active = true;
    try { await this.turn(prov, model, req, emit, signal); }
    catch (e) { if (!signal.aborted) emit({ type: 'error', code: 'failed', detail: clip(String((e as Error)?.message ?? e)) }); }
    finally { this.active = false; }
  }

  private async turn(prov: LlmProvider, model: string, req: ChatRequest, emit: (e: ChatEventOut) => void, signal: AbortSignal): Promise<void> {
    let id = req.resume && this.convs.has(req.resume) ? req.resume : randomUUID();
    const hist = this.convs.get(id) ?? [];
    this.convs.delete(id); this.convs.set(id, hist);   // most recent last
    while (this.convs.size > MAX_CONVERSATIONS) this.convs.delete(this.convs.keys().next().value!);
    emit({ type: 'session', id });
    hist.push({ role: 'user', content: req.text });
    const tools = this.o.backend.tools().filter((t) => (CHAT_TOOLS as readonly string[]).includes(t.name))
      .map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } }));
    const f = this.o.fetch ?? globalThis.fetch.bind(globalThis);
    for (let step = 0; step < MAX_CHAT_TURNS; step++) {
      while (JSON.stringify(hist).length > MAX_HISTORY_CHARS && hist.length > 2) { hist.shift(); while (hist.length > 1 && hist[0].role !== 'user') hist.shift(); }
      let res: Response;
      try {
        res = await f(`${prov.baseUrl}/chat/completions`, {
          method: 'POST', signal,
          headers: { 'content-type': 'application/json', ...(prov.apiKey ? { authorization: `Bearer ${prov.apiKey}` } : {}) },
          body: JSON.stringify({ model, stream: true, messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...hist], tools, tool_choice: 'auto' }),
        });
      } catch (e) { if (signal.aborted) return; return emit({ type: 'error', code: 'failed', detail: `cannot reach ${prov.label}: ${clip(String((e as Error)?.message ?? e), 120)}` }); }
      if (!res.ok || !res.body) return emit(await httpError(res));
      const got = await readStream(res.body, (d) => emit({ type: 'text', delta: d }), signal);
      if (signal.aborted) return;
      if ('error' in got) return emit({ type: 'error', code: 'failed', detail: got.error });
      hist.push({ role: 'assistant', content: got.text || null, ...(got.calls.length ? { tool_calls: got.calls.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.name, arguments: c.args || '{}' } })) } : {}) });
      if (!got.calls.length) return emit({ type: 'done' });
      for (const c of got.calls) {
        if (signal.aborted) return;
        emit({ type: 'tool', id: c.id, name: c.name });
        let content: string, ok = true, denied = false;
        if (!(CHAT_TOOLS as readonly string[]).includes(c.name)) { content = `The tool ${c.name} is not available. Use only the app_ tools, docs and list_methods.`; ok = false; denied = true; }
        else {
          let args: unknown = {};
          try { args = c.args ? JSON.parse(c.args) : {}; } catch { content = 'The arguments were not valid JSON.'; ok = false; args = null; }
          if (args !== null) {
            try { const r = await this.o.backend.call(c.name, args); content = resultText(r); ok = !r.isError; }
            catch (e) { content = clip(String((e as Error)?.message ?? e)); ok = false; }
          } else content = 'The arguments were not valid JSON.';
        }
        hist.push({ role: 'tool', tool_call_id: c.id, content: content! });
        emit({ type: 'tool_result', id: c.id, ok, ...(denied ? { denied: true } : {}) });
      }
    }
    emit({ type: 'error', code: 'cap' });
  }

  close(): void { this.convs.clear(); }
}

async function httpError(res: Response): Promise<ChatEventOut> {
  let body = ''; try { body = clip(await res.text(), 300); } catch { /* no body */ }
  const code: ChatErrorCode = res.status === 401 || res.status === 403 ? 'key_rejected' : res.status === 429 ? 'rate_limit' : res.status >= 500 ? 'overloaded'
    : res.status === 400 || res.status === 404 || res.status === 422 ? 'model_unsupported' : 'failed';
  return { type: 'error', code, detail: `${res.status}${body ? ' ' + body : ''}` };
}

/** Reads an OpenAI-style event stream: text deltas go out as they come, tool-call fragments are joined by index. */
async function readStream(body: ReadableStream<Uint8Array>, onText: (d: string) => void, signal: AbortSignal): Promise<{ text: string; calls: Array<{ id: string; name: string; args: string }> } | { error: string }> {
  const reader = body.getReader(), dec = new TextDecoder();
  let buf = '', text = '';
  const calls: Array<{ id: string; name: string; args: string }> = [];
  const line = (l: string): string | null => {
    if (!l.startsWith('data:')) return null;
    const d = l.slice(5).trim();
    if (!d || d === '[DONE]') return null;
    let j: any; try { j = JSON.parse(d); } catch { return null; }
    if (j?.error) return clip(String(j.error.message ?? JSON.stringify(j.error)));
    const delta = j?.choices?.[0]?.delta;
    if (typeof delta?.content === 'string' && delta.content) { text += delta.content; onText(delta.content); }
    for (const tc of Array.isArray(delta?.tool_calls) ? delta.tool_calls : []) {
      const i = Number.isInteger(tc.index) ? tc.index : calls.length;
      const c = (calls[i] ??= { id: '', name: '', args: '' });
      if (typeof tc.id === 'string' && tc.id) c.id = tc.id;
      if (typeof tc.function?.name === 'string') c.name += tc.function.name;
      if (typeof tc.function?.arguments === 'string') c.args += tc.function.arguments;
    }
    return null;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) { const err = line(buf.slice(0, i).trim()); buf = buf.slice(i + 1); if (err) return { error: err }; }
    }
    const err = line(buf.trim()); if (err) return { error: err };
  } catch (e) { if (signal.aborted) return { text, calls: [] }; return { error: clip(String((e as Error)?.message ?? e)) }; }
  return { text, calls: calls.filter(Boolean).map((c, n) => ({ ...c, id: c.id || `call_${n}_${randomUUID().slice(0, 8)}` })).filter((c) => c.name) };
}
