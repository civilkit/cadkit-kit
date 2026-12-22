// Saving over a file that changed outside the app (a synced folder, a second tab) must not replace it without asking.
import { describe, expect, it, vi } from 'vitest';
import { readHandleWith, saveDocumentWith, type FsHandle } from './fsaccess';

/** A file on disk: its text and time of last change. */
function disk(name = 'a.ckpart') {
  const file = { text: '{"v":1}', at: 1000, writes: 0 };
  const handle = {
    name,
    async getFile() { const t = file.text; return { lastModified: file.at, text: async () => t }; },
    async createWritable() { let data = ''; return { write: async (d: string) => { data = d; }, close: async () => { file.text = data; file.at += 1; file.writes++; } }; },
  } as unknown as FsHandle;
  return { file, handle };
}
const env = (picked: FsHandle | 'cancel') => ({
  download: vi.fn(async () => {}),
  showSaveFilePicker: vi.fn(async () => { if (picked === 'cancel') throw Object.assign(new Error('x'), { name: 'AbortError' }); return picked; }),
});

describe('saving over a file changed elsewhere', () => {
  it('writes straight back when the file is as this app last saw it, save after save', async () => {
    const d = disk(), e = env('cancel');
    await readHandleWith(d.handle);
    await saveDocumentWith(e, 'a.ckpart', '{"v":2}', { handle: d.handle });
    await saveDocumentWith(e, 'a.ckpart', '{"v":3}', { handle: d.handle });
    expect(d.file).toMatchObject({ text: '{"v":3}', writes: 2 });
    expect(e.showSaveFilePicker).not.toHaveBeenCalled();
  });
  it('asks where to save instead, and says why, when the file changed since it was read', async () => {
    const d = disk(), other = disk('b.ckpart'), e = env(other.handle), onChanged = vi.fn();
    await readHandleWith(d.handle);
    d.file.text = '{"v":"theirs"}'; d.file.at = 5000;
    const r = await saveDocumentWith(e, 'a.ckpart', '{"v":2}', { handle: d.handle, onChanged });
    expect(onChanged).toHaveBeenCalledWith('a.ckpart');
    expect(d.file.text).toBe('{"v":"theirs"}');
    expect(r).toMatchObject({ name: 'b.ckpart' });
    expect(other.file.text).toBe('{"v":2}');
  });
  it('cancelling that leaves the changed file alone, and the next save asks again', async () => {
    const d = disk(), e = env('cancel'), onChanged = vi.fn();
    await saveDocumentWith(e, 'a.ckpart', '{"v":2}', { handle: d.handle });   // first write through this handle: nothing to compare with
    d.file.at = 9000; d.file.text = 'theirs';
    expect(await saveDocumentWith(e, 'a.ckpart', '{"v":3}', { handle: d.handle, onChanged })).toBeNull();
    expect(await saveDocumentWith(e, 'a.ckpart', '{"v":3}', { handle: d.handle, onChanged })).toBeNull();
    expect(d.file.text).toBe('theirs');
    expect(onChanged).toHaveBeenCalledTimes(2);
  });
  it('choosing the same file in the picker replaces it (the browser has asked by then)', async () => {
    const d = disk(), e = env(d.handle);
    await readHandleWith(d.handle);
    d.file.at = 5000;
    await saveDocumentWith(e, 'a.ckpart', '{"v":2}', { handle: d.handle, onChanged: () => {} });
    expect(d.file.text).toBe('{"v":2}');
  });
});
