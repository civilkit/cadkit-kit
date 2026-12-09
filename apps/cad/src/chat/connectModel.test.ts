import { beforeEach, describe, expect, it } from 'vitest';
import { chatDot, connectView, forgetServiceSeen, lastAgent, markServiceSeen, rememberAgent, serviceSeen } from './connectModel';

beforeEach(() => { localStorage.clear(); });
const err = (code: string) => ({ state: 'error', code, message: code }) as const;

describe('connectView', () => {
  it('never paired: the one-time setup; paired before: straight to the code', () => {
    expect(connectView({ state: 'off' }, false)).toBe('notSetUp');
    expect(connectView({ state: 'off' }, true)).toBe('waiting');
  });
  it('maps what the client and the service report to one view each', () => {
    expect(connectView({ state: 'connecting' }, true)).toBe('connecting');
    expect(connectView({ state: 'connected', since: 0, calls: 0 }, false)).toBe('connected');
    expect(connectView(err('bad_code'), true)).toBe('wrongCode');
    expect(connectView(err('bad_code'), true, { code: 'bad_code', hint: 'too many wrong codes: ask the agent for a new one' })).toBe('tooMany');
    expect(connectView(err('code_expired'), true)).toBe('expired');
    expect(connectView(err('no_pairing'), true)).toBe('noCode');
    expect(connectView(err('origin_not_allowed'), true)).toBe('wrongOrigin');
    expect(connectView(err('unreachable'), true)).toBe('unreachable');
    expect(connectView(err('http_500'), true)).toBe('unreachable');
    expect(connectView(err('lost'), true)).toBe('lost');
    expect(connectView(err('session_ended'), true)).toBe('lost');
    expect(connectView(err('lost'), true, null, true)).toBe('notRunning');   // nothing came back for 35 s
  });
});

describe('chatDot', () => {
  it('is a grey ring before setup, amber while waiting, green when connected and red on an error', () => {
    expect(chatDot({ state: 'off' }, false)).toBe('grey');
    expect(chatDot({ state: 'off' }, true)).toBe('amber');
    expect(chatDot({ state: 'connecting' }, true)).toBe('amber');
    expect(chatDot({ state: 'connected', since: 0, calls: 0 }, true)).toBe('green');
    expect(chatDot(err('lost'), true)).toBe('red');
  });
});

describe('what the browser remembers', () => {
  it('a service seen once hides the setup until it is forgotten; the agent tab is remembered', () => {
    expect(serviceSeen()).toBe(false);
    markServiceSeen();
    expect(serviceSeen()).toBe(true);
    forgetServiceSeen();
    expect(serviceSeen()).toBe(false);
    expect(lastAgent()).toBe('claude');
    rememberAgent('codex');
    expect(lastAgent()).toBe('codex');
  });
});
