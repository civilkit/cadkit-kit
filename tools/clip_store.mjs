// The canonical store of What's new clips. Clips are never committed (they are big), so a build holds only the ones that sit next to its checkout;
// a deploy from a worktree with a few clips then made every older video on the live page 404 (2026-11-26 and 2026-12-14). Both deploy scripts
// now copy the canonical store into the build and refuse to go live when the page names a clip no file exists for.
//   store:  --clips DIR, else $CK_CLIPS_DIR, else the nearest `_clips-all-backup` folder above the checkout.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** The folder holding every clip: the explicit one, $CK_CLIPS_DIR, or the nearest `_clips-all-backup` above `root`. Null when there is none. */
export function clipStoreDir(root, explicit, env = process.env) {
  if (explicit) return resolve(explicit);
  if (env.CK_CLIPS_DIR) return resolve(env.CK_CLIPS_DIR);
  for (let d = resolve(root); ; d = dirname(d)) {
    const c = join(d, '_clips-all-backup');
    if (existsSync(c)) return c;
    if (dirname(d) === d) return null;
  }
}

/** The clip file names (`name.mp4` / `name.webm`) a What's new page refers to. */
export function clipRefs(html) {
  return [...new Set([...html.matchAll(/clips\/([A-Za-z0-9_.-]+\.(?:mp4|webm))/g)].map((m) => m[1]))].sort();
}

/**
 * Put every clip of the store into `<whatsNewDir>/clips` (what is already there stays) and say which clips the page names that still have no file.
 * `allow` lists clip names known to be lost: they are reported but do not count as missing.
 */
export function ensureClips({ whatsNewDir, store, allow = [] }) {
  const dst = join(whatsNewDir, 'clips');
  mkdirSync(dst, { recursive: true });
  let copied = 0;
  if (store && existsSync(store)) {
    for (const f of readdirSync(store)) {
      if (!/\.(mp4|webm)$/.test(f) || existsSync(join(dst, f))) continue;
      copyFileSync(join(store, f), join(dst, f));
      copied++;
    }
  }
  const page = join(whatsNewDir, 'index.html');
  const refs = existsSync(page) ? clipRefs(readFileSync(page, 'utf8')) : [];
  const absent = refs.filter((f) => !existsSync(join(dst, f)));
  const allowed = new Set(allow);
  return { copied, refs: refs.length, missing: absent.filter((f) => !allowed.has(f)), allowedMissing: absent.filter((f) => allowed.has(f)) };
}

/** The `--allow-missing-clips a.mp4,b.webm` list of a command line. */
export function allowList(args) {
  const i = args.indexOf('--allow-missing-clips');
  return i >= 0 && args[i + 1] ? args[i + 1].split(',').map((s) => s.trim()).filter(Boolean) : [];
}
