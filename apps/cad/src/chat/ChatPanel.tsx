import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import type { Signal } from '@preact/signals-core';
import type { LinkState } from '@kit/agent-link';
import { t } from '../i18n';
import { useSignals } from '../useSignals';
import type { ChatSession } from './chatSession';
import { shownFields, type CardEntry, type TurnCard } from './turnCard';
import { Connect, StatusHeader, useConnect } from './Connect';
import { AddModel, AnswersLine, LinkedAgents } from './ModelHelp';

export interface ChatLink {
  state: Signal<LinkState>;
  allowEdit: Signal<boolean>;
  connect(code: string): Promise<void>;
  setAllowEdit(v: boolean): void;
  /** One round trip to the service with this session (Test connection). */
  test?(): Promise<{ ok: true; ms: number } | { ok: false; code: string }>;
  /** Turn the link off. */
  disconnect?(): Promise<void>;
}

export { setupCommand, setupPrompt } from './connectCopy';

const KNOWN = ['state', 'screenshot', 'run_script', 'edit', 'selection', 'batch', 'undo', 'redo', 'docs', 'list_methods'];
const REAL = [...KNOWN, 'status', 'bodies', 'measure', 'clearance', 'interference', 'thickness', 'draft', 'dfm', 'section'];
const isKnownTool = (name: string): boolean => REAL.includes(name.replace(/^app_/, ''));
const toolLabel = (name: string): string => { const n = name.replace(/^app_/, ''); return KNOWN.includes(n) ? t(`chat.tool.${n}`) : t('chat.tool.other', { name }); };

/** The chat: the connect flow while no agent is linked (one view per state of the link), then the conversation under a status header. */
export function ChatPanel(p: { session: ChatSession; link: ChatLink; origin?: string }): JSX.Element {
  useSignals(() => { p.session.modelList.value; p.session.others.value; p.session.items.value; p.session.busy.value; p.session.model.value; p.session.context.value; p.link.state.value; p.link.allowEdit.value; });
  const s = p.session;
  const origin = p.origin ?? (typeof location !== 'undefined' ? location.origin : '');
  const c = useConnect(p.link, origin);
  const [text, setText] = useState('');
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { if (c.linked) void p.session.refreshModels(); }, [c.linked]);
  // an agent that connects after this page did (and a key added meanwhile) shows up without a reload: ask again every 20 s while the panel is open and idle
  useEffect(() => {
    if (!c.linked) return;
    const id = setInterval(() => { if (!p.session.busy.value && !document.hidden) void p.session.refreshModels(); }, 20_000);
    return () => clearInterval(id);
  }, [c.linked]);
  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight; }, [s.items.value]);
  const go = (): void => { const v = text; if (!v.trim() || s.busy.value) return; setText(''); void s.send(v); };
  if (!c.linked) return <Connect c={c} link={p.link} origin={origin} />;
  const ctx = s.context.value;
  const allow = p.link.allowEdit.value;
  return (
    <div class="chat-panel" data-testid="chat-panel">
      <StatusHeader c={c} link={p.link} />
      {c.how ? <div class="tb-note chat-how">{t('chat.how')}</div> : null}
      <div class="chat-head">
        <label class="chat-field"><span>{t('chat.model')}</span>
          <select aria-label={t('chat.model')} value={s.model.value} disabled={s.busy.value} onChange={(e) => s.setModel((e.currentTarget as HTMLSelectElement).value)}>
            {s.models.map((m) => <option key={m} value={m}>{s.modelName(m)}</option>)}
          </select></label>
        <button class="rb-btn" title={t('chat.new.tip')} data-testid="chat-new" onClick={() => s.newChat()}>{t('chat.new')}</button>
      </div>
      <AnswersLine session={s} />
      <LinkedAgents session={s} />
      <AddModel session={s} origin={origin} />
      <div class="chat-ctx" role="group" aria-label={t('chat.context')}>
        <span>{t('chat.context')}</span>
        {(['selection', 'view', 'comments'] as const).map((k) => (
          <label key={k} title={t(`chat.ctx.${k}.tip`)}><input type="checkbox" data-testid={`chat-ctx-${k}`} checked={ctx[k]} onChange={(e) => s.setContext({ [k]: (e.currentTarget as HTMLInputElement).checked })} /> {t(`chat.ctx.${k}`)}</label>
        ))}
      </div>
      <label class="chat-edit"><input type="checkbox" data-testid="chat-allow-edit" checked={allow} onChange={(e) => p.link.setAllowEdit((e.currentTarget as HTMLInputElement).checked)} /> {t('chat.edit')}</label>
      <div class="tb-note" data-tone={allow ? 'warn' : undefined}>{t(allow ? 'chat.edit.on' : 'chat.edit.off')}</div>
      <div class="chat-log" role="log" aria-live="polite" ref={log} data-testid="chat-log">
        {s.items.value.length === 0 ? <div class="tb-note">{t('chat.empty')}</div> : null}
        {s.items.value.map((i) => i.kind === 'changes'
          ? <ChangesCard key={i.id} card={i.card} undone={i.undone} busy={s.busy.value} onUndo={() => void s.undoTurn(i.id)} />
          : i.kind === 'tool'
          ? <div key={i.id} class="chat-tool" data-state={i.state === 'failed' && !isKnownTool(i.name) ? 'skipped' : i.state}>{i.state === 'denied' ? t('chat.tool.denied', { name: i.name.replace(/^app_/, '') }) : i.state === 'failed' && !isKnownTool(i.name) ? t('chat.tool.unknown', { name: i.name }) : i.state === 'failed' ? t('chat.tool.failed', { what: toolLabel(i.name) }) : toolLabel(i.name) + (i.state === 'running' ? '...' : '')}</div>
          : <div key={i.id} class={'chat-msg chat-' + i.kind} role={i.kind === 'error' ? 'alert' : undefined}>
              {i.kind === 'user' || i.kind === 'assistant' ? <b>{t(i.kind === 'user' ? 'chat.you' : 'chat.assistant')}</b> : null}
              <span class="chat-text">{i.text}</span>
            </div>)}
        {s.busy.value ? <div class="tb-note" data-testid="chat-working">{t('chat.working')}</div> : null}
      </div>
      <div class="chat-input">
        <textarea aria-label={t('chat.input')} placeholder={t('chat.input.placeholder')} rows={3} value={text} data-testid="chat-input"
          onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } e.stopPropagation(); }} />
        {s.busy.value
          ? <button class="rb-btn" data-testid="chat-stop" onClick={() => s.stop()}>{t('chat.stop')}</button>
          : <button class="rb-btn" data-testid="chat-send" disabled={!text.trim()} onClick={go}>{t('chat.send')}</button>}
      </div>
      <details class="chat-privacy tb-note"><summary>{s.answerer.kind === 'claude' ? t('chat.privacy.title') : t('chat.privacy.title.provider', { provider: s.answerer.provider })}</summary>{s.answerer.kind === 'claude' ? t('chat.privacy') : t('chat.privacy.provider', { provider: s.answerer.provider })}</details>
    </div>
  );
}

const fieldText = (c: { key: string; from?: string; to?: string }): string => (c.from !== undefined && c.to !== undefined ? `${c.key} ${c.from} → ${c.to}` : c.to !== undefined ? `${c.key} ${c.to}` : c.key);
function ChangesGroup(p: { title: string; entries: CardEntry[] }): JSX.Element | null {
  if (!p.entries.length) return null;
  return (
    <div class="chat-changes-group"><b>{p.title} ({p.entries.length})</b>
      <ul>{p.entries.map((e) => { const { shown, more } = shownFields(e); return (
        <li key={e.id}>{e.label}{shown.length ? <span class="chat-changes-fields"> — {shown.map(fieldText).join(', ')}{more ? ' ' + t('chat.changes.more', { n: more }) : ''}</span> : null}</li>); })}</ul>
    </div>
  );
}
/** After a turn that changed the part: what was added, changed and removed, and one Undo for the whole turn. */
function ChangesCard(p: { card: TurnCard; undone: boolean; busy: boolean; onUndo: () => void }): JSX.Element {
  return (
    <div class="chat-changes" data-testid="chat-changes" data-undone={p.undone ? 'true' : undefined}>
      <b>{t('chat.changes.title')}</b>
      <ChangesGroup title={t('chat.changes.added')} entries={p.card.added} />
      <ChangesGroup title={t('chat.changes.changed')} entries={p.card.changed} />
      <ChangesGroup title={t('chat.changes.removed')} entries={p.card.removed} />
      {p.undone ? <div class="tb-note">{t('chat.changes.undone')}</div>
        : <button class="rb-btn" data-testid="chat-undo-turn" title={t('chat.changes.undo.tip')} disabled={p.busy} onClick={p.onUndo}>{t('chat.changes.undo')}</button>}
    </div>
  );
}

