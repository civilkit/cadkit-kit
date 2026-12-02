// "What's new in CadKit x.y": shown once after the app was updated, rising from the version link in the status bar. Closing it (X, Escape or Done) remembers the version.
import { useEffect, useState } from 'preact/hooks';
import { Callout, Icon } from '@kit/ui';
import { t } from './i18n';
import { appBuild, appVersion, buildText, versionLink } from './appVersion';

const KEY = 'cad.seenVersion';
const read = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const write = (v: string): void => { try { localStorage.setItem(KEY, v); } catch { /* private window: it shows again next time */ } };

/** Whether to show it: the version is known, someone used the app before (a first visit has nothing new to point at), and it is not the version they last saw. A first visit records the version silently. */
export function shouldShowWhatsNew(version: string | null, seen: string | null): boolean {
  return !!version && !!seen && seen !== version;
}

const parts = (v: string): number[] => v.split('.').map((x) => parseInt(x, 10) || 0);
const cmp = (a: string, b: string): number => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; } return 0; };

/** The released versions after the one last seen, up to the current one, oldest first. Previews and anything not x.y.z are ignored. */
export function releasesSince(versions: unknown, seen: string | null, current: string | null): string[] {
  if (!Array.isArray(versions) || !seen || !current) return [];
  return versions.filter((v): v is string => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v) && cmp(v, seen) > 0 && cmp(v, current) <= 0).sort(cmp);
}

/** The published list of released versions (whats-new/versions.json, written by the build); null when it cannot be read. */
async function loadVersions(): Promise<unknown> {
  try { const r = await fetch(new URL('whats-new/versions.json', document.baseURI), { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; }
}

export function WhatsNewCallout() {
  // version.json loads after the first render, and a signals-core signal does not re-render a component on its own: follow it explicitly
  const [v, setV] = useState<string | null>(appVersion.peek());
  useEffect(() => appVersion.subscribe(setV), []);
  const [closed, setClosed] = useState(false);
  const [versions, setVersions] = useState<unknown>(null);
  const seen = read();
  const show = !closed && shouldShowWhatsNew(v, seen);
  useEffect(() => { if (show) void loadVersions().then(setVersions); }, [show]);
  const since = releasesSince(versions, seen, v);
  if (v && !seen) write(v);
  if (closed || !shouldShowWhatsNew(v, seen)) return null;
  const href = versionLink(v)[0]?.href ?? '';
  const build = buildText(appBuild.peek());
  const done = () => { if (v) write(v); setClosed(true); };
  return (
    <Callout id="whats-new" anchor=".status a[href*='whats-new']" icon={<Icon name="sparkle" size={20} />} title={t('whatsnew.title', { version: v ?? '' })} closeLabel={t('whatsnew.close')} onClose={done} primary={{ label: t('whatsnew.done'), run: done }}>
      {since.length ? t('whatsnew.releases', { count: since.length, from: since[0], to: since[since.length - 1] }) : t('whatsnew.body')} <a href={href} target="_blank" rel="noopener" onClick={done}>{t('whatsnew.learn')}</a> {build ? <div class="callout-build" data-testid="whatsnew-build">{build}</div> : null}
    </Callout>
  );
}
