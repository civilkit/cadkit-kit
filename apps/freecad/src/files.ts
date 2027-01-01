// FreeCAD files out of a drop or a picker, folders in folders included.
export interface Found { file: File; /** the folder it was in, empty at the top */ folder: string }

export const isFcstd = (name: string): boolean => /\.fcstd$/i.test(name) && !name.startsWith('.');

interface Entry { isFile: boolean; isDirectory: boolean; name: string; fullPath: string; file(ok: (f: File) => void, no: (e: unknown) => void): void; createReader(): { readEntries(ok: (e: Entry[]) => void, no: (e: unknown) => void): void } }

/** Every FreeCAD file under the dropped things, and how many other files were passed over. */
export async function fromDrop(data: DataTransfer): Promise<{ found: Found[]; others: number }> {
  const found: Found[] = []; let others = 0;
  // the entries must be taken before the first await: the list is empty afterwards
  const items = [...data.items].map((i) => (typeof i.webkitGetAsEntry === 'function' ? i.webkitGetAsEntry() as unknown as Entry | null : null)).filter((e): e is Entry => !!e), plain = [...data.files];
  if (!items.length) return fromList(plain);
  const walk = async (e: Entry): Promise<void> => {
    if (e.isFile) {
      if (!isFcstd(e.name)) { others++; return; }
      const file = await new Promise<File | null>((ok) => e.file(ok, () => ok(null)));
      if (file) found.push({ file, folder: e.fullPath.split('/').slice(1, -1).join('/') });
    } else if (e.isDirectory) {
      const r = e.createReader();
      for (;;) { // a folder is given in pieces of about 100
        const some = await new Promise<Entry[]>((ok) => r.readEntries(ok, () => ok([])));
        if (!some.length) break;
        for (const x of some.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) await walk(x);
      }
    }
  };
  for (const e of items) await walk(e);
  return { found, others };
}

export function fromList(list: Iterable<File>): { found: Found[]; others: number } {
  const all = [...list], found = all.filter((f) => isFcstd(f.name)).map((file) => ({ file, folder: (file.webkitRelativePath ?? '').split('/').slice(0, -1).join('/') }));
  return { found, others: all.length - found.length };
}
