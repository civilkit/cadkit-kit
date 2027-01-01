// @vitest-environment jsdom
// The What's new page's folds: the newest releases open, older ones in closed months, no poster loaded for a closed section, a link opens what it names.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
// @ts-expect-error plain .mjs module without types
import { MIN_CLIPS, anchor, openCount, parseChangelog, posterOf, renderPage } from './make_whats_new.mjs';

const repo = resolve(__dirname, '..');
const changelog = readFileSync(join(repo, 'CHANGELOG.md'), 'utf8');
const highlights = JSON.parse(readFileSync(join(repo, 'docs', 'whats-new', 'highlights.json'), 'utf8'));
const page: string = renderPage(changelog, highlights);
const releases = parseChangelog(changelog) as Array<{ version: string; date: string }>;
const OPEN_RELEASES: number = openCount(highlights, releases, 1);   // the releases open by default

/** The page in a jsdom document with its inline script run, at `hash`. */
function load(hash = ''): Document {
  const doc = new DOMParser().parseFromString(page.replace(/<script src[^>]*><\/script>/g, ''), 'text/html');
  const win = window as unknown as { eval(s: string): void };
  document.documentElement.innerHTML = doc.documentElement.innerHTML.replace(/<script>[\s\S]*?<\/script>/g, '');
  history.replaceState(null, '', '/whats-new/' + hash);
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1];
  Element.prototype.scrollIntoView = () => {};
  win.eval(script);
  return document;
}

describe('the folds of the What\'s new page', () => {
  it('opens the newest releases with a real poster each, and puts every older one in a closed month, newest month first', () => {
    const doc = new DOMParser().parseFromString(page, 'text/html');
    const open = [...doc.querySelectorAll('section.release')].filter((s) => !s.closest('details.month'));
    expect(open.flatMap((s) => [...s.querySelectorAll('video')]).length).toBeGreaterThanOrEqual(MIN_CLIPS);   // at least 12 clips on screen by default
    expect(open.map((s) => s.id)).toEqual(releases.slice(0, OPEN_RELEASES).map((r) => anchor(r.version)));
    for (const s of open) expect(s.querySelector('h2')).not.toBeNull();   // a heading, not folded
    const months = [...doc.querySelectorAll('details.month')];
    expect(months.length).toBeGreaterThan(0);
    expect(months.every((m) => !m.hasAttribute('open'))).toBe(true);
    const ids = months.flatMap((m) => [...m.querySelectorAll('section.release')].map((s) => s.id));
    expect(ids).toEqual(releases.slice(OPEN_RELEASES).map((r) => anchor(r.version)));   // all of them, in order
    const keys = months.map((m) => m.id.replace('m-', ''));
    expect(keys).toEqual([...keys].sort().reverse().filter((k) => k !== 'earlier').concat(keys.includes('earlier') ? ['earlier'] : []));
    for (const m of months) expect(m.querySelector(':scope > summary h3')).not.toBeNull();   // the summary holds the heading and is focusable
  });
  it('loads no poster for a closed section: open sections have poster, folded ones data-poster', () => {
    const doc = new DOMParser().parseFromString(page, 'text/html');
    const inMonths = [...doc.querySelectorAll('details.month video')];
    expect(inMonths.length).toBeGreaterThan(0);
    expect(inMonths.every((v) => !v.hasAttribute('poster') && v.hasAttribute('data-poster'))).toBe(true);
    const top = [...doc.querySelectorAll('section.release')].filter((s) => !s.closest('details.month')).flatMap((s) => [...s.querySelectorAll('video')]);
    expect(top.length).toBeGreaterThan(0);
    expect(top.every((v) => v.hasAttribute('poster') && !v.hasAttribute('data-poster'))).toBe(true);
  });
  it('uses the WebP poster when there is one', () => {
    expect(posterOf('arc-length')).toBe('posters/arc-length.webp');
    expect(posterOf('no-such-clip')).toBe('');
    expect(page).not.toMatch(/poster="posters\/[^"]+\.png"/);   // every poster on the page is a WebP (the PNG is the original, kept for the recorder)
  });
});

describe('the look of the page', () => {
  const doc = new DOMParser().parseFromString(page, 'text/html');
  it('marks the newest release as the latest, once', () => {
    expect(doc.querySelectorAll('.badge')).toHaveLength(1);
    expect(doc.querySelector('section.release.latest h2 .badge')!.textContent).toBe('Latest');
    expect(doc.querySelector('section.release.latest')!.id).toBe(anchor(releases[0].version));
  });
  it('has a jump bar whose links all land on something, and keeps every version reachable', () => {
    const links = [...doc.querySelectorAll('nav.jump a')].map((a) => a.getAttribute('href')!.slice(1));
    expect(links.length).toBeGreaterThan(1);
    for (const id of links) expect(doc.getElementById(id), id).not.toBeNull();
    const all = [...doc.querySelectorAll('details.allv a')].map((a) => a.getAttribute('href')!.slice(1));
    expect(all).toEqual(releases.map((r) => anchor(r.version)));
  });
  it('shows an older release as a row: version, date, a one-line title and the number of changes', () => {
    const row = doc.querySelector('details.month details.rel > summary')!;
    expect(row.querySelector('h3 .v')!.textContent).toMatch(/^\d+\.\d+\.\d+$/);
    expect(row.querySelector('h3 time')).not.toBeNull();
    expect(row.querySelector('.t')!.textContent!.length).toBeGreaterThan(3);
    expect(row.querySelector('.c')!.textContent).toMatch(/^\d+ changes?$/);
  });
  it('uses the site colours and adds no font or image', () => {
    const css = /<style>([\s\S]*?)<\/style>/.exec(page)![1];
    expect(css).toMatch(/var\(--line\)/);
    expect(css).not.toMatch(/@font-face|url\(/);
    expect(/transition|animation/.test(css)).toBe(false);   // nothing moves, so reduced motion needs no rule
  });
});

describe('the script of the page', () => {
  // a release with clips in a folded month
  const target = (() => {
    const doc = new DOMParser().parseFromString(page, 'text/html');
    const s = [...doc.querySelectorAll('details.month section.release')].find((x) => x.querySelector('details.rel') && x.querySelector('video[data-poster]'))!;
    return { id: s.id, month: s.closest('details.month')!.id, clip: s.querySelector('article.card')!.id };
  })();
  it('opens nothing and swaps no poster without a link', () => {
    const doc = load('');
    expect(doc.querySelectorAll('details.month[open], details.rel[open]').length).toBe(0);
    expect(doc.querySelectorAll('video[data-poster]').length).toBeGreaterThan(0);
  });
  it('a link to a release opens its month and the release, and only its posters load', () => {
    const before = new DOMParser().parseFromString(page, 'text/html').querySelectorAll('details.month video[data-poster]').length;
    const doc = load('#' + target.id);
    expect(doc.getElementById(target.month)!.hasAttribute('open')).toBe(true);
    expect(doc.getElementById(target.id)!.querySelector('details.rel')!.hasAttribute('open')).toBe(true);
    expect(doc.querySelectorAll('details.month[open]').length).toBe(1);
    const swapped = [...doc.querySelectorAll('video[poster]')].filter((v) => v.closest('details.month'));
    expect(swapped.length).toBeGreaterThan(0);
    expect(swapped.every((v) => v.closest('section.release')!.id === target.id || v.closest('section.inmonth'))).toBe(true);   // the target's, and the month's open releases
    expect(doc.querySelectorAll('details.month video[data-poster]').length).toBe(before - swapped.length);
  });
  it('a link to a clip opens the release that holds it', () => {
    const doc = load('#' + target.clip);
    expect(doc.getElementById(target.clip)!.closest('details.rel')!.hasAttribute('open')).toBe(true);
    expect(doc.getElementById(target.clip)!.closest('details.month')!.hasAttribute('open')).toBe(true);
  });
  it('opening a month shows at least 12 clips, loads nothing for its folded rows, and "Show all clips" opens the rest', () => {
    const doc = load('');
    const m = doc.getElementById(target.month) as HTMLDetailsElement;
    m.open = true; m.dispatchEvent(new Event('toggle'));
    expect(m.querySelectorAll('section.inmonth video[poster]').length).toBeGreaterThanOrEqual(MIN_CLIPS);   // opening a month shows at least 12 clips
    expect(m.querySelectorAll('details.rel video[poster]').length).toBe(0);   // its folded rows still load nothing
    const rel = m.querySelector('details.rel') as HTMLDetailsElement;
    rel.open = true; rel.dispatchEvent(new Event('toggle'));
    expect(rel.querySelectorAll('video[data-poster]').length).toBe(0);
    (m.querySelector('[data-showall]') as HTMLButtonElement).click();
    expect(m.querySelectorAll('details.rel:not([open])').length).toBe(0);
    expect(m.querySelectorAll('video[data-poster]').length).toBe(0);
    expect(m.querySelector('[data-showall]')).toBeNull();
  });
  it('a month with fewer clips than 12 has no "Show all" button and no folded rows', () => {
    const doc = new DOMParser().parseFromString(page, 'text/html');
    for (const m of doc.querySelectorAll('details.month')) expect(!!m.querySelector('[data-showall]')).toBe(!!m.querySelector('details.rel'));
  });
});

describe('clips off screen', () => {
  it('a clip far off screen is emptied so the tab does not keep hundreds of players, and filled again when it comes back', () => {
    const watchers: Array<{ cb: (e: unknown[]) => void; margin?: string }> = [];
    const w = window as unknown as Record<string, unknown>;
    w.IntersectionObserver = class { constructor(cb: (e: unknown[]) => void, o: { rootMargin?: string }) { watchers.push({ cb, margin: o?.rootMargin }); } observe() {} };
    w.matchMedia = () => ({ matches: false });
    let loads = 0;
    HTMLMediaElement.prototype.load = () => { loads++; };
    HTMLMediaElement.prototype.pause = () => {};
    const v = load().querySelector('video[data-autoplay]') as HTMLVideoElement;
    const near = watchers.find((x) => x.margin)!;
    const srcs = () => [...v.querySelectorAll('source')].map((s) => s.getAttribute('src'));
    const had = srcs();
    near.cb([{ target: v, isIntersecting: false }]);
    expect(srcs()).toEqual(had.map(() => null));
    expect(loads).toBe(1);
    near.cb([{ target: v, isIntersecting: true }]);
    expect(srcs()).toEqual(had);
    expect(loads).toBe(2);
    delete w.IntersectionObserver;
  });
});
