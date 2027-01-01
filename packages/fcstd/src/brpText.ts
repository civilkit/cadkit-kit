// FreeCAD's stored shapes as text the kernel's BRep reader takes: line ends, and a placement put before the shape's own.

/** The BRep text of a stored shape. Throws an Error with the reason when it is not one. */
export function brpText(raw: string | Uint8Array): string {
  const head = typeof raw === 'string' ? raw.slice(0, 200) : new TextDecoder('latin1').decode(raw.subarray(0, 200));
  if (/^\s*Open CASCADE Topology/.test(head)) throw new Error('the stored shape is in the binary format');
  const text = typeof raw === 'string' ? raw : new TextDecoder('latin1').decode(raw);
  if (!text.trim()) throw new Error('the stored shape is empty');
  return text.replace(/\r\n?/g, '\n');
}

/** Rows of the locations table and the root reference changed so that the whole shape is placed by `m` (3 x 4, rows). */
export function placeBrp(text: string, m: number[]): string {
  const loc = /(^|\n)Locations (\d+)\n/.exec(text);
  const root = /\n\s*([+\-ie])(\d+)\s+(\d+)\s*$/.exec(text.trimEnd());
  if (!loc || !root) throw new Error('the stored shape has no root');
  const n = Number(loc[2]), own = Number(root[3]), row = (i: number) => m.slice(i * 4, i * 4 + 4).map((v) => String(v)).join(' ');
  const end = /\nCurve2ds \d+/.exec(text);
  if (!end) throw new Error('the stored shape has no curve table');
  const added = `1\n${row(0)}\n${row(1)}\n${row(2)}\n` + (own ? `2  ${own} 1 ${n + 1} 1 0\n` : '') /* innermost first */;
  const t = text.trimEnd(), at = t.length - root[0].trimEnd().length;
  return t.slice(0, loc.index) + `${loc[1]}Locations ${n + (own ? 2 : 1)}\n` + t.slice(loc.index + loc[0].length, end.index + 1) + added + t.slice(end.index + 1, at) + `\n${root[1]}${root[2]} ${n + (own ? 2 : 1)} \n`;
}

/** Whether a stored shape (its text) holds a solid. */
export const holdsSolid = (text: string): boolean => /\nSo\s*\n/.test(text);
