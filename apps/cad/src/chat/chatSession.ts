// The chat's state: the messages, the running turn, the model and the context toggles. Provider-agnostic (see types.ts), so the
// panel and the tests use it with a fake provider. Nothing here is saved with the document.
import { signal } from '@preact/signals-core';
import { t } from '../i18n';
import { lastAgent } from './connectModel';
import { answerer, prefillModel, type Answerer, type AgentClient, type Preset } from './modelInfo';
import { ChatError, type ChatEvent, type ChatProvider } from './types';
import type { TurnCard, TurnMark } from './turnCard';

export type ChatItem =
  | { id: number; kind: 'user' | 'assistant'; text: string }
  | { id: number; kind: 'tool'; callId: string; name: string; state: 'running' | 'ok' | 'failed' | 'denied' }
  | { id: number; kind: 'changes'; card: TurnCard; undone: boolean }
  | { id: number; kind: 'error' | 'note'; text: string };

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
export interface ChatContextOpts { selection: boolean; view: boolean; comments: boolean }
export interface ChatSessionDeps {
  provider: ChatProvider;
  /** What the app can tell the model about the open document (read when a message is sent). */
  context(): { selection: string[]; script: string };
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** The part before and after a turn, for the "what changed" card (see turnCard.ts). Optional: without it there is no card. */
  turn?: {
    begin(): TurnMark;
    end(mark: TurnMark): TurnCard | null;
    /** Take the turn back; false when the part moved on since (the user changed it) and nothing was undone. */
    undo(mark: TurnMark, card: TurnCard): Promise<boolean>;
  };
}

const KEY_MODEL = 'cad.chat.model', KEY_CTX = 'cad.chat.context';
const MAX_SCRIPT = 6000;

/** The text put in front of the user's message for the context boxes that are ticked (and only those). */
export function contextText(o: ChatContextOpts, c: { selection: string[]; script: string }): string {
  const lines: string[] = [];
  if (o.selection) lines.push(c.selection.length ? `Selected in the app: ${c.selection.slice(0, 40).join(', ')}${c.selection.length > 40 ? ` (and ${c.selection.length - 40} more)` : ''}` : 'Nothing is selected in the app.');
  if (o.view) lines.push('Before answering, take a picture of the part with app_screenshot to see what the user sees.');
  if (o.comments) lines.push(c.script.trim() ? `The script saved with the part (its // comments are the user's notes):\n${c.script.length > MAX_SCRIPT ? c.script.slice(0, MAX_SCRIPT) + '\n... (cut)' : c.script}` : 'The part has no saved script.');
  return lines.length ? `[Context from the app]\n${lines.join('\n')}\n\n[Message]\n` : '';
}

export function createChatSession(d: ChatSessionDeps) {
  const store = d.storage === undefined ? (() => { try { return localStorage; } catch { return null; } })() : d.storage;
  const read = (k: string): string | null => { try { return store?.getItem(k) ?? null; } catch { return null; } };
  const write = (k: string, v: string): void => { try { store?.setItem(k, v); } catch { /* private window */ } };
  const savedModel = read(KEY_MODEL);
  let ctxSaved: Partial<ChatContextOpts> = {};
  try { ctxSaved = JSON.parse(read(KEY_CTX) ?? '{}') ?? {}; } catch { /* ignore */ }

  const items = signal<ChatItem[]>([]);
  const busy = signal(false);
  let chosen = false;
  const modelList = signal<string[]>([...d.provider.models]);
  const model = signal(savedModel && d.provider.models.includes(savedModel) ? savedModel : d.provider.models[0]);
  /** What the service said about the others: linked agents (names) and the set-up providers; empty until the first refresh. */
  const others = signal<{ clients: AgentClient[]; presets: Preset[]; providers: Array<{ id: string; label: string; models: string[] }> }>({ clients: [], presets: [], providers: [] });
  const context = signal<ChatContextOpts>({ selection: ctxSaved.selection === true, view: ctxSaved.view === true, comments: ctxSaved.comments === true });
  let seq = 1, resume: string | null = null, ctl: AbortController | null = null;
  const push = (i: DistributiveOmit<ChatItem, 'id'>): number => { const id = seq++; items.value = [...items.value, { ...i, id } as ChatItem]; return id; };
  const patch = (id: number, f: (i: ChatItem) => ChatItem): void => { items.value = items.value.map((i) => (i.id === id ? f(i) : i)); };

  async function send(text: string): Promise<void> {
    const msg = text.trim();
    if (!msg || busy.value) return;
    busy.value = true;
    push({ kind: 'user', text: msg });
    const c = new AbortController(); ctl = c;
    const mark = d.turn ? d.turn.begin() : null;
    let live: number | null = null;     // the assistant bubble that text streams into
    const tools = new Map<string, number>();
    const onEvent = (e: ChatEvent): void => {
      if (e.type === 'session') resume = e.id;
      else if (e.type === 'text') {
        if (live === null) live = push({ kind: 'assistant', text: '' });
        const id = live; patch(id, (i) => (i.kind === 'assistant' ? { ...i, text: i.text + e.delta } : i));
      } else if (e.type === 'tool') {
        live = null;                     // text after a tool call is a new bubble
        tools.set(e.id, push({ kind: 'tool', callId: e.id, name: e.name, state: 'running' }));
      } else if (e.type === 'tool_result') {
        const id = tools.get(e.id);
        if (id !== undefined) patch(id, (i) => (i.kind === 'tool' ? { ...i, state: e.ok ? 'ok' : e.denied ? 'denied' : 'failed' } : i));
      }
    };
    try {
      await d.provider.send({ text: contextText(context.value, d.context()) + msg, model: model.value, resume, signal: c.signal }, onEvent);
      if (c.signal.aborted) push({ kind: 'note', text: t('chat.stopped') });
    } catch (e) {
      const code = e instanceof ChatError ? e.code : 'failed';
      if (code === 'aborted' || c.signal.aborted) push({ kind: 'note', text: t('chat.stopped') });
      else push({ kind: 'error', text: ((code === 'not_logged_in' || code === 'claude_missing') && lastAgent() === 'codex' ? t('chat.err.codex') : t(`chat.err.${code}`)) + (e instanceof ChatError && e.detail && (code === 'failed' || code === 'key_rejected' || code === 'model_unsupported') ? ' ' + t('chat.err.detail', { detail: e.detail }) : '') });
    } finally {
      // a tool still marked running never finished (Stop, or an error)
      items.value = items.value.map((i) => (i.kind === 'tool' && i.state === 'running' ? { ...i, state: 'failed' } : i));
      busy.value = false; ctl = null;
      if (mark && d.turn) { try { const card = d.turn.end(mark); if (card) { const id = push({ kind: 'changes', card, undone: false }); marks.set(id, mark); } } catch { /* no card is better than a broken turn */ } }
    }
  }
  const marks = new Map<number, TurnMark>();
  /** The card's "Undo this turn": takes the whole turn back, or says why not. */
  async function undoTurn(id: number): Promise<void> {
    const item = items.value.find((i) => i.id === id), mark = marks.get(id);
    if (!item || item.kind !== 'changes' || item.undone || !mark || !d.turn) return;
    const ok = await d.turn.undo(mark, item.card);
    if (ok) patch(id, (i) => (i.kind === 'changes' ? { ...i, undone: true } : i));
    else push({ kind: 'note', text: t('chat.changes.moved') });
  }
  return {
    items, busy, model, context, modelList,
    get models(): string[] { return modelList.value; },
    modelName: (m: string): string => t(`chat.model.${m}`, undefined, d.provider.modelLabel?.(m) ?? m),
    /** Ask the provider for its current choices (the other providers set up in the local service) and keep the saved choice when it is back. */
    async refreshModels(): Promise<void> {
      if (!d.provider.refreshModels) return;
      await d.provider.refreshModels();
      modelList.value = [...d.provider.models];
      others.value = { clients: d.provider.clients ?? [], presets: d.provider.presets ?? [], providers: d.provider.providers ?? [] };
      if (!chosen && savedModel && modelList.value.includes(savedModel)) model.value = savedModel;   // the saved choice was a provider's model that was not listed yet
      else if (!modelList.value.includes(model.value)) model.value = modelList.value[0];
      // no choice made here (none this time, none saved): a linked agent that is a known provider's own app gets that provider's model
      if (!chosen && !(savedModel && modelList.value.includes(savedModel))) {
        const pre = prefillModel(others.value.clients, others.value.providers);
        if (pre && modelList.value.includes(pre)) model.value = pre;
      }
    },
    others,
    /** Who answers the next message: Claude Code on this computer, or a provider's model through the service. */
    get answerer(): Answerer { return answerer(model.value, new Map(others.value.providers.map((p) => [p.id, p.label]))); },
    send, undoTurn,
    stop: () => ctl?.abort(),
    newChat: () => { ctl?.abort(); items.value = []; marks.clear(); resume = null; },
    setModel: (m: string) => { if (modelList.value.includes(m)) { model.value = m; chosen = true; write(KEY_MODEL, m); } },
    setContext: (patchOpts: Partial<ChatContextOpts>) => { context.value = { ...context.value, ...patchOpts }; write(KEY_CTX, JSON.stringify(context.value)); },
  };
}
export type ChatSession = ReturnType<typeof createChatSession>;
