// The Chat tab while no agent is linked, and the status header over the conversation once one is. One view per state of the link
// (connectModel.ts): the header says what state it is in, the body shows only what that state needs, and the primary thing to run or say
// is at the top in a code block. The long install runs once per computer; after a service has been paired it hides behind a small Setup link.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { t } from '../i18n';
import { Tip } from '@kit/ui';
import type { ChatLink } from './ChatPanel';
import { AGENTS, LOST_MS, chatDot, connectView, lastAgent, markServiceSeen, rememberAgent, serviceSeen, type Agent, type ConnectView, type Dot, type LinkError } from './connectModel';
import { PAIR_PHRASE, isLocalOrigin, mcpEntry, oneStepPerLine, restartCommand, setupCommand, setupPrompt, startCommand } from './connectCopy';
import { CodeBlock } from './CodeBlock';
import { CodeEntry, codeComplete, emptyParts, joinCode } from './CodeEntry';

/** **bold** pieces of a string (the problem lines lead with what is wrong). */
export function Rich(p: { text: string }): JSX.Element {
  return <>{p.text.split('**').map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</>;
}

export interface Connect {
  linked: boolean;
  view: ConnectView;
  dot: Dot;
  ever: boolean;
  err: LinkError | null;
  parts: string[];
  setParts(p: string[]): void;
  agent: Agent;
  setAgent(a: Agent): void;
  how: boolean;
  setHow(v: boolean): void;
  menu: boolean;
  setMenu(v: boolean): void;
  forceSetup: boolean;
  setForceSetup(v: boolean): void;
  testMsg: string | null;
  connect(): Promise<void>;
  /** Already set up on this computer: leave the one-time path and go to the code. */
  skipSetup(): void;
  test(): Promise<void>;
  disconnect(): Promise<void>;
  allowEdit: boolean;
}

/** All the state of the connect flow in one place, shared by the header and the body. */
export function useConnect(link: ChatLink, _origin: string): Connect {
  const st = link.state.value;
  const [ever, setEver] = useState(serviceSeen);
  const [err, setErr] = useState<LinkError | null>(null);
  const [parts, setParts] = useState<string[]>(emptyParts);
  const [agent, setAgentState] = useState<Agent>(lastAgent);
  const [how, setHow] = useState(false);
  const [menu, setMenu] = useState(false);
  const [forceSetup, setForceSetup] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [lostLong, setLostLong] = useState(false);
  const linked = st.state === 'connected';
  useEffect(() => { if (linked) { markServiceSeen(); setEver(true); setErr(null); setForceSetup(false); setParts(emptyParts()); } else setTestMsg(null); }, [linked]);
  const lost = st.state === 'error' && (st.code === 'lost' || st.code === 'session_ended');
  useEffect(() => {
    setLostLong(false);
    if (!lost) return;
    const id = setTimeout(() => setLostLong(true), LOST_MS);
    return () => clearTimeout(id);
  }, [lost]);
  const view = linked ? 'connected' : forceSetup ? 'notSetUp' : connectView(st, ever, err, lostLong);
  return {
    linked, view, dot: chatDot(st, ever), ever, err, parts, setParts, agent, how, setHow, menu, setMenu, forceSetup, setForceSetup, testMsg,
    allowEdit: link.allowEdit.value,
    setAgent: (a) => { rememberAgent(a); setAgentState(a); },
    connect: async () => {
      setForceSetup(false);
      try { await link.connect(joinCode(parts)); }
      catch (e) { const x = e as { code?: string; hint?: string }; setErr({ code: x.code ?? 'failed', ...(x.hint ? { hint: x.hint } : {}) }); }
    },
    test: async () => {
      setMenu(false);
      if (!link.test) return;
      const r = await link.test();
      setTestMsg(r.ok ? t('chat.test.ok', { ms: r.ms }) : t('chat.test.failed', { code: r.code }));
    },
    skipSetup: () => { markServiceSeen(); setEver(true); setForceSetup(false); },
    disconnect: async () => { setMenu(false); setErr(null); await link.disconnect?.(); },
  };
}

const titleOf = (v: ConnectView, allowEdit: boolean): [string, string] => {
  switch (v) {
    case 'notSetUp': return [t('chat.status.notSetUp'), t('chat.status.notSetUp.sub')];
    case 'waiting': return [t('chat.status.waiting'), t('chat.status.waiting.sub')];
    case 'connecting': return [t('chat.status.connecting'), ''];
    case 'connected': return [t('chat.status.connected'), t(allowEdit ? 'chat.status.connected.edit' : 'chat.status.connected.view')];
    case 'wrongCode': case 'tooMany': return [t('chat.status.error'), t('chat.status.wrongCode.sub')];
    case 'expired': return [t('chat.status.error'), t('chat.status.expired.sub')];
    case 'noCode': return [t('chat.status.error'), t('chat.status.noCode.sub')];
    case 'wrongOrigin': return [t('chat.status.error'), t('chat.status.wrongOrigin.sub')];
    case 'unreachable': return [t('chat.status.error'), t('chat.status.unreachable.sub')];
    case 'lost': return [t('chat.status.lost'), t('chat.status.lost.sub')];
    case 'notRunning': return [t('chat.status.notRunning'), t('chat.status.notRunning.sub')];
  }
};

/** Status dot, title and one small line; Test when connected; a menu with the rest. */
export function StatusHeader(p: { c: Connect; link: ChatLink }): JSX.Element {
  const { c } = p;
  const [title, sub] = titleOf(c.view, c.allowEdit);
  const menuRef = useRef<HTMLDivElement>(null), menuBtn = useRef<HTMLButtonElement>(null);
  // the menu takes the focus on its first item (whichever items it has); a click outside closes it
  useEffect(() => {
    if (!c.menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const away = (e: MouseEvent) => { const n = e.target as Node; if (!menuRef.current?.contains(n) && !menuBtn.current?.contains(n)) c.setMenu(false); };
    addEventListener('mousedown', away, true);
    return () => removeEventListener('mousedown', away, true);
  }, [c.menu]);
  const menuKeys = (e: KeyboardEvent) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); c.setMenu(false); menuBtn.current?.focus(); }
    else if (e.key === 'Tab') c.setMenu(false);
    else if (items.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[n].focus();
    }
  };
  return (
    <div class="chat-status-wrap">
      <div class="chat-status" data-testid="chat-status" data-view={c.view} role="status">
        <span class="chat-dot" data-state={c.dot} aria-hidden="true" />
        <span class="chat-status-text"><b data-testid="chat-status-title">{title}</b>{sub ? <small>{sub}</small> : null}</span>
        {c.linked && p.link.test ? <button type="button" class="chat-mini" data-testid="chat-test" onClick={() => void c.test()}>{t('chat.test')}</button> : null}
        <Tip label={t('chat.menu')} side="bottom"><button type="button" ref={menuBtn} class="chat-mini chat-menu-btn" data-testid="chat-menu" aria-haspopup="menu" aria-expanded={c.menu} aria-label={t('chat.menu')} onClick={() => c.setMenu(!c.menu)}>{'⋯'}</button></Tip>
      </div>
      {c.menu ? (
        <div class="chat-menu" role="menu" aria-label={t('chat.menu')} ref={menuRef} onKeyDown={menuKeys}>
          {c.linked && p.link.test ? <button type="button" class="chat-menu-item" role="menuitem" onClick={() => void c.test()}>{t('chat.menu.test')}</button> : null}
          {c.linked && p.link.disconnect ? <button type="button" class="chat-menu-item" role="menuitem" data-testid="chat-disconnect" onClick={() => void c.disconnect()}>{t('chat.menu.disconnect')}</button> : null}
          <button type="button" class="chat-menu-item" role="menuitem" data-testid="chat-menu-setup" onClick={() => { c.setMenu(false); c.setForceSetup(true); }}>{t('chat.menu.setup')}</button>
          <button type="button" class="chat-menu-item" role="menuitem" onClick={() => { c.setMenu(false); c.setHow(true); }}>{t('chat.menu.how')}</button>
        </div>
      ) : null}
      {c.testMsg ? <div class="chat-testmsg" role="status" data-testid="chat-testmsg">{c.testMsg}</div> : null}
    </div>
  );
}

const agentName = (a: Agent): string => (a === 'claude' ? t('chat.agent.claude') : a === 'codex' ? t('chat.agent.codex') : a === 'other' ? t('chat.agent.other') : t('chat.agent.terminal'));

function AgentTabs(p: { value: Agent; onChange(a: Agent): void }): JSX.Element {
  return (
    <div class="chat-agents" role="tablist" aria-label={t('chat.agent.label')}>
      {AGENTS.map((a) => <button key={a} type="button" role="tab" data-testid={'chat-agent-' + a} aria-selected={p.value === a} class={p.value === a ? 'on' : ''}
        onClick={() => p.onChange(a)}>{agentName(a)}</button>)}
    </div>
  );
}

function Step(p: { n: number; title: string; children: ComponentChildren }): JSX.Element {
  return <section class="chat-step" data-step={p.n}><div class="chat-step-n">{t('chat.setup.step', { n: p.n })}</div><h4>{p.title}</h4>{p.children}</section>;
}

/** The one-time path: three steps, one on screen at a time. */
function Setup(p: { c: Connect; origin: string; onEnter: ComponentChildren }): JSX.Element {
  const [step, setStep] = useState(1);
  const { c } = p;
  const terminal = c.agent === 'terminal';
  return (
    <div class="chat-setup-steps">
      <AgentTabs value={c.agent} onChange={c.setAgent} />
      {c.agent === 'codex' ? <div class="tb-note" data-testid="chat-codex-note">{t('chat.setup.codexNote')}</div> : null}
      {step === 1 ? (
        <Step n={1} title={t('chat.setup.s1')}>
          {terminal ? <CodeBlock title={t('chat.setup.s1.terminal')} text={oneStepPerLine(setupCommand(p.origin))} testid="chat-cmd" />
            : <CodeBlock title={t('chat.setup.s1.paste', { agent: agentName(c.agent) })} text={setupPrompt(p.origin)} prose testid="chat-prompt" />}
          <div class="tb-note">{t('chat.setup.s1.note')}</div>
          <div class="chat-actions"><button type="button" class="chat-primary" data-testid="chat-next" onClick={() => setStep(2)}>{t('chat.setup.next')}</button></div>
        </Step>
      ) : step === 2 ? (
        <Step n={2} title={t('chat.setup.s2')}>
          {terminal ? <div class="tb-note">{t('chat.setup.s2.terminal')}</div> : <>
            <div class="tb-note">{t('chat.setup.s2.note')}</div>
            <CodeBlock title={mcpEntry(c.agent, p.origin).title} text={mcpEntry(c.agent, p.origin).text} testid="chat-mcp" />
            <div class="tb-note chat-unverified">{t('chat.setup.s2.unverified')}</div>
          </>}
          <div class="chat-actions"><button type="button" class="chat-ghost" onClick={() => setStep(1)}>{t('chat.setup.back')}</button><button type="button" class="chat-primary" data-testid="chat-next" onClick={() => setStep(3)}>{t('chat.setup.next')}</button></div>
        </Step>
      ) : (
        <Step n={3} title={t('chat.setup.s3')}>
          <div class="tb-note">{t('chat.setup.s3.note')}</div>
          {p.onEnter}
          <div class="chat-actions"><button type="button" class="chat-ghost" onClick={() => setStep(2)}>{t('chat.setup.back')}</button></div>
        </Step>
      )}
    </div>
  );
}

const PROBLEM: Partial<Record<ConnectView, string>> = {
  wrongCode: 'chat.problem.wrongCode', tooMany: 'chat.problem.tooMany', expired: 'chat.problem.expired', noCode: 'chat.problem.noCode',
  wrongOrigin: 'chat.problem.wrongOrigin', unreachable: 'chat.problem.unreachable', lost: 'chat.problem.lost', notRunning: 'chat.problem.notRunning',
};

/** The body for every state but "connected" (the conversation takes over then). */
export function Connect(p: { c: Connect; link: ChatLink; origin: string }): JSX.Element {
  const { c } = p;
  const v = c.view;
  const busy = v === 'connecting';
  const problem = PROBLEM[v];
  const needsOrigin = v === 'wrongOrigin' || (v === 'unreachable' && !isLocalOrigin(p.origin));
  const terminal = c.agent === 'terminal';
  const entry = (
    <div class="chat-entry">
      <div class="chat-entry-title">{t('chat.pair.title')}</div>
      <div class="tb-note">{t('chat.pair.hint')}</div>
      <CodeEntry parts={c.parts} onChange={c.setParts} onSubmit={() => { if (codeComplete(c.parts) && !busy) void c.connect(); }} disabled={busy}
        invalid={v === 'wrongCode' || v === 'tooMany'} errorId="chat-problem" autoFocus={v !== 'notSetUp'} />
      <div class="chat-actions">
        <button type="button" class="chat-primary" data-testid="chat-link" disabled={busy || !codeComplete(c.parts)} onClick={() => void c.connect()}>
          {busy ? t('chat.status.connecting') : v === 'wrongOrigin' || v === 'unreachable' || v === 'lost' || v === 'notRunning' ? t('chat.pair.retry') : t('chat.pair.connect')}</button>
        <span class="tb-note">{t('chat.pair.paste')}</span>
      </div>
    </div>
  );
  return (
    <div class="chat-panel chat-connect" data-testid="chat-setup" data-view={v}>
      <StatusHeader c={c} link={p.link} />
      {v === 'notSetUp' ? <Setup c={c} origin={p.origin} onEnter={entry} /> : (
        <>
          {problem ? <div id="chat-problem" class="chat-problem" role="alert" data-testid="chat-problem"><Rich text={t(problem)} />{v === 'unreachable' && needsOrigin ? <div>{t('chat.problem.unreachableOrigin')}</div> : null}</div> : null}
          {needsOrigin
            ? <CodeBlock title={t('chat.start.restart')} text={restartCommand(p.origin)} testid="chat-cmd" />
            : <>
                <AgentTabs value={c.agent} onChange={c.setAgent} />
                {terminal ? <CodeBlock title={t('chat.pair.terminal')} text={startCommand(p.origin)} testid="chat-cmd" />
                  : <CodeBlock title={t('chat.pair.say', { agent: agentName(c.agent) })} text={PAIR_PHRASE} testid="chat-phrase" />}
              </>}
          {v === 'unreachable' ? <div class="tb-note">{t('chat.problem.safari')}</div> : null}
          {entry}
        </>
      )}
      <details class="chat-how-d tb-note" open={c.how} onToggle={(e) => c.setHow((e.currentTarget as HTMLDetailsElement).open)}><summary>{t('chat.how.title')}</summary>{t('chat.how')}</details>
      {v !== 'notSetUp' && c.ever ? <button type="button" class="chat-link-btn" data-testid="chat-setup-link" onClick={() => c.setForceSetup(true)}>{t('chat.setup.link')}</button> : null}
      {v === 'notSetUp' ? <button type="button" class="chat-link-btn" data-testid="chat-setup-skip" onClick={c.skipSetup}>{t('chat.setup.skip')}</button> : null}
    </div>
  );
}
