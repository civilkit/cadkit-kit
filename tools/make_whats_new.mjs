#!/usr/bin/env node
// Writes the static "What's new" page, apps/cad/public/whats-new/index.html (served at /cad/whats-new/).
//   node tools/make_whats_new.mjs            write the page
//   node tools/make_whats_new.mjs --check    fail if the file on disk differs from what would be written now
//
// Inputs: CHANGELOG.md ("## 0.5.0 - 2026-11-10" starts a release; its entries are "- **Title.** text") and docs/whats-new/highlights.json
// (per version: id, title and blurb of each highlight, and optionally guide and guideText: a /docs/cad/ path to the user guide section that explains how to do it, and its link text, shown as a "How to" line). The page lists every release, newest first: the highlights of that version with a
// short clip each when the clip files exist (apps/cad/public/whats-new/clips/<id>.webm and .mp4, poster posters/<id>.png), then one line
// per changelog entry (its title and first sentence; the full text is in CHANGELOG.md) under "All changes". The page looks right without any clip. Highlights for the coming release go under the key
// "Unreleased"; they stay off the page until tools/release.mjs gives the release its version (rename the key then).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteFooter, siteHeadLinks, siteHeader } from './pages/siteChrome.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PAGE_DIR = join(repo, 'apps', 'cad', 'public', 'whats-new');
const SITE = 'https://civilkit.io/cad/';
const CANONICAL = `${SITE}whats-new/`;
const TITLE = "What's new in CivilKit CAD: release notes with short clips";
const DESCRIPTION = 'Release notes for every CivilKit CAD version, with short looping clips: sheet metal, SolidWorks import, sketch tools, libraries and more.';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** The "How to" line of a highlight: a link to the part of the user guide that covers it. h.guide is a site path ("/docs/cad/<page>/#<anchor>");
 *  h.guideText is the link text (default "User guide"). Anything but a path inside /docs/ is ignored, and a highlight without a guide has no line. */
export function howTo(h) {
  const g = h?.guide;
  if (typeof g !== 'string' || !/^\/docs\/[^\s"'<>\\]*$/.test(g) || g.startsWith('//')) return '';
  const text = typeof h.guideText === 'string' && h.guideText.trim() ? h.guideText.trim() : 'User guide';
  return `<p class="howto">How to: <a href="${esc(g)}">${esc(text)}</a></p>`;
}
export const anchor = (v) => `v${v.replace(/\./g, '-')}`;

/** The releases of CHANGELOG.md, newest first: { version, date, entries: [text] } (a "### Changed" style subheading is ignored, its bullets count). */
export function parseChangelog(text) {
  const releases = [];
  let rel = null, bullet = null;
  const flush = () => { if (bullet != null && rel) rel.entries.push(bullet.trim()); bullet = null; };
  for (const line of text.split(/\r?\n/)) {
    const h = /^## (\d+\.\d+\.\d+)(?: - (\d{4}-\d{2}-\d{2}))?/.exec(line);
    if (h) { flush(); rel = { version: h[1], date: h[2] ?? '', entries: [] }; releases.push(rel); continue; }
    if (/^## /.test(line)) { flush(); rel = null; continue; }
    if (!rel) continue;
    if (/^- /.test(line)) { flush(); bullet = line.slice(2); } else if (bullet != null && /^\s+\S/.test(line)) bullet += ' ' + line.trim(); else if (/^###? /.test(line)) flush();
  }
  flush();
  return releases;
}

/** Inline markdown of an entry (bold, code, links) as HTML; everything else is text. */
export function inline(md) {
  const parts = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\((https?:[^)\s]+)\)/g;
  let last = 0, m;
  while ((m = re.exec(md))) {
    parts.push(esc(md.slice(last, m.index)));
    if (m[1] != null) parts.push(`<code>${esc(m[1])}</code>`);
    else if (m[2] != null) parts.push(`<strong>${esc(m[2])}</strong>`);
    else if (m[3] != null) parts.push(`<em>${esc(m[3])}</em>`);
    else parts.push(`<a href="${esc(m[5])}">${esc(m[4])}</a>`);
    last = m.index + m[0].length;
  }
  parts.push(esc(md.slice(last)));
  return parts.join('');
}

/** The start of an entry's text for the page: its first sentence (up to ". " before a capital, not counting e.g. / i.e. / vs.), and when that is
 *  still longer than 200 characters, cut at the first ": " or "; " after 50 characters, else at the last ", " or space. The full text stays in CHANGELOG.md. */
export function firstSentence(text) {
  const re = /([.!?])\s+(?=[A-Z*`(])/g;
  let m, one = text;
  while ((m = re.exec(text))) {
    const head = text.slice(0, m.index + 1);
    if (/\b(e\.g|i\.e|vs|etc|approx|no)\.$/.test(head)) continue;
    one = head; break;
  }
  if (one.length <= 200) return one;
  const win = one.slice(0, 200);
  const brk = /[:;]\s/g;
  let b;
  while ((b = brk.exec(win))) if (b.index >= 50) return win.slice(0, b.index) + '.';
  const at = Math.max(win.lastIndexOf(', '), win.lastIndexOf(' '));
  return win.slice(0, at).replace(/[,;:]$/, '') + '\u2026';
}

const dateText = (d) => (d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');

/** The poster file of a clip, relative to the page: the small WebP (tools/whats_new_posters.mjs) when it exists, else the PNG the recorder wrote; '' when neither. */
export function posterOf(id, dir = PAGE_DIR) {
  for (const ext of ['webp', 'png']) if (existsSync(join(dir, `posters/${id}.${ext}`))) return `posters/${id}.${ext}`;
  return '';
}
/** The shape of a poster, from its header: PNG (IHDR) or lossy / lossless / extended WebP; null when it is neither. */
function posterSize(file) {
  try {
    const b = readFileSync(join(PAGE_DIR, file));
    if (b.toString('latin1', 0, 4) === '\x89PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
      const k = b.toString('latin1', 12, 16);
      if (k === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      if (k === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
      if (k === 'VP8X') return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 };
    }
  } catch { /* no header: the 16:9 default */ }
  return null;
}

/** A highlight's clip. `lazy` puts the poster in data-poster, which the page's script moves to poster when the section is opened: a closed section
 *  loads no image (the browsers fetch every poster of a page at once, which was 20 MB). */
function clipHtml(h, lazy = false) {
  // the poster is committed, the clip files are not (they are copied into the deploy): a highlight with a poster is a clip, and the page
  // does not depend on which machine generated it; the video shows its poster until (and unless) the files load
  const file = posterOf(h.id);
  if (!file) return '';
  const webm = true, mp4 = true;
  // a clip is 16:9 unless its poster is portrait (a tablet clip): the box takes the clip's own shape from the poster's header
  let w = 1920, hgt = 1080;
  const sz = posterSize(file);
  if (sz && sz.h > sz.w) { w = sz.w; hgt = sz.h; }
  const portrait = w !== 1920;
  const poster = lazy ? ` data-poster="${esc(file)}"` : ` poster="${esc(file)}"`;
  return `<span class="frame"><video class="clip${portrait ? ' portrait' : ''}" muted loop playsinline preload="none"${poster} width="${w}" height="${hgt}" aria-label="${esc(h.title)}" data-autoplay>${webm ? `<source src="clips/${esc(h.id)}.webm" type="video/webm">` : ''}${mp4 ? `<source src="clips/${esc(h.id)}.mp4" type="video/mp4">` : ''}</video></span>`;
}

/** At least this many clips are on screen by default, and when a month is opened: releases are opened (newest first) until their clips add up to it. */
export const MIN_CLIPS = 12;
const clipCount = (highlights, r) => (highlights[r.version] ?? []).filter((h) => posterOf(h.id)).length;
/** How many leading releases of `rs` to open so that at least MIN_CLIPS clips show (at least `least`; all of them if there are fewer clips). */
export function openCount(highlights, rs, least = 0) {
  let n = 0, clips = 0;
  while (n < rs.length && (n < least || clips < MIN_CLIPS)) clips += clipCount(highlights, rs[n++]);
  return n;
}
const monthKey = (r) => (/^\d{4}-\d{2}/.test(r.date) ? r.date.slice(0, 7) : 'earlier');
/** Text of a markdown snippet without its marks. */
const plain = (md) => String(md).replace(/`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*/g, (_, a, b, c) => a ?? b ?? c).replace(/\.$/, '');
const monthText = (k) => (k === 'earlier' ? 'Earlier' : new Date(k + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }));

export function renderPage(changelog, highlights) {
  const releases = parseChangelog(changelog);
  /** One release. `mode`: 'open' (a section with its heading, as the newest ones), or 'fold' (inside a month: a closed details whose summary holds the heading). */
  const release = (r, mode) => {
    const hs = highlights[r.version] ?? [];
    const lazy = mode === 'fold' || mode === 'mopen';
    const cards = hs.map((h) => { const clip = clipHtml(h, lazy); return clip ? `<article class="card" id="clip-${esc(h.id)}"><figure class="clip" style="margin:0">${clip}<h3>${esc(h.title)}</h3><figcaption><p>${inline(h.blurb)}</p>${howTo(h)}</figcaption></figure></article>` : `<article class="card"><h3>${esc(h.title)}</h3><p>${inline(h.blurb)}</p>${howTo(h)}</article>`; }).join('\n');
    const all = r.entries.map((e) => {
      const m = /^\*\*(.+?)\*\*\s*(.*)$/s.exec(e);
      return m ? `<li><strong>${inline(m[1])}</strong> ${inline(firstSentence(m[2]))}</li>` : `<li>${inline(firstSentence(e))}</li>`;
    }).join('\n');
    const time = `<time datetime="${esc(r.date)}">${esc(dateText(r.date))}</time>`;
    const body = `${cards ? `<div class="cards news">\n${cards}\n</div>` : ''}
<details class="all"${hs.length ? '' : ' open'}><summary>All changes in ${esc(r.version)} (${r.entries.length})</summary>
<ul>
${all}
</ul></details>`;
    if (mode === 'open' || mode === 'hero') return `<section class="release${mode === 'hero' ? ' latest' : ''}" id="${anchor(r.version)}">
<h2>${esc(r.version)}${mode === 'hero' ? ' <span class="badge">Latest</span>' : ''} ${time}</h2>
${body}
</section>`;
    if (mode === 'mopen') return `<section class="release inmonth" id="${anchor(r.version)}">
<h3 class="relh">${esc(r.version)} ${time}</h3>
${body}
</section>`;
    // a compact row: version, date, the first thing it brought and how many changes; the clips and the list open on click
    const first = hs[0]?.title ?? (r.entries[0] ? plain((/^\*\*(.+?)\*\*/s.exec(r.entries[0]) ?? [, r.entries[0]])[1]) : '');
    return `<section class="release" id="${anchor(r.version)}">
<details class="rel"><summary><h3><span class="v">${esc(r.version)}</span> ${time}</h3><span class="t">${esc(first)}</span><span class="c">${r.entries.length} ${r.entries.length === 1 ? 'change' : 'changes'}</span></summary>
<div class="relbody">
${body}
</div>
</details>
</section>`;
  };
  const nTop = openCount(highlights, releases, 1);
  const top = releases.slice(0, nTop), rest = releases.slice(nTop);
  const months = [];
  for (const r of rest) { const k = monthKey(r); const last = months.at(-1); if (last && last.k === k) last.rs.push(r); else months.push({ k, rs: [r] }); }
  const shortMonth = (k) => (k === 'earlier' ? 'Earlier' : new Date(k + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }));
  // the jump bar: the open releases, then a chip per month (a link to a closed month opens it); every version stays reachable from the list under it
  const nav = `<nav class="jump" aria-label="Jump to">${top.map((r) => `<a href="#${anchor(r.version)}">${esc(r.version)}</a>`).join('')}${months.length ? '<span class="lbl">Older</span>' : ''}${months.map((m) => `<a href="#m-${m.k}">${esc(shortMonth(m.k))}</a>`).join('')}</nav>
<details class="allv"><summary>All ${releases.length} versions</summary><ul class="versions" aria-label="Versions">${releases.map((r) => `<li><a href="#${anchor(r.version)}">${esc(r.version)}</a></li>`).join('')}</ul></details>`;
  const sections = [
    ...top.map((r, i) => release(r, i === 0 ? 'hero' : 'open')),
    ...(months.length ? ['<h2 class="older">Older releases</h2>'] : []),
    ...months.map((m) => {
      const nOpen = openCount(highlights, m.rs), more = nOpen < m.rs.length;
      return `<details class="month" id="m-${m.k}"><summary><h3>${esc(monthText(m.k))} <span class="n">${m.rs.length} ${m.rs.length === 1 ? 'release' : 'releases'}</span></h3></summary>\n${more ? '<p class="showall"><button type="button" data-showall>Show all clips in this month</button></p>\n' : ''}${m.rs.map((r, i) => release(r, i < nOpen ? 'mopen' : 'fold')).join('\n')}\n</details>`;
    }),
  ].join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(TITLE)}</title>
<meta name="description" content="${esc(DESCRIPTION)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${CANONICAL}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="CivilKit CAD">
<meta property="og:title" content="${esc(TITLE)}">
<meta property="og:description" content="${esc(DESCRIPTION)}">
<meta property="og:url" content="${CANONICAL}">
<meta property="og:image" content="https://civilkit.io/assets/og-civilkit.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(TITLE)}">
<meta name="twitter:description" content="${esc(DESCRIPTION)}">
<meta name="twitter:image" content="https://civilkit.io/assets/og-civilkit.jpg">
${siteHeadLinks()}
<link rel="stylesheet" href="zoom/video-zoom.css">
<style>.cards.news .howto{margin:.4em 0 0;font-size:.95em}.cards.news .frame{display:block;position:relative}.cards.news video.clip{height:auto;aspect-ratio:16/9;object-fit:contain}.cards.news video.clip.portrait{aspect-ratio:auto;width:auto;max-width:100%;max-height:min(70vh,640px);margin:0 auto}.cards.news .frame:has(.portrait){text-align:center}
.jump{position:sticky;top:61px;z-index:4;display:flex;align-items:center;gap:6px 8px;margin:16px -20px 0;padding:9px 20px;overflow-x:auto;white-space:nowrap;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--bg) 90%,transparent);backdrop-filter:blur(8px)}
.jump a{padding:3px 12px;border:1px solid var(--line);border-radius:99px;background:var(--panel);color:var(--ink);font-size:14px;font-weight:600;text-decoration:none}.jump a:hover{border-color:var(--blue);color:var(--blue)}.jump .lbl{margin-left:10px;color:var(--muted);font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
@media(max-width:820px){.jump{top:0}}html{scroll-padding-top:124px}
details.allv{margin:10px 0 0;font-size:15px}details.allv summary{cursor:pointer;color:var(--muted);font-weight:600}details.allv .versions{margin-top:10px}
.release.latest{border-top:0;margin-top:20px;padding-top:12px}.release.latest h2{font-size:clamp(32px,4.6vw,46px);margin-bottom:22px}.badge{align-self:center;padding:2px 11px;border-radius:99px;background:var(--blue);color:var(--blue-ink);font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.release.latest .cards.news{grid-template-columns:repeat(auto-fill,minmax(min(100%,430px),1fr));gap:20px}.release.latest .cards.news .card{padding:20px;border-radius:16px;box-shadow:var(--shadow)}
.cards.news .card{display:flex;flex-direction:column}.cards.news figure.clip{display:flex;flex-direction:column;flex:1}.cards.news figcaption{display:flex;flex-direction:column;flex:1}.cards.news .howto{margin-top:auto;padding-top:10px}
h2.older{margin:56px 0 4px;font-size:26px;letter-spacing:-.02em}
details.month{margin:22px 0 0}details.month>summary,details.rel>summary{cursor:pointer;list-style:none}details.month>summary::-webkit-details-marker,details.rel>summary::-webkit-details-marker{display:none}
details.month>summary{display:flex;align-items:center;gap:10px;padding:12px 0 8px;border-top:2px solid var(--line)}details.month>summary::before,details.rel>summary::before{content:"\\25B8";color:var(--muted);width:1em;flex:none}details.month[open]>summary::before,details.rel[open]>summary::before{content:"\\25BE"}
details.month>summary h3{margin:0;font-size:14px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}details.month>summary .n{margin-left:8px;font-weight:400;letter-spacing:0;text-transform:none;opacity:.8}
details.month .release{padding:0;margin:0;border:0}details.month .release.inmonth{margin:16px 0 0}.relh{margin:0 0 10px;font-size:18px}.relh time{font-size:14px;font-weight:400;color:var(--muted)}.showall{margin:10px 0}.showall button{font:inherit;font-weight:600;padding:6px 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:inherit;cursor:pointer}@media(min-width:620px){.cards.news{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(min-width:1000px){.cards.news{grid-template-columns:repeat(3,minmax(0,1fr))}}
details.rel{margin:8px 0;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
details.rel>summary{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 14px;padding:12px 16px;border-radius:12px}details.rel>summary:hover{background:color-mix(in srgb,var(--blue) 6%,var(--panel))}
details.rel>summary h3{display:flex;align-items:baseline;gap:4px 12px;margin:0;font-size:18px;letter-spacing:-.01em;flex:none}details.rel>summary time{font-size:14px;font-weight:400;color:var(--muted)}
details.rel>summary .t{flex:1 1 14em;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted)}details.rel>summary .c{flex:none;padding:1px 10px;border:1px solid var(--line);border-radius:99px;font-size:13px;color:var(--muted);white-space:nowrap}
details.rel>summary::before,details.month>summary::before{font-size:1.15em}@media(min-width:760px){.relbody .cards.news{grid-template-columns:repeat(2,minmax(0,1fr))}}
details.rel[open]>summary{border-bottom:1px solid var(--line);border-radius:12px 12px 0 0}.relbody{padding:18px 16px 14px}
@media(max-width:640px){details.rel>summary .t{flex-basis:100%;order:3;white-space:normal}}
details.all ul{list-style:none;padding:0;margin:12px 0 0;max-width:80ch}details.all li{margin:0;padding:9px 0;border-top:1px solid var(--line);color:var(--muted)}details.all li strong{color:var(--ink)}</style>
</head>
<body>
${siteHeader('news')}
<main id="main">
<div class="wrap page">
<h1>What's new in CivilKit CAD</h1>
<p class="lede">Release notes for every version, newest first. The app shows its version at the bottom of Settings. <a href="/docs/cad/">User guide</a> · <a href="../">Open CAD</a></p>
${nav}
${sections}
</div>
</main>
${siteFooter()}
<script src="zoom/video-zoom.js" defer></script>
<script>
// the posters of a closed section are not loaded: a clip's data-poster becomes its poster when the month and the release holding it are both open
const swap = () => document.querySelectorAll('video[data-poster]').forEach((v) => { const r = v.closest('details.rel'), m = v.closest('details.month'); if ((!r || r.open) && (!m || m.open)) { v.poster = v.dataset.poster; v.removeAttribute('data-poster'); } });
document.querySelectorAll('details.month, details.rel').forEach((d) => d.addEventListener('toggle', swap));
document.querySelectorAll('[data-showall]').forEach((b) => b.addEventListener('click', () => { b.closest('details.month').querySelectorAll('details.rel').forEach((d) => { d.open = true; }); b.parentElement.remove(); swap(); }));
// a link to a release or a clip opens the month and release that hold it
const reveal = () => { const el = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null; if (!el) return; const own = el.querySelector(':scope > details.rel'); if (own) own.open = true; for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true; swap(); el.scrollIntoView(); };
addEventListener('hashchange', reveal); reveal();
// play a clip only while it is on screen
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { const v = e.target; if (e.isIntersecting) { v.play().catch(() => {}); } else v.pause(); }), { threshold: 0.4 }) : null;
// a clip that has played keeps its decoder and buffer until its sources are taken away: hundreds of them crash the tab, so a clip far off screen is emptied
// (its poster stays) and gets its sources back when it comes near again
const hold = (v, on) => { let changed = false; v.querySelectorAll('source').forEach((s) => { const from = on ? 'data-src' : 'src', to = on ? 'src' : 'data-src'; if (s.hasAttribute(from)) { s.setAttribute(to, s.getAttribute(from)); s.removeAttribute(from); changed = true; } }); if (changed) v.load(); };
const near = io ? new IntersectionObserver((es) => es.forEach((e) => { const v = e.target; if (e.isIntersecting) hold(v, true); else { v.pause(); hold(v, false); } }), { rootMargin: '100% 0px' }) : null;
document.querySelectorAll('video[data-autoplay]').forEach((v) => { if (near) near.observe(v); if (io && !matchMedia('(prefers-reduced-motion: reduce)').matches) io.observe(v); else v.controls = true; });
</script>
</body>
</html>
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const changelog = readFileSync(join(repo, 'CHANGELOG.md'), 'utf8');
  const highlights = JSON.parse(readFileSync(join(repo, 'docs', 'whats-new', 'highlights.json'), 'utf8'));
  const out = [[join(PAGE_DIR, 'index.html'), renderPage(changelog, highlights)]];
  if (process.argv.includes('--check')) {
    const bad = out.filter(([f, s]) => !existsSync(f) || readFileSync(f, 'utf8') !== s).map(([f]) => f);
    if (bad.length) { console.error(`whats-new: out of date (run node tools/make_whats_new.mjs): ${bad.join(', ')}`); process.exit(1); }
    console.log('whats-new: up to date');
  } else {
    for (const [f, s] of out) writeFileSync(f, s);
    console.log(`whats-new: wrote ${out.length} file in ${PAGE_DIR} (${parseChangelog(changelog).length} releases)`);
  }
}
