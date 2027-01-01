import { describe, expect, it } from 'vitest';
import { fromDrop, fromList, isFcstd } from './files';

const file = (name: string) => new File(['x'], name);
const entry = (path: string) => ({ isFile: true, isDirectory: false, name: path.split('/').pop()!, fullPath: path, file: (ok: (f: File) => void) => ok(file(path.split('/').pop()!)) });
const folder = (path: string, pieces: unknown[][]) => ({ isFile: false, isDirectory: true, name: path.split('/').pop()!, fullPath: path, createReader: () => { const left = [...pieces]; return { readEntries: (ok: (e: unknown[]) => void) => ok(left.shift() ?? []) }; } });
const drop = (entries: unknown[]) => ({ items: entries.map((e) => ({ webkitGetAsEntry: () => e })), files: [] }) as unknown as DataTransfer;

describe('files that are dropped', () => {
  it('knows a FreeCAD file; its backups are none', () => { expect(['a.FCStd', 'b.fcstd', 'a.FCStd1', 'a.step', '._a.FCStd'].map(isFcstd)).toEqual([true, true, false, false, false]); });
  it('goes through folders in folders, given in pieces, in the order of their names', async () => {
    const r = await fromDrop(drop([folder('/box', [[entry('/box/p10.FCStd'), entry('/box/p2.FCStd')], [folder('/box/more', [[entry('/box/more/x.fcstd'), entry('/box/more/x.FCStd1')]])]]), entry('/top.FCStd')]));
    expect(r.found.map((f) => `${f.folder}|${f.file.name}`)).toEqual(['box|p2.FCStd', 'box|p10.FCStd', 'box/more|x.fcstd', '|top.FCStd']);
    expect(r.others).toBe(1);
  });
  it('takes a plain list too', () => { expect(fromList([file('a.FCStd'), file('a.txt')])).toMatchObject({ found: [{ folder: '' }], others: 1 }); });
});
