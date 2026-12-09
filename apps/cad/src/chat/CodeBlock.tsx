// A block of text to paste or run: a title bar saying what to do with it and a Copy button (it reads Copied for two seconds), the text in a
// monospace box that scrolls sideways instead of breaking an address, and long blocks cut to four lines with "Show all of it". Copy always copies all of it.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { t } from '../i18n';

const CLIP_LINES = 4;

export function CodeBlock(p: { title: string; text: string; /** prose to paste to an agent: wraps at spaces only */ prose?: boolean; testid?: string }): JSX.Element {
  const [copied, setCopied] = useState(false);
  const [all, setAll] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const lines = p.text.split('\n').length;
  const clipped = lines > CLIP_LINES && !all;
  const copy = (): void => {
    try { void navigator.clipboard.writeText(p.text); } catch { /* no clipboard: the text is selectable */ }
    setCopied(true); clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div class={'chat-block' + (p.prose ? ' prose' : '')}>
      <div class="chat-block-bar">
        <span class="chat-block-title">{p.title}</span>
        <button type="button" class="chat-block-copy" data-testid={p.testid ? p.testid + '-copy' : undefined} onClick={copy}>{copied ? t('chat.copied') : t('chat.setup.copy')}</button>
      </div>
      <pre class={'chat-block-text' + (clipped ? ' clipped' : '')} data-testid={p.testid} tabIndex={0}>{p.text}</pre>
      {lines > CLIP_LINES ? <button type="button" class="chat-block-more" onClick={() => setAll(!all)}>{t(all ? 'chat.block.less' : 'chat.block.more')}</button> : null}
    </div>
  );
}
