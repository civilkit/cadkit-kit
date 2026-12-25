// A made-up SolidWorks assembly for the import clips: the component tree written here, the part files the kernel's own small
// test parts (read at record time from CLIP_SLD_DIR; nothing binary is kept in this repo).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const PARTS = { 'Base.SLDPRT': 'sw2022_cube_10mm', 'Block.SLDPRT': 'sw2022_cube_hole_5mm', 'Peg.SLDPRT': 'sw2022_cone' };

const crc32 = (b) => { let c = 0xffffffff; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return (c ^ 0xffffffff) >>> 0; };
const le = (n, k) => Array.from({ length: k }, (_, i) => (n >>> (8 * i)) & 0xff);
const container = (name, data) => Buffer.from([0, 0, 0, 0, 0, 0, 0, 4, 0x14, 0, 6, 0, 8, 0, ...le(0, 4), ...le(crc32(data), 4), ...le(5 + data.length, 4), ...le(data.length, 4), ...le(name.length, 4),
  ...[...name].map((c) => ((c.charCodeAt(0) << 4) | (c.charCodeAt(0) >> 4)) & 0xff), 1, ...le(data.length, 2), ...le(~data.length & 0xffff, 2), ...data, ...new Array(16).fill(0)]);

/** Components: [name, model id, x, y, z (mm), hidden]. */
const LAYOUT = [
  ['Base', 5, 0, 0, 0], ['Base', 5, 10, 0, 0], ['Base', 5, 20, 0, 0], ['Base', 5, 30, 0, 0],
  ['Block', 6, 0, 10, 0], ['Block', 6, 30, 10, 0], ['Peg', 7, 0, 20, 0], ['Peg', 7, 30, 20, 0],
  ['Block', 6, 15, 10, 0, true],
];
export function assembly() {
  const count = {};
  const refs = LAYOUT.map(([who, model, x, y, z, hidden]) => {
    const n = (count[who] = (count[who] ?? 0) + 1);
    return `<swReference id="${who}${n}" swComponentName="${who}" swReferenceNumber="${n}" swConfigurationName="Default" swSuppressed="NO" swHidden="${hidden ? 'YES' : 'NO'}" swModelRef="${model}" swTransform="1 0 0 0 0 1 0 0 0 0 1 0 ${x / 1000} ${y / 1000} ${z / 1000} 1"/>`;
  }).join('');
  const names = ['Base', 'Block', 'Peg'];
  const xml = `<?xml version="1.0"?><swSolidWorks><swHeader><swFile id="3" swDocType="ASSEMBLY" swPath="C:\\x\\Fixture.SLDASM"/>${names.map((n, i) => `<swFile id="${11 + i}" swDocType="PART" swPath="C:\\x\\${n}.SLDPRT"/>`).join('')}</swHeader><swModelList>`
    + names.map((n, i) => `<swModel id="${5 + i}" swName="${n}" swConfigurationName="Default" swFileRef="${11 + i}"/>`).join('')
    + `<swModel id="2" swName="Fixture" swConfigurationName="Default" swConfigurationId="0" swFileRef="3">${refs}</swModel></swModelList><swConfigurationList><swConfiguration id="1" swName="Default" swMostRecentConfiguration="YES" swModelRef="2"/></swConfigurationList></swSolidWorks>`;
  return container('swXmlContents/COMPINSTANCETREE', new TextEncoder().encode(xml));
}

/** Drop the assembly and its part files on the window, as from a file manager. */
export async function dropAssembly(ctx, k) {
  const dir = process.env.CLIP_SLD_DIR ?? resolve('..', '..', 'rebuild', 'crates', 'ck-sldprt', 'tests', 'fixtures');
  const files = [['Fixture.SLDASM', assembly().toString('base64')], ...Object.entries(PARTS).map(([n, f]) => [n, readFileSync(resolve(dir, f + '.sldprt')).toString('base64')])];
  await ctx.page.eval(`(() => { const dt = new DataTransfer(); for (const [n, b64] of ${JSON.stringify(files)}) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); dt.items.add(new File([u], n)); } window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return 1; })()`);
  await k.waitUi(`!!document.querySelector('[data-testid=asm-import] [data-part]')`, 'the import dialog');
}
export const importButton = `document.querySelector('[data-testid=asm-import] .btn.primary')`;
export async function fit(ctx, k) { await ctx.page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`); await k.settle(1500); }
