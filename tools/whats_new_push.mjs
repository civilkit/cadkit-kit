#!/usr/bin/env node
// Puts the What's new page and its clips live in about a minute, without rebuilding or smoke-testing the app.
//   node tools/whats_new_push.mjs [--clips DIR] [--allow-missing-clips a.mp4,b.webm] [--dry-run]
// The clips come from the canonical store (tools/clip_store.mjs: --clips, $CK_CLIPS_DIR, or the nearest _clips-all-backup above the checkout); the page may not name a clip without a file.
//
// For "get the notes and videos up now". It takes the app that is already built in dist-pages-civilkit (the last preview or release build),
// regenerates the What's new page from the checkout (CHANGELOG entries under "Unreleased" are shown as the next patch version, in the working
// tree only, and put back afterwards), copies the page, the posters and the clips (--clips DIR holds <id>.mp4 / <id>.webm) into that build, and
// uploads it: Cloudflare only sends the files that changed. version.json and the app files are not touched, so the live site keeps the version
// and channel it has. A release still goes through tools/release.mjs and tools/deploy_site.mjs; this is only the page and the videos.
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { allowList, clipStoreDir, ensureClips } from './clip_store.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const a = process.argv.slice(2);
const opt = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
const die = (m) => { console.error(`whats-new push: ${m}`); process.exit(1); };
// The base is dist-pages-live: a copy of what the last deploy_site.mjs put live (a failed or half-finished build never touches it).
const base = join(ROOT, 'dist-pages-live');
const dist = join(base, 'cad');
if (!existsSync(join(dist, 'version.json'))) die('no copy of the live site in dist-pages-live: run a preview or release deploy once first');
{
  // refuse to publish over a newer deploy made from another checkout: the base must be the live app
  const live = spawnSync('curl', ['-s', '-H', 'Cache-Control: no-cache', 'https://civilkit.io/cad/version.json'], { encoding: 'utf8' }).stdout || '';
  const mine = readFileSync(join(dist, 'version.json'), 'utf8').trim();
  if (live.trim() && live.trim() !== mine && !a.includes('--force')) die(`the live site is ${live.trim()} but dist-pages-live is ${mine}: another deploy happened; run a preview deploy from this checkout first, or pass --force to put the page over the app that is live now`);
}

const files = ['CHANGELOG.md', 'docs/whats-new/highlights.json', 'apps/cad/public/whats-new/index.html'].map((f) => [join(ROOT, f), null]);
for (const f of files) f[1] = readFileSync(f[0], 'utf8');
const restore = () => { for (const [p, text] of files) writeFileSync(p, text); };
process.on('exit', restore);
try {
  // entries under "Unreleased" show on the page as the next patch version
  const [clPath, cl] = files[0];
  const [hlPath, hl] = files[1];
  if (/^## Unreleased\s*\n+- \*\*/m.test(cl)) {
    const v = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version.split('.').map(Number);
    const next = `${v[0]}.${v[1]}.${v[2] + 1}`;
    writeFileSync(clPath, cl.replace('## Unreleased\n', `## Unreleased\n\n## ${next} - ${new Date().toISOString().slice(0, 10)}\n`));
    const h = JSON.parse(hl);
    if (h.Unreleased && !h[next]) { h[next] = h.Unreleased; delete h.Unreleased; writeFileSync(hlPath, `${JSON.stringify(h, null, 2)}\n`); }
    console.log(`whats-new push: showing the Unreleased entries as ${next}`);
  }
  const g = spawnSync('node', ['tools/make_whats_new.mjs'], { cwd: ROOT, stdio: 'inherit' });
  if (g.status !== 0) die('the page generator failed');
  const src = join(ROOT, 'apps', 'cad', 'public', 'whats-new');
  const dst = join(dist, 'whats-new');
  mkdirSync(join(dst, 'clips'), { recursive: true });
  copyFileSync(join(src, 'index.html'), join(dst, 'index.html'));
  // a poster with a WebP (tools/whats_new_posters.mjs) goes as the WebP only: the page names that one, and the PNG original stays in git
  cpSync(join(src, 'posters'), join(dst, 'posters'), { recursive: true, filter: (f) => !(f.endsWith('.png') && existsSync(f.replace(/\.png$/, '.webp'))) });
  const clipDirs = [join(src, 'clips'), opt('--clips') && resolve(opt('--clips'))].filter((d) => d && existsSync(d));
  let n = 0;
  for (const d of clipDirs) for (const f of readdirSync(d)) if (/\.(mp4|webm)$/.test(f)) { copyFileSync(join(d, f), join(dst, 'clips', f)); n++; }
  console.log(`whats-new push: page, posters and ${n} clip files copied into the build`);
  // every clip of the canonical store goes in, and the page may not name a clip that has no file (it would 404 live)
  const store = clipStoreDir(ROOT, opt('--clips'));
  const ec = ensureClips({ whatsNewDir: dst, store, allow: allowList(a) });
  console.log(`whats-new push: ${ec.copied} more clip files from ${store ?? '(no clip store found)'}; the page names ${ec.refs} clips`);
  if (ec.allowedMissing.length) console.log(`whats-new push: allowed to be missing: ${ec.allowedMissing.join(', ')}`);
  if (ec.missing.length) die(`the page names ${ec.missing.length} clip(s) that have no file, so they would 404 live:\n  - ${ec.missing.join('\n  - ')}\nPut them in the clip store (${store ?? '_clips-all-backup'}), re-record them, or remove their entries; --allow-missing-clips a.mp4,b.webm lets a known-lost one through.`);
  if (a.includes('--dry-run')) { console.log('whats-new push: --dry-run, not uploading'); process.exit(0); }
  const wr = process.env.WRANGLER || `${process.env.HOME}/.npm/_npx/32026684e21afda6/node_modules/.bin/wrangler`;
  const cmd = existsSync(wr) ? [wr, []] : ['npx', ['wrangler']];
  const up = spawnSync(cmd[0], [...cmd[1], 'pages', 'deploy', 'dist-pages-live', '--project-name', 'civilkit-cad', '--branch', 'main', '--commit-dirty=true'], { cwd: ROOT, stdio: 'inherit' });
  if (up.status !== 0) die('the upload failed');
  const page = spawnSync('curl', ['-s', '-H', 'Cache-Control: no-cache', 'https://civilkit.io/cad/whats-new/'], { encoding: 'utf8' }).stdout || '';
  const top = /<h2[^>]*>\s*(\d+\.\d+\.\d+)/.exec(page);
  console.log(`whats-new push: live page's newest release heading: ${top ? top[1] : '(not found: check by hand)'}`);
} finally { restore(); }
