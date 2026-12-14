// The Claude Code provider: asks the local service (packages/mcp daemon, already paired through the agent link) to run one turn of
// the user's own Claude Code and reads its events back as newline-delimited JSON. The page holds no key and no account: the session
// token the pairing code bought is the only credential, and it opens nothing but the agent link routes.
import type { AgentClient, Preset } from './modelInfo';
import { ChatError, type ChatErrorCode, type ChatEvent, type ChatProvider, type ChatTurn } from './types';

export const CLAUDE_MODELS = ['sonnet', 'opus', 'haiku'];
const CODES = new Set<ChatErrorCode>(['claude_missing', 'not_logged_in', 'rate_limit', 'overloaded', 'cap', 'busy', 'bad_request', 'failed', 'key_missing', 'key_rejected', 'model_unsupported']);

export interface ClaudeCodeOptions {
  /** Where the service is and the paired session token, or null when the agent link is off. */
  endpoint(): { port: number; session: string } | null;
  fetch?: typeof fetch;
}

export function claudeCodeProvider(o: ClaudeCodeOptions): ChatProvider {
  let models = [...CLAUDE_MODELS];
  const labels = new Map<string, string>();
  const providerLabels = new Map<string, string>();
  let providerList: Array<{ id: string; label: string; models: string[] }> = [];
  let clients: AgentClient[] = [];
  let presets: Preset[] = [];
  return {
    get providerLabels() { return providerLabels; },
    get providers() { return providerList; },
    get clients() { return clients; },
    get presets() { return presets; },
    id: 'claude-code',
    get models() { return models; },
    modelLabel: (id) => labels.get(id) ?? id,
    async refreshModels(): Promise<void> {
      const ep = o.endpoint();
      if (!ep) return;
      try {
        const f = o.fetch ?? globalThis.fetch.bind(globalThis);
        const res = await f(`http://127.0.0.1:${ep.port}/bridge/models`, { headers: { authorization: `Bearer ${ep.session}` } });
        if (!res.ok) return;
        const j = await res.json() as { providers?: Array<{ id?: unknown; label?: unknown; models?: unknown }>; clients?: unknown; presets?: unknown };
        const next = [...CLAUDE_MODELS];
        providerList = []; providerLabels.clear();
        clients = Array.isArray(j.clients) ? (j.clients as Array<Record<string, unknown>>).filter((c) => typeof c?.name === 'string').map((c) => ({ name: c.name as string, ...(typeof c.version === 'string' ? { version: c.version } : {}), agoSec: typeof c.agoSec === 'number' ? c.agoSec : 0 })) : [];
        presets = Array.isArray(j.presets) ? (j.presets as Array<Record<string, unknown>>).filter((c) => typeof c?.id === 'string' && typeof c?.keyEnv === 'string').map((c) => ({ id: c.id as string, label: typeof c.label === 'string' ? c.label : c.id as string, keyEnv: c.keyEnv as string })) : [];
        for (const p of Array.isArray(j.providers) ? j.providers : []) {
          if (typeof p.id !== 'string' || !Array.isArray(p.models)) continue;
          const ms = p.models.filter((m): m is string => typeof m === 'string');
          providerLabels.set(p.id, typeof p.label === 'string' ? p.label : p.id);
          providerList.push({ id: p.id, label: typeof p.label === 'string' ? p.label : p.id, models: ms });
          for (const m of p.models) if (typeof m === 'string') { const id = `${p.id}:${m}`; next.push(id); labels.set(id, `${m} (${typeof p.label === 'string' ? p.label : p.id})`); }
        }
        models = next;
      } catch { /* the service is not there; the Claude choices stay */ }
    },
    async send(turn: ChatTurn, onEvent: (e: ChatEvent) => void): Promise<void> {
      const ep = o.endpoint();
      if (!ep) throw new ChatError('not_linked');
      const f = o.fetch ?? globalThis.fetch.bind(globalThis);
      let res: Response;
      try {
        res = await f(`http://127.0.0.1:${ep.port}/bridge/chat`, {
          method: 'POST', signal: turn.signal, headers: { authorization: `Bearer ${ep.session}`, 'content-type': 'application/json' },
          body: JSON.stringify({ text: turn.text, model: turn.model, ...(turn.resume ? { resume: turn.resume } : {}) }),
        });
      } catch (e) {
        if (turn.signal.aborted || (e as { name?: string })?.name === 'AbortError') throw new ChatError('aborted');
        throw new ChatError('service_unreachable');
      }
      if (res.status === 401) throw new ChatError('not_linked');
      if (res.status === 400) throw new ChatError('bad_request');
      if (!res.ok || !res.body) throw new ChatError('failed', `HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let ended = false;
      const handle = (line: string): void => {
        if (!line.trim()) return;
        let e: { type?: string; code?: string; detail?: string } & Record<string, unknown>;
        try { e = JSON.parse(line); } catch { return; }
        if (e.type === 'error') throw new ChatError(CODES.has(e.code as ChatErrorCode) ? e.code as ChatErrorCode : 'failed', typeof e.detail === 'string' ? e.detail : undefined);
        if (e.type === 'done') ended = true;
        if (e.type === 'session' || e.type === 'text' || e.type === 'tool' || e.type === 'tool_result' || e.type === 'done') onEvent(e as unknown as ChatEvent);
      };
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i: number;
          while ((i = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); }
        }
        handle(buf);
      } catch (e) {
        if (e instanceof ChatError) throw e;
        if (turn.signal.aborted || (e as { name?: string })?.name === 'AbortError') throw new ChatError('aborted');
        throw new ChatError('service_unreachable');
      }
      if (!ended && !turn.signal.aborted) throw new ChatError('service_unreachable');   // the stream stopped before the end
    },
  };
}
