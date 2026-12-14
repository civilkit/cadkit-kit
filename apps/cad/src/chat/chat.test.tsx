import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { signal } from '@preact/signals-core';
import type { LinkState } from '@kit/agent-link';
import '../i18n';
import { ChatPanel, setupCommand, setupPrompt, type ChatLink } from './ChatPanel';
import { contextText, createChatSession } from './chatSession';
import { claudeCodeProvider } from './claudeCode';
import { turnCard } from './turnCard';
import { ChatError, type ChatEvent, type ChatProvider, type ChatTurn } from './types';

beforeEach(() => { localStorage.clear(); });
afterEach(cleanup);

/** A fake provider: plays the events a test gives it. No service, no network. */
function fake(play: (turn: ChatTurn, emit: (e: ChatEvent) => void) => Promise<void> | void): ChatProvider & { turns: ChatTurn[] } {
  const turns: ChatTurn[] = [];
  return { id: 'fake', models: ['sonnet', 'opus', 'haiku'], turns, async send(turn, emit) { turns.push(turn); await play(turn, emit); } };
}
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const session = (p: ChatProvider, ctx = { selection: [] as string[], script: '' }) => createChatSession({ provider: p, context: () => ctx, storage: mem() });
const link = (connected = true, allow = false): ChatLink & { calls: string[] } => {
  const calls: string[] = [];
  const state = signal<LinkState>(connected ? { state: 'connected', since: 0, calls: 0 } : { state: 'off' });
  const allowEdit = signal(allow);
  return { calls, state, allowEdit, connect: async (c) => { calls.push(c); state.value = { state: 'connected', since: 0, calls: 0 }; }, setAllowEdit: (v) => { allowEdit.value = v; calls.push('edit:' + v); } };
};

describe('chat session', () => {
  it('streams text, shows tool steps, and keeps the session id for the next message', async () => {
    const p = fake((turn, emit) => {
      emit({ type: 'session', id: 'S1' }); emit({ type: 'text', delta: 'Making ' }); emit({ type: 'text', delta: 'it.' });
      emit({ type: 'tool', id: 'a', name: 'app_run_script' }); emit({ type: 'tool_result', id: 'a', ok: true });
      emit({ type: 'text', delta: 'Done.' }); emit({ type: 'done' });
    });
    const s = session(p);
    await s.send('make a plate');
    expect(s.items.value.map((i) => i.kind === 'tool' ? `tool:${i.name}:${i.state}` : `${i.kind}:${(i as { text: string }).text}`)).toEqual(['user:make a plate', 'assistant:Making it.', 'tool:app_run_script:ok', 'assistant:Done.']);
    expect(s.busy.value).toBe(false);
    await s.send('again');
    expect(p.turns[0].resume).toBeNull();
    expect(p.turns[1].resume).toBe('S1');
    s.newChat();
    expect(s.items.value).toEqual([]);
    await s.send('fresh');
    expect(p.turns[2].resume).toBeNull();
  });

  it('Stop aborts the running turn and says so; a tool left running is marked as not finished', async () => {
    const p = fake((turn, emit) => new Promise<void>((_, rej) => { emit({ type: 'tool', id: 'a', name: 'app_screenshot' }); turn.signal.addEventListener('abort', () => rej(new ChatError('aborted'))); }));
    const s = session(p);
    const run = s.send('slow');
    expect(s.busy.value).toBe(true);
    await Promise.resolve();
    s.stop();
    await run;
    expect(s.busy.value).toBe(false);
    const kinds = s.items.value.map((i) => i.kind === 'tool' ? i.state : i.kind);
    expect(kinds).toEqual(['user', 'failed', 'note']);
  });

  it('ignores a second send while busy', async () => {
    let release = () => {};
    const p = fake(() => new Promise<void>((r) => { release = r; }));
    const s = session(p);
    const a = s.send('one'); void s.send('two');
    expect(p.turns).toHaveLength(1);
    release(); await a;
  });

  it.each([
    ['not_linked', /link to the local service is off/], ['service_unreachable', /Cannot reach the local service/], ['claude_missing', /Claude Code was not found/],
    ['not_logged_in', /not signed in/], ['rate_limit', /usage limit/], ['overloaded', /busy right now/], ['cap', /limit on steps/], ['busy', /Another chat/],
  ] as const)('shows %s in plain words', async (code, re) => {
    const s = session(fake(() => { throw new ChatError(code); }));
    await s.send('x');
    const last = s.items.value.at(-1)!;
    expect(last.kind).toBe('error');
    expect((last as { text: string }).text).toMatch(re);
  });

  it('when Codex was the agent chosen, a missing Claude sign-in says the panel needs Claude Code and does not blame Claude for Codex', async () => {
    localStorage.setItem('cad.chat.agent', 'codex');
    const s = session(fake(() => { throw new ChatError('not_logged_in'); }));
    await s.send('x');
    expect((s.items.value.at(-1) as { text: string }).text).toMatch(/Codex can drive the app/);
  });

  it('the model list grows with the providers the local service has set up, with readable names, and a saved choice comes back', async () => {
    const f = (async (u: string) => {
      expect(String(u)).toMatch(/\/bridge\/models$/);
      return new Response(JSON.stringify({ claude: ['sonnet'], providers: [{ id: 'deepseek', label: 'DeepSeek', models: ['deepseek-chat'] }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const provider = claudeCodeProvider({ endpoint: () => ({ port: 1, session: 'tok' }), fetch: f });
    const store = mem(); store.setItem('cad.chat.model', 'deepseek:deepseek-chat');
    const s = createChatSession({ provider, context: () => ({ selection: [], script: '' }), storage: store });
    expect(s.models).toEqual(['sonnet', 'opus', 'haiku']);
    expect(s.model.value).toBe('sonnet');
    await s.refreshModels();
    expect(s.models).toEqual(['sonnet', 'opus', 'haiku', 'deepseek:deepseek-chat']);
    expect(s.modelName('deepseek:deepseek-chat')).toBe('deepseek-chat (DeepSeek)');
    expect(s.model.value).toBe('deepseek:deepseek-chat');
    s.setModel('sonnet'); expect(s.model.value).toBe('sonnet');
  });
  it('a missing provider key and a rejected key are said in plain words, the rejection with the provider\'s detail', async () => {
    for (const [code, re] of [['key_missing', /not set up in the local service/], ['key_rejected', /did not accept the key/]] as const) {
      const s = session(fake(() => { throw new ChatError(code, '401 nope'); }));
      await s.send('x');
      expect((s.items.value.at(-1) as { text: string }).text).toMatch(re);
    }
  });

  it('an unknown failure still says something and shows the detail', async () => {
    const s = session(fake(() => { throw new ChatError('failed', 'boom'); }));
    await s.send('x');
    expect((s.items.value.at(-1) as { text: string }).text).toMatch(/stopped with an error.*boom/);
  });

  it('the context boxes are off by default and only ticked ones are sent', async () => {
    const p = fake(() => {});
    const s = session(p, { selection: ['F2.C1', 'F2.C2'], script: "// the plate\npart('P')" });
    await s.send('plain');
    expect(p.turns[0].text).toBe('plain');
    s.setContext({ selection: true });
    await s.send('with selection');
    expect(p.turns[1].text).toContain('Selected in the app: F2.C1, F2.C2');
    expect(p.turns[1].text).not.toContain('the plate');
    s.setContext({ view: true, comments: true });
    await s.send('all');
    expect(p.turns[2].text).toContain('app_screenshot');
    expect(p.turns[2].text).toContain('// the plate');
    expect(contextText({ selection: false, view: false, comments: false }, { selection: ['x'], script: 'y' })).toBe('');
  });

  it('remembers the model and the boxes (not the conversation) and refuses a model it does not offer', () => {
    const store = mem();
    const mk = () => createChatSession({ provider: fake(() => {}), context: () => ({ selection: [], script: '' }), storage: store });
    const a = mk(); a.setModel('opus'); a.setModel('gpt-9'); a.setContext({ view: true });
    const b = mk();
    expect(b.model.value).toBe('opus');
    expect(b.context.value).toEqual({ selection: false, view: true, comments: false });
  });
});

describe('ChatPanel', () => {
  it('never paired: the one-time setup, one step at a time, ending at the code; a pasted code connects', async () => {
    const l = link(false);
    const { getByTestId, queryByTestId, container } = render(<ChatPanel session={session(fake(() => {}))} link={l} origin="http://localhost:5173" />);
    expect(getByTestId('chat-setup')).toBeTruthy();
    expect(getByTestId('chat-status-title').textContent).toBe('Not set up');
    expect(container.querySelectorAll('[data-step]').length).toBe(1);   // one step visible
    expect(getByTestId('chat-prompt').textContent).toContain('ck-mcp.mjs --pair');
    fireEvent.click(getByTestId('chat-next'));
    expect(getByTestId('chat-mcp').textContent).toContain('claude mcp add ck-cad');
    fireEvent.click(getByTestId('chat-next'));
    expect(queryByTestId('chat-input')).toBeNull();
    fireEvent.paste(getByTestId('chat-code-2'), { clipboardData: { getData: () => '52311-ABCD-EFGH-JKMN-PQRS' } });
    fireEvent.click(getByTestId('chat-link'));
    await waitFor(() => expect(getByTestId('chat-panel')).toBeTruthy());
    expect(l.calls).toEqual(['52311-ABCD-EFGH-JKMN-PQRS']);
  });
  it('the command carries the page origin when it is not this computer', () => {
    expect(setupCommand('https://civilkit.io')).toContain('ck-mcp.mjs --pair --allow-origin https://civilkit.io');
    expect(setupCommand('http://localhost:5173')).toMatch(/ck-mcp\.mjs --pair$/);
    expect(setupPrompt('https://civilkit.io')).toContain('--allow-origin https://civilkit.io');
  });

  it('sends with the button, shows the reply, and Send turns into Stop while it runs', async () => {
    let release = () => {};
    const p = fake(async (_t, emit) => { emit({ type: 'text', delta: 'Hello there' }); await new Promise<void>((r) => { release = r; }); });
    const { getByTestId, queryByTestId } = render(<ChatPanel session={session(p)} link={link()} />);
    fireEvent.input(getByTestId('chat-input'), { target: { value: 'hi' } });
    fireEvent.click(getByTestId('chat-send'));
    await waitFor(() => expect(getByTestId('chat-stop')).toBeTruthy());
    expect(getByTestId('chat-log').textContent).toContain('Hello there');
    expect(getByTestId('chat-log').textContent).toContain('hi');
    expect(queryByTestId('chat-send')).toBeNull();
    release();
    await waitFor(() => expect(getByTestId('chat-send')).toBeTruthy());
  });

  it('Stop in the panel aborts the turn', async () => {
    let aborted = false;
    const p = fake((turn) => new Promise<void>((_, rej) => turn.signal.addEventListener('abort', () => { aborted = true; rej(new ChatError('aborted')); })));
    const { getByTestId } = render(<ChatPanel session={session(p)} link={link()} />);
    fireEvent.input(getByTestId('chat-input'), { target: { value: 'go' } });
    fireEvent.click(getByTestId('chat-send'));
    await waitFor(() => getByTestId('chat-stop'));
    fireEvent.click(getByTestId('chat-stop'));
    await waitFor(() => expect(aborted).toBe(true));
    await waitFor(() => expect(getByTestId('chat-log').textContent).toContain('Stopped.'));
  });

  it('shows the edit permission clearly and changes it through the link', () => {
    const l = link(true, false);
    const { getByTestId, container } = render(<ChatPanel session={session(fake(() => {}))} link={l} />);
    expect(container.textContent).toContain('but not change it');
    fireEvent.click(getByTestId('chat-allow-edit'));
    expect(l.calls).toEqual(['edit:true']);
  });

  it('an error from the provider shows as an alert in the log', async () => {
    const { getByTestId, findByRole } = render(<ChatPanel session={session(fake(() => { throw new ChatError('not_logged_in'); }))} link={link()} />);
    fireEvent.input(getByTestId('chat-input'), { target: { value: 'go' } });
    fireEvent.click(getByTestId('chat-send'));
    expect((await findByRole('alert')).textContent).toMatch(/not signed in/);
  });

  it('states what is sent and that no key is entered', () => {
    const { container } = render(<ChatPanel session={session(fake(() => {}))} link={link()} />);
    expect(container.textContent).toMatch(/What is sent/);
    expect(container.textContent).toMatch(/No key is entered here/);
  });
});

describe('claude code provider (against a fake fetch)', () => {
  const stream = (lines: string[], status = 200) => new Response(new ReadableStream({ start(c) { for (const l of lines) c.enqueue(new TextEncoder().encode(l + '\n')); c.close(); } }), { status });
  const turn = (signal = new AbortController().signal): ChatTurn => ({ text: 'hi', model: 'sonnet', resume: null, signal });
  const ep = () => ({ port: 5555, session: 'tok' });

  it('posts to the paired service with the session token and relays events', async () => {
    const f = vi.fn(async () => stream([JSON.stringify({ type: 'session', id: 'S' }), JSON.stringify({ type: 'text', delta: 'a' }), JSON.stringify({ type: 'done' })]));
    const ev: ChatEvent[] = [];
    await claudeCodeProvider({ endpoint: ep, fetch: f as never }).send(turn(), (e) => ev.push(e));
    expect(ev.map((e) => e.type)).toEqual(['session', 'text', 'done']);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:5555/bridge/chat');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body as string)).toEqual({ text: 'hi', model: 'sonnet' });
  });
  it('maps the failures: not linked, unreachable, error events, a cut stream, HTTP errors', async () => {
    const code = async (f: unknown, e: typeof ep | (() => null) = ep) => claudeCodeProvider({ endpoint: e as never, fetch: f as never }).send(turn(), () => {}).then(() => 'ok', (x) => (x as ChatError).code);
    expect(await code(async () => stream([]), () => null)).toBe('not_linked');
    expect(await code(async () => { throw new TypeError('fetch failed'); })).toBe('service_unreachable');
    expect(await code(async () => stream([JSON.stringify({ type: 'error', code: 'not_logged_in' })]))).toBe('not_logged_in');
    expect(await code(async () => stream([JSON.stringify({ type: 'error', code: 'weird' })]))).toBe('failed');
    expect(await code(async () => stream([JSON.stringify({ type: 'text', delta: 'x' })]))).toBe('service_unreachable');
    expect(await code(async () => stream([], 401))).toBe('not_linked');
    expect(await code(async () => stream([], 500))).toBe('failed');
  });
  it('an aborted request is reported as aborted', async () => {
    const ac = new AbortController(); ac.abort();
    const err = await claudeCodeProvider({ endpoint: ep, fetch: (async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); }) as never }).send(turn(ac.signal), () => {}).catch((e) => e);
    expect(err.code).toBe('aborted');
  });
});

describe('a refused tool', () => {
  it('is shown as not allowed here, not as a tool that did not work', async () => {
    const p = fake((_t, emit) => { emit({ type: 'tool', id: 'a', name: 'facts' }); emit({ type: 'tool_result', id: 'a', ok: false, denied: true }); emit({ type: 'tool', id: 'b', name: 'app_state' }); emit({ type: 'tool_result', id: 'b', ok: false }); });
    const s = session(p);
    const r = render(<ChatPanel session={s} link={link()} />);
    await s.send('go');
    await waitFor(() => expect(r.container.querySelectorAll('.chat-tool').length).toBe(2));
    const tools = [...r.container.querySelectorAll('.chat-tool')].map((e) => e.textContent);
    expect(tools[0]).toBe('This assistant is not allowed to use facts here');
    expect(tools[1]).toMatch(/did not work/);
  });
});

describe('a tool name that does not exist', () => {
  it('is shown calmly, not as a failed tool', async () => {
    const p = fake((_t, emit) => { emit({ type: 'tool', id: 'a', name: 'inspect' }); emit({ type: 'tool_result', id: 'a', ok: false }); });
    const s = session(p);
    const r = render(<ChatPanel session={s} link={link()} />);
    await s.send('go');
    await waitFor(() => expect(r.container.querySelectorAll('.chat-tool').length).toBe(1));
    const el = r.container.querySelector('.chat-tool')!;
    expect(el.textContent).toMatch(/not available \(inspect\)/);
    expect(el.getAttribute('data-state')).toBe('skipped');
  });
});

describe('the what-changed card', () => {
  const feat = (id: string, type: string, extra: Record<string, unknown> = {}) => ({ id, type, ...extra });
  it('lists what a turn added, changed and removed, with old and new values', () => {
    const before = [feat('F1', 'extrude', { depth: 10, name: 'Plate' }), feat('F2', 'hole', { diameter: 4 })];
    const after = [feat('F1', 'extrude', { depth: 12, name: 'Plate' }), feat('F3', 'fillet', { radius: 1 })];
    const c = turnCard(before, after, 5)!;
    expect(c.added).toEqual([{ id: 'F3', label: 'fillet' }]);
    expect(c.changed).toEqual([{ id: 'F1', label: 'Plate (extrude)', changes: [{ key: 'depth', from: '10', to: '12' }] }]);
    expect(c.removed).toEqual([{ id: 'F2', label: 'hole' }]);
    expect(turnCard(before, structuredClone(before), 5)).toBeNull();
  });

  it('shows the card after a turn, undoes it once, and refuses when the part moved on', async () => {
    let features: Array<Record<string, unknown>> = [feat('F1', 'extrude', { depth: 10 })];
    let len = 1; let undone = 0;
    const p = fake(() => { features = [...features, feat('F2', 'hole', { diameter: 5 })]; len = 2; });
    const s = createChatSession({
      provider: p, context: () => ({ selection: [], script: '' }), storage: mem(),
      turn: {
        begin: () => ({ features: structuredClone(features), historyLength: len }),
        end: (m) => turnCard(m.features, features, len),
        undo: async (m, c) => { if (len !== c.endLength) return false; features = m.features; len = m.historyLength; undone++; return true; },
      },
    });
    await s.send('add a hole');
    const card = s.items.value.find((i) => i.kind === 'changes');
    expect(card && card.kind === 'changes' && card.card.added.map((e) => e.id)).toEqual(['F2']);
    await s.undoTurn(card!.id);
    expect(undone).toBe(1);
    expect(s.items.value.find((i) => i.kind === 'changes')).toMatchObject({ undone: true });
    await s.undoTurn(card!.id);
    expect(undone).toBe(1);   // already undone: nothing more
    // a second turn, then the user edits, then Undo this turn is refused with a note
    await s.send('again');
    const card2 = s.items.value.filter((i) => i.kind === 'changes')[1]!;
    len = 9;
    await s.undoTurn(card2.id);
    expect(undone).toBe(1);
    expect(s.items.value[s.items.value.length - 1]).toMatchObject({ kind: 'note' });
  });
});

describe('Chat: who answers, who is linked, adding a model', () => {
  const reply = (extra: Record<string, unknown>) => (async () => new Response(JSON.stringify({ claude: ['sonnet'], providers: [], clients: [], presets: [], ...extra }), { status: 200 })) as unknown as typeof fetch;
  const mk = (extra: Record<string, unknown>, store = mem()) => createChatSession({
    provider: claudeCodeProvider({ endpoint: () => ({ port: 1, session: 'tok' }), fetch: reply(extra) }), context: () => ({ selection: [], script: '' }), storage: store });
  const DEEPSEEK = { providers: [{ id: 'deepseek', label: 'DeepSeek', models: ['deepseek-chat'] }] };
  const PRESETS = { presets: [{ id: 'deepseek', label: 'DeepSeek', keyEnv: 'DEEPSEEK_API_KEY' }, { id: 'kimi', label: 'Kimi', keyEnv: 'MOONSHOT_API_KEY' }] };

  it('says Claude Code answers by default, and the provider and model when one is chosen', async () => {
    const s = mk({ ...DEEPSEEK });
    await s.refreshModels();
    const { getByTestId } = render(<ChatPanel session={s} link={link()} />);
    expect(getByTestId('chat-answers').textContent).toBe('Answers come from: Claude Code on this computer (Sonnet).');
    s.setModel('deepseek:deepseek-chat');
    await waitFor(() => expect(getByTestId('chat-answers').textContent).toBe('Answers come from: DeepSeek (deepseek-chat), through the service on this computer.'));
  });
  it('says another agent is linked when the service saw an MCP client, and says nothing when none', async () => {
    const a = mk({ clients: [{ name: 'deepseek-app', agoSec: 5 }] }); await a.refreshModels();
    const r = render(<ChatPanel session={a} link={link()} />);
    expect(r.getByTestId('chat-linked').textContent).toContain('Another agent is linked: deepseek-app. It works in its own window');
    cleanup();
    const b = mk({}); await b.refreshModels();
    expect(render(<ChatPanel session={b} link={link()} />).queryByTestId('chat-linked')).toBeNull();
  });
  it('Add a model: says only Claude is set up, and gives both ways with a copyable snippet and the restart command', async () => {
    const s = mk({ ...PRESETS }); await s.refreshModels();
    const { getByTestId, getByLabelText } = render(<ChatPanel session={s} link={link()} />);
    expect(getByTestId('chat-addmodel-only').textContent).toBe('Only Claude models are set up here.');
    expect(getByTestId('chat-addmodel-env').textContent).toBe('DEEPSEEK_API_KEY=<your key>');
    expect(JSON.parse(getByTestId('chat-addmodel-json').textContent!)).toEqual({ providers: { deepseek: { apiKey: '<your key>' } } });
    expect(getByTestId('chat-addmodel-restart').textContent).toContain('--stop');
    fireEvent.change(getByLabelText('Provider'), { target: { value: 'ollama' } });
    await waitFor(() => expect(getByTestId('chat-addmodel-json').textContent).toContain('11434'));
  });
  it('with a provider set up it does not say only Claude is set up', async () => {
    const s = mk({ ...DEEPSEEK, ...PRESETS }); await s.refreshModels();
    expect(render(<ChatPanel session={s} link={link()} />).queryByTestId('chat-addmodel-only')).toBeNull();
  });
  it('preselects the model of the provider a linked agent is, only when nothing was chosen or saved', async () => {
    const extra = { ...DEEPSEEK, clients: [{ name: 'DeepSeek Desktop', agoSec: 3 }] };
    const a = mk(extra); await a.refreshModels();
    expect(a.model.value).toBe('deepseek:deepseek-chat');
    const saved = mem(); saved.setItem('cad.chat.model', 'opus');
    const b = mk(extra, saved); await b.refreshModels();
    expect(b.model.value).toBe('opus');
    const c = mk(extra); c.setModel('haiku'); await c.refreshModels();
    expect(c.model.value).toBe('haiku');
    const d = mk({ clients: [{ name: 'DeepSeek Desktop', agoSec: 3 }] }); await d.refreshModels();   // no key set up: stays on Claude
    expect(d.model.value).toBe('sonnet');
  });
  it('the privacy line names the provider that answers', async () => {
    const s = mk({ ...DEEPSEEK }); await s.refreshModels(); s.setModel('deepseek:deepseek-chat');
    const { container } = render(<ChatPanel session={s} link={link()} />);
    expect(container.querySelector('.chat-privacy summary')!.textContent).toBe('What is sent to DeepSeek');
  });
});
