// The small pieces a pull draws: the other meanings as chips, one line that says what is going on, the counter, and the note in a history row.
import type { JSX } from 'preact';
import { pairOf, tidy, type FacePull } from '@kit/live-view';
import { t } from '../i18n';
import { useSignals } from '../useSignals';
import { pullRow, type RowAfterPull } from './row';
import { meterNow, noteFor, pullDone, pullNow } from './state';

export function PullHint(): JSX.Element | null {
  useSignals(() => { pullNow.value; });
  const s = pullNow.value;
  if (!s) return null;
  const side = s.plans[s.chosen]?.sideEffects[0] ?? '';
  const [text, warn] = s.phase === 'looking' || s.unsure ? [t('pull.looking'), false] : s.phase === 'fixed' ? [s.reason ?? '', false] : s.phase === 'saving' ? [t('pull.saving'), false]
    : s.phase === 'ready' ? [`${t('pull.ready', { side: s.plans[s.chosen]?.moves?.length ? t('pull.along') : side ? side + '.' : '' }).trim()}${s.plans.length > 1 ? ' ' + t('pull.tab') : ''}`, false]
    : s.alone ? [t('pull.alone', { all: s.alone.count ? t('pull.allOf', { n: s.alone.count, what: s.alone.what ?? '' }).trim() : t('pull.all'), d: tidy(Math.abs(s.alone.d)) }), true]
    : s.picture === 'guess' ? [t('pull.guess'), true] : s.picture === 'none' || s.picture === 'near' ? [t('pull.wait'), true] : s.atEnd ? [t('pull.end'), true] : [t('pull.going'), false];
  return text ? <div class={'handle-hint pull-hint' + (warn ? ' warn' : '')} role="status">{text}</div> : null;
}

/** All equal shapes, or only the one under the hand: said before the pull, open during it (Tab), and still open to change after it. */
export function PullChoice({ pull }: { pull: FacePull }): JSX.Element | null {
  useSignals(() => { pullNow.value; pullDone.value; });
  const s = pullNow.value, done = pullDone.value, pair = done?.pair ?? (s && s.phase !== 'saving' ? pairOf(s.plans) : null);
  if (!pair) return null;
  const on = done ? done.chosen : pair.indexOf(s!.plans[s!.chosen]), { count, what } = pair[0], busy = done?.busy ?? false;
  const word = done ? (busy ? t('pull.changing') : t('pull.changed')) : t('pull.moves');
  const names = [count ? t('pull.allOf', { n: count, what: what ?? '' }).trim() : t('pull.all'), t('pull.one')];
  return (
    <div class="sizebox-about pull-choice" role="radiogroup" aria-label={word}>
      <span class="sizebox-about-title">{word}</span>
      {names.map((n, i) => (
        <button key={i} type="button" role="radio" aria-checked={i === on} class={i === on ? 'on' : ''} disabled={busy}
          onClick={() => void (done ? pull.instead(i) : pull.choose(s!.plans.indexOf(pair[i])))}>{n}</button>
      ))}
    </div>
  );
}

/** After a pull along a row of slots or fins: keep it, fit as many as go in, or spread the same number out. */
export function PullRow({ row }: { row: RowAfterPull }): JSX.Element | null {
  useSignals(() => { pullRow.value; });
  const x = pullRow.value;
  if (!x) return null;
  const word = x.what.replace(/^./, (c) => c.toUpperCase());
  return (
    <div class="sizebox-about pull-choice pull-row" role="radiogroup" aria-label={word}>
      <span class="sizebox-about-title">{word}</span>
      {x.ways.map((w, i) => (
        <button key={i} type="button" role="radio" aria-checked={i === x.chosen} class={i === x.chosen ? 'on' : ''} disabled={x.busy} title={t(`pull.row.${w.kind}.tip`)}
          onClick={() => void row.choose(i)}>{t(`pull.row.${w.kind}`, { n: w.count })}</button>
      ))}
    </div>
  );
}

export function PullMeanings({ pull }: { pull: FacePull }): JSX.Element | null {
  useSignals(() => { pullNow.value; pullDone.value; });
  const s = pullNow.value, pair = s && pairOf(s.plans), rest = s?.plans.filter((p) => !pair?.includes(p)) ?? [];
  if (!s || rest.length < (pair ? 1 : 2) || s.phase === 'saving') return null;
  return (
    <div class="sizebox-about pull-meanings" role="radiogroup" aria-label={t('pull.meanings')}>
      <span class="sizebox-about-title">{t('pull.meanings')}</span>
      {rest.map((p) => { const i = s.plans.indexOf(p); return <button key={p.id} type="button" role="radio" aria-checked={i === s.chosen} class={i === s.chosen ? 'on' : ''} title={p.sideEffects.join('. ')} onClick={() => void pull.choose(i)}>{p.label}</button>; })}
    </div>
  );
}

export function PullMeter(): JSX.Element | null {
  useSignals(() => { meterNow.value; });
  const m = meterNow.value;
  return m?.shown ? <div class="pull-meter" data-testid="pull-meter">{t('pull.meter', { shown: m.shown, share: Math.round(m.inTime * 100), typ: m.median < 10 ? m.median.toFixed(1) : Math.round(m.median) })}</div> : null;
}

function Note({ id }: { id: string }): JSX.Element | null {
  useSignals(() => { pullNow.value; });
  const n = noteFor(pullNow.value, id);
  return n ? <span class="row-live">{n.quiet ? `${n.name} ${tidy(n.to)}` : `${tidy(n.to)} ${n.unit}`}</span> : null;
}
export const liveNote = (id: string): JSX.Element => <Note id={id} />;
