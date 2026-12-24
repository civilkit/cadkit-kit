import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { signal } from '@preact/signals-core';
import type { LinkState } from '@kit/agent-link';
import '../i18n';
import { ChatPanel, type ChatLink } from './ChatPanel';
import { createChatSession } from './chatSession';
import { markServiceSeen, serviceSeen } from './connectModel';
import { codeComplete, parsePasted } from './CodeEntry';
import { mcpEntry, restartCommand, setupPrompt, startCommand } from './connectCopy';
import type { ChatProvider } from './types';

beforeEach(() => { localStorage.clear(); });
afterEach(cleanup);

const provider: ChatProvider = { id: 'fake', models: ['sonnet'], async send() {} };
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const sess = () => createChatSession({ provider, context: () => ({ selection: [], script: '' }), storage: mem() });
const CODE = '52311-ABCD-EFGH-JKMN-PQRS';
type Fail = { code: string; hint?: string };
function mkLink(init: LinkState = { state: 'off' }, fail?: Fail) {
  const state = signal<LinkState>(init);
  const calls: string[] = [];
  const l: ChatLink & { calls: string[]; fail: Fail | undefined } = {
    calls, fail, state, allowEdit: signal(false), setAllowEdit() {},
    async connect(code) {
      calls.push(code);
      if (l.fail) { state.value = { state: 'error', code: l.fail.code, message: l.fail.code }; throw Object.assign(new Error(l.fail.code), l.fail); }
      state.value = { state: 'connected', since: 0, calls: 0 };
    },
    test: vi.fn(async () => ({ ok: true as const, ms: 5 })),
    disconnect: vi.fn(async () => { state.value = { state: 'off' }; }),
  };
  return l;
}
const paste = (r: ReturnType<typeof render>, text = CODE) => fireEvent.paste(r.getByTestId('chat-code-0'), { clipboardData: { getData: () => text } });
const boxes = (r: ReturnType<typeof render>) => [0, 1, 2, 3, 4].map((i) => (r.getByTestId('chat-code-' + i) as HTMLInputElement).value);

describe('pairing code entry', () => {
  it('parses a pasted code with dashes, with spaces, in lower case, or without any separator', () => {
    const want = ['52311', 'ABCD', 'EFGH', 'JKMN', 'PQRS'];
    expect(parsePasted(CODE)).toEqual(want);
    expect(parsePasted(' 52311 abcd efgh jkmn pqrs\n')).toEqual(want);
    expect(parsePasted('52311ABCDEFGHJKMNPQRS')).toEqual(want);
    expect(parsePasted('ABCD')).toEqual(['ABCD', '', '', '', '']);
    expect(codeComplete(want)).toBe(true);
    expect(codeComplete(['52311', 'ABCD', 'EFGH', 'JKMN', 'PQR'])).toBe(false);
  });
  it('a paste into any box fills all five; typing fills a box and moves on; Enter connects', async () => {
    markServiceSeen();
    const l = mkLink();
    const r = render(<ChatPanel session={sess()} link={l} origin="http://localhost:5173" />);
    fireEvent.input(r.getByTestId('chat-code-0'), { target: { value: '52311' } });
    expect(document.activeElement).toBe(r.getByTestId('chat-code-1'));
    paste(r);
    expect(boxes(r)).toEqual(['52311', 'ABCD', 'EFGH', 'JKMN', 'PQRS']);
    fireEvent.keyDown(r.getByTestId('chat-code-4'), { key: 'Enter' });
    await waitFor(() => expect(l.calls).toEqual([CODE]));
  });
  it('Backspace in an empty box steps back to the box before', () => {
    markServiceSeen();
    const r = render(<ChatPanel session={sess()} link={mkLink()} origin="http://localhost:5173" />);
    fireEvent.input(r.getByTestId('chat-code-1'), { target: { value: 'ab' } });
    fireEvent.keyDown(r.getByTestId('chat-code-2'), { key: 'Backspace' });
    expect(document.activeElement).toBe(r.getByTestId('chat-code-1'));
  });
});

describe('everyday connect once a service has been paired', () => {
  it('opens on the code, not the install; the phrase for the agent is at the top, Setup is a small link', () => {
    markServiceSeen();
    const r = render(<ChatPanel session={sess()} link={mkLink()} origin="http://localhost:5173" />);
    expect(r.getByTestId('chat-status-title').textContent).toBe('Waiting for the pairing code');
    expect(r.queryByTestId('chat-prompt')).toBeNull();
    const first = r.container.querySelector('.chat-connect')!.children;
    expect(first[1].className).toContain('chat-agents');   // tabs, then the block with the phrase
    expect(r.getByTestId('chat-phrase').textContent).toBe('Pair with CivilKit CAD.');
    fireEvent.click(r.getByTestId('chat-setup-link'));
    expect(r.getByTestId('chat-prompt').textContent).toContain('git pull');
  });
  it('the agent tabs change the block and are remembered; the terminal tab shows the one command', () => {
    markServiceSeen();
    const r = render(<ChatPanel session={sess()} link={mkLink()} origin="http://localhost:5173" />);
    fireEvent.click(r.getByTestId('chat-agent-terminal'));
    expect(r.getByTestId('chat-cmd').textContent).toBe(startCommand('http://localhost:5173'));
    r.unmount();
    const r2 = render(<ChatPanel session={sess()} link={mkLink()} origin="http://localhost:5173" />);
    expect(r2.getByTestId('chat-agent-terminal').getAttribute('aria-selected')).toBe('true');
  });
  it('Copy puts the whole text on the clipboard and reads Copied', async () => {
    markServiceSeen();
    const write = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    const r = render(<ChatPanel session={sess()} link={mkLink()} origin="http://localhost:5173" />);
    fireEvent.click(r.getByTestId('chat-phrase-copy'));
    expect(write).toHaveBeenCalledWith('Pair with CivilKit CAD.');
    await waitFor(() => expect(r.getByTestId('chat-phrase-copy').textContent).toBe('Copied'));
  });
  it('a successful connect remembers that a service has been seen', async () => {
    const l = mkLink();
    const r = render(<ChatPanel session={sess()} link={l} origin="http://localhost:5173" />);
    expect(serviceSeen()).toBe(false);
    fireEvent.click(r.getByTestId('chat-setup-skip'));   // "I already have it running"
    paste(r);
    fireEvent.click(r.getByTestId('chat-link'));
    await waitFor(() => expect(r.getByTestId('chat-panel')).toBeTruthy());
    expect(serviceSeen()).toBe(true);
  });
});

describe('problems, one line each with its fix', () => {
  const run = async (fail: Fail, origin = 'http://localhost:5173') => {
    markServiceSeen();
    const r = render(<ChatPanel session={sess()} link={mkLink({ state: 'off' }, fail)} origin={origin} />);
    paste(r);
    fireEvent.click(r.getByTestId('chat-link'));
    await waitFor(() => expect(r.getByTestId('chat-problem')).toBeTruthy());
    return r;
  };
  it('wrong code: red header, the entry outlined, a one-line fix', async () => {
    const r = await run({ code: 'bad_code' });
    expect(r.getByTestId('chat-status').getAttribute('data-view')).toBe('wrongCode');
    expect(r.getByTestId('chat-problem').textContent).toContain('That code is not right.');
    expect(r.getByTestId('chat-problem').getAttribute('role')).toBe('alert');
    expect(r.container.querySelector('.chat-code')!.getAttribute('data-invalid')).toBe('true');
  });
  it('too many wrong tries, expired and no open code each say to ask the agent again', async () => {
    expect((await run({ code: 'bad_code', hint: 'too many wrong codes: ask the agent for a new one' })).getByTestId('chat-problem').textContent).toContain('cancelled after five wrong tries');
    cleanup();
    expect((await run({ code: 'code_expired' })).getByTestId('chat-problem').textContent).toContain('This code has expired.');
    cleanup();
    expect((await run({ code: 'no_pairing' })).getByTestId('chat-problem').textContent).toContain('No pairing code is open.');
  });
  it('the service refused this page: the two lines that restart it with the page address', async () => {
    const r = await run({ code: 'origin_not_allowed' }, 'https://app.example.com');
    expect(r.getByTestId('chat-problem').textContent).toContain('does not accept this page');
    expect(r.getByTestId('chat-cmd').textContent).toBe(restartCommand('https://app.example.com'));
    expect(r.getByTestId('chat-cmd').textContent).toContain('--allow-origin https://app.example.com');
    expect(r.queryByTestId('chat-agent-claude')).toBeNull();
  });
  it('unreachable: the start command, the Safari note, and Try again', async () => {
    const r = await run({ code: 'unreachable' });
    expect(r.getByTestId('chat-problem').textContent).toContain('Cannot reach the service');
    expect(r.getByTestId('chat-link').textContent).toBe('Try again');
    expect(r.container.textContent).toContain('In Safari');
  });
  it('unreachable from a hosted page also says the service may not accept the page, with the restart command', async () => {
    const r = await run({ code: 'unreachable' }, 'https://app.example.com');
    expect(r.getByTestId('chat-problem').textContent).toContain('may not accept this page');
    expect(r.getByTestId('chat-cmd').textContent).toContain('--allow-origin https://app.example.com');
  });
});

describe('connected header, Test connection and Disconnect', () => {
  it('shows Connected with what it can do, tests the link, and disconnects from the menu', async () => {
    const l = mkLink({ state: 'connected', since: 0, calls: 0 });
    const r = render(<ChatPanel session={sess()} link={l} origin="http://localhost:5173" />);
    expect(r.getByTestId('chat-status-title').textContent).toBe('Connected');
    expect(r.getByTestId('chat-status').textContent).toContain('can read only');
    fireEvent.click(r.getByTestId('chat-test'));
    await waitFor(() => expect(r.getByTestId('chat-testmsg').textContent).toBe('Connection OK · 5 ms'));
    fireEvent.click(r.getByTestId('chat-menu'));
    fireEvent.click(r.getByTestId('chat-disconnect'));
    await waitFor(() => expect(l.disconnect).toHaveBeenCalled());
    await waitFor(() => expect(r.getByTestId('chat-setup')).toBeTruthy());
    expect(r.getByTestId('chat-status').getAttribute('data-view')).toBe('waiting');   // it was paired: no install again
  });
  it('the menu is keyboard-operable: focus on its first item, arrows move, Esc closes back to the button, a click outside closes', () => {
    const r = render(<ChatPanel session={sess()} link={mkLink()} origin="http://localhost:5173" />);
    fireEvent.click(r.getByTestId('chat-menu'));
    const items = r.getAllByRole('menuitem');
    expect(items.every((b) => b.className === 'chat-menu-item')).toBe(true);
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);   // wraps
    fireEvent.keyDown(items[0], { key: 'Escape' });
    expect(r.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(r.getByTestId('chat-menu'));
    fireEvent.click(r.getByTestId('chat-menu'));
    fireEvent.mouseDown(document.body);
    expect(r.queryByRole('menu')).toBeNull();
  });
  it('a failed test says what to do', async () => {
    const l = mkLink({ state: 'connected', since: 0, calls: 0 });
    l.test = vi.fn(async () => ({ ok: false as const, code: 'unreachable' }));
    const r = render(<ChatPanel session={sess()} link={l} origin="http://localhost:5173" />);
    fireEvent.click(r.getByTestId('chat-test'));
    await waitFor(() => expect(r.getByTestId('chat-testmsg').textContent).toContain('No answer from the service'));
  });
});

describe('copy', () => {
  it('long prompts keep each address on a line of its own so none is broken', () => {
    const lines = setupPrompt('http://localhost:5173').split('\n');
    expect(lines.filter((x) => /https?:\/\//.test(x)).every((x) => /^https?:\/\/\S+$/.test(x))).toBe(true);
  });
  it('the agent entries name the page origin only when the service must be told about it', () => {
    expect(mcpEntry('claude', 'http://localhost:5173').text).not.toContain('--allow-origin');
    expect(mcpEntry('claude', 'https://app.example.com').text).toContain('--allow-origin https://app.example.com');
    expect(mcpEntry('codex', 'https://app.example.com').text).toContain('"--allow-origin", "https://app.example.com"');
    expect(JSON.parse(mcpEntry('other', 'https://app.example.com').text).mcpServers['ck-cad'].args).toContain('--allow-origin');
  });
});
