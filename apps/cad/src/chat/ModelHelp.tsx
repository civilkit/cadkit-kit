// Under the model choice: who answers here, whether another agent is linked, and how to add a model (the two ways, as text to copy).
import { useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { t } from '../i18n';
import type { ChatSession } from './chatSession';
import { addModelSnippets, claudeShort } from './modelInfo';
import { CodeBlock } from './CodeBlock';
import { restartCommand } from './connectCopy';

/** One line: what answers the next message. */
export function AnswersLine(p: { session: ChatSession }): JSX.Element {
  const a = p.session.answerer;
  return <div class="tb-note chat-answers" data-testid="chat-answers">{a.kind === 'claude' ? t('chat.answers.claude', { model: claudeShort(a.model) }) : t('chat.answers.provider', { provider: a.provider, model: a.model })}</div>;
}

/** The linked agents the service has seen, and that they work in their own window. */
export function LinkedAgents(p: { session: ChatSession }): JSX.Element | null {
  const names = [...new Set(p.session.others.value.clients.map((c) => c.name))];
  if (!names.length) return null;
  return <div class="tb-note chat-linked" data-testid="chat-linked">{t('chat.linked', { names: names.join(', ') })}</div>;
}

/** "Add a model": the two ways to give the service a key, a snippet to copy for each provider, and the restart command. */
export function AddModel(p: { session: ChatSession; origin: string }): JSX.Element {
  const snippets = addModelSnippets(p.session.others.value.presets.length ? p.session.others.value.presets : undefined);
  const [which, setWhich] = useState(snippets[0]!.id);
  const sn = snippets.find((s) => s.id === which) ?? snippets[0]!;
  const onlyClaude = p.session.others.value.providers.length === 0;
  return (
    <details class="chat-addmodel tb-note" data-testid="chat-addmodel" open={onlyClaude && p.session.others.value.clients.length > 0 ? true : undefined}>
      <summary>{t('chat.addmodel.title')}</summary>
      {onlyClaude ? <div data-testid="chat-addmodel-only">{t('chat.addmodel.only')}</div> : null}
      <div>{t('chat.addmodel.intro')}</div>
      <label class="chat-field"><span>{t('chat.addmodel.provider')}</span>
        <select aria-label={t('chat.addmodel.provider')} value={which} onChange={(e) => setWhich((e.currentTarget as HTMLSelectElement).value)}>
          {snippets.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select></label>
      {sn.env ? <CodeBlock title={t('chat.addmodel.env')} text={sn.env} testid="chat-addmodel-env" /> : null}
      <CodeBlock title={t('chat.addmodel.file')} text={sn.json} testid="chat-addmodel-json" />
      <CodeBlock title={t('chat.addmodel.restart')} text={restartCommand(p.origin)} testid="chat-addmodel-restart" />
    </details>
  );
}
