#!/usr/bin/env node
// Makes the small WebP posters of the What's new page: apps/cad/public/whats-new/posters/<id>.webp from the recorder's <id>.png (the PNG stays: it is the original).
//   node tools/whats_new_posters.mjs            convert the PNGs that have no WebP, or a newer PNG than their WebP
//   node tools/whats_new_posters.mjs --check    list the posters that need converting; exit 1 if there are any
// The page shows a poster at most about 700 px wide, so a landscape one is cut to 960 px wide (room for a sharp screen) and a portrait one to 720 px high (cwebp, quality 74).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'apps', 'cad', 'public', 'whats-new', 'posters');
export const MAX_WIDTH = 960, MAX_PORTRAIT_HEIGHT = 720, QUALITY = 74;

/** The PNG posters that have no WebP or a staler one. */
export function pending(d = dir) {
  return readdirSync(d).filter((f) => f.endsWith('.png')).filter((f) => {
    const w = join(d, f.replace(/\.png$/, '.webp'));
    return !existsSync(w) || statSync(w).mtimeMs < statSync(join(d, f)).mtimeMs;
  });
}

export function convert(file, d = dir) {
  const src = join(d, file), out = src.replace(/\.png$/, '.webp');
  const b = readFileSync(src), w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  const resize = h > w ? (h > MAX_PORTRAIT_HEIGHT ? ['-resize', '0', String(MAX_PORTRAIT_HEIGHT)] : []) : (w > MAX_WIDTH ? ['-resize', String(MAX_WIDTH), '0'] : []);
  const r = spawnSync('cwebp', ['-quiet', '-q', String(QUALITY), ...resize, src, '-o', out], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`cwebp failed on ${file}: ${r.stderr || r.error}`);
  return statSync(out).size;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const todo = pending();
  if (process.argv.includes('--check')) { if (todo.length) { console.error(`posters without a current WebP: ${todo.join(', ')}`); process.exit(1); } console.log('posters: all have a WebP'); }
  else { let n = 0; for (const f of todo) n += convert(f); console.log(`posters: ${todo.length} converted, ${(n / 1048576).toFixed(1)} MB of WebP`); }
}
