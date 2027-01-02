// Physics, accurate mode: the assembly's mates and masses solved as a mechanism (no contact between parts), saved as a study the timeline plays.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Button, ButtonRow, Note, NumField } from '@kit/ui';
import { t } from '../i18n';
import { ASSUMED_DENSITY, type Blocker, type Outcome } from './dynamics';
import type { MotionStore } from './store';

export function DynamicsSection({ store }: { store: MotionStore }): JSX.Element {
  const [duration, setDuration] = useState(3);
  const [running, setRunning] = useState(false);
  const [out, setOut] = useState<Outcome | null>(null);
  const names = (ids: string[]) => ids.map((id) => store.nameOf(id)).join(', ');
  const said = (b: Blocker) => t(`motion.dynamics.held.${b.why}`, { names: names(b.ids) });
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const run = async () => {
    setRunning(true);
    setOut(null);
    stop.current = new AbortController();
    try { setOut(await store.runDynamics(duration, stop.current.signal)); } finally { setRunning(false); }
  };
  return (
    <>
      <Note>{t('motion.dynamics.start')}</Note>
      <NumField
        name="dynamics.duration" label={t('motion.dynamics.duration')} value={duration} unit="s" plain min={0.1} max={20}
        onChange={(v) => { const n = Number(v); if (n > 0) setDuration(Math.min(n, 20)); }}
      />
      <ButtonRow>
        <Button kind="primary" disabled={running} onClick={() => void run()}>{t(running ? 'motion.dynamics.running' : 'motion.dynamics.run')}</Button>
        {running ? <Button onClick={() => stop.current?.abort()}>{t('motion.dynamics.cancel')}</Button> : null}
      </ButtonRow>
      {out?.kind === 'blocked' ? <div class="fedit-note" role="alert">{out.blockers.map((b) => <p key={b.why}>{said(b)}</p>)}</div> : null}
      {out?.kind === 'failed' ? <div class="fedit-note" role="alert">{t('motion.dynamics.failed')}{out.stop ? ` ${t(`motion.dynamics.stop.${out.stop}`)}` : ''}{out.message ? ` ${out.message}` : ''}</div> : null}
      {out?.kind === 'stale' ? <div class="fedit-note" role="alert">{t('motion.dynamics.stale')}</div> : null}
      {out?.kind === 'done' ? (
        <>
          <Note>{t('motion.dynamics.done', { sec: +out.duration.toFixed(2), name: t('motion.dynamics.runName') })}</Note>
          {out.stop ? <Note>{t(`motion.dynamics.stop.${out.stop}`)}{out.message ? ` ${out.message}` : ''}</Note> : null}
          {out.loose.length ? <Note>{t('motion.dynamics.loose', { names: names(out.loose) })}</Note> : null}
          {out.assumed.length ? <Note>{t('motion.dynamics.assumed', { density: ASSUMED_DENSITY, names: names(out.assumed) })}</Note> : null}
        </>
      ) : null}
    </>
  );
}
