import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs tool
import { allowList, clipRefs, clipStoreDir, ensureClips } from './clip_store.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'clipstore-'));

describe('clip store', () => {
  it('finds the clips a page names', () => {
    expect(clipRefs('<video src="clips/a.mp4"></video><source src="clips/a.webm"><img src="posters/a.png"><video src="clips/a.mp4">')).toEqual(['a.mp4', 'a.webm']);
  });
  it('copies what the build lacks, keeps what it has, and names a clip no file exists for', () => {
    const store = tmp(), wn = tmp();
    writeFileSync(join(store, 'a.mp4'), 'A'); writeFileSync(join(store, 'b.webm'), 'B');
    mkdirSync(join(wn, 'clips')); writeFileSync(join(wn, 'clips', 'c.mp4'), 'C');
    writeFileSync(join(wn, 'index.html'), 'clips/a.mp4 clips/b.webm clips/c.mp4 clips/lost.mp4 clips/lost2.webm');
    const r = ensureClips({ whatsNewDir: wn, store });
    expect(r.copied).toBe(2);
    expect(existsSync(join(wn, 'clips', 'a.mp4'))).toBe(true);
    expect(r.missing).toEqual(['lost.mp4', 'lost2.webm']);
    const ok = ensureClips({ whatsNewDir: wn, store, allow: ['lost.mp4', 'lost2.webm'] });
    expect(ok.missing).toEqual([]);
    expect(ok.allowedMissing).toEqual(['lost.mp4', 'lost2.webm']);
  });
  it('the store is the explicit folder, else the environment, else the nearest _clips-all-backup above', () => {
    const top = tmp(); mkdirSync(join(top, '_clips-all-backup')); mkdirSync(join(top, 'worktrees', 'wt-x'), { recursive: true });
    expect(clipStoreDir(join(top, 'worktrees', 'wt-x'), undefined, {})).toBe(join(top, '_clips-all-backup'));
    expect(clipStoreDir(top, '/x/y', {})).toBe('/x/y');
    expect(clipStoreDir(top, undefined, { CK_CLIPS_DIR: '/z' })).toBe('/z');
    expect(clipStoreDir(tmp(), undefined, {})).toBeNull();
  });
  it('reads the allow list', () => {
    expect(allowList(['--x', '--allow-missing-clips', 'a.mp4, b.webm'])).toEqual(['a.mp4', 'b.webm']);
    expect(allowList([])).toEqual([]);
  });
});
