// Formulas on the sizes of a sketch that have no name: they are kept, the sketch stays as it was solved, and it follows a variable that is changed.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import type { Feat } from './ctx';
import { evalAst, parse, refsOf } from './fcexpr';
import { zip } from './fixture';
import { importFcstd } from './import';
import { zipEntries, zipFile } from './zip';

const model = async (edit: (xml: string) => string, name = '80_spreadsheet_params', opts?: { object?: string }) => {
  const bytes = new Uint8Array(readFileSync(`${process.cwd()}/packages/fcstd/corpus/generated/${name}.FCStd`)), out: Record<string, string> = {};
  for (const e of zipEntries(bytes)) out[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
  return importFcstd(zip({ ...out, 'Document.xml': edit(out['Document.xml']) }, true), name, opts);
};
/** the box of the primitives, not turned, at a place that formulas give */
const placed = (x: string) => {
  const at = x.indexOf('<Object name="Box"'), end = x.indexOf('</Object>', at);
  const box = x.slice(at, end).replace(/<ExpressionEngine count="0">\s*/, '<ExpressionEngine count="3"><Expression path="Placement.Base.x" expression="Height / 6"/><Expression path="Placement.Base.y" expression="-(Height - 23 mm)"/><Expression path="Placement.Base.z" expression="Height - 18 mm"/>')
    .replace(/(name="Placement"[^>]*>\s*)<PropertyPlacement [^>]*>/, '$1<PropertyPlacement Px="5" Py="-7" Pz="12" Q0="0" Q1="0" Q2="0" Q3="1"/>');
  return x.slice(0, at) + box + x.slice(end);
};
/** the constraints of the model lose their names; its formulas name them by their place in the list */
const unnamed = (xml: string) => {
  let x = xml;
  for (const n of ['Width', 'Height', 'R']) {
    const at = x.indexOf(`<Constrain Name="${n}"`), list = x.lastIndexOf('<ConstraintList', at), nth = x.slice(list, at).split('<Constrain ').length - 1;
    expect(at).toBeGreaterThan(0);
    x = x.replace(`<Constrain Name="${n}"`, '<Constrain Name=""').replace(`path=".Constraints.${n}"`, `path="Constraints[${nth}]"`);
  }
  return x;
};
const bound = (part: { features: unknown }) => (part.features as Feat[]).flatMap((f) => (f.constraints as Array<{ expr?: string; value: number }> | undefined) ?? []).filter((c) => c.expr);

describe('formulas on sizes without a name', () => {
  it('are kept, with the value they have', async () => {
    const r = await model(unnamed);
    expect(r.warnings.filter((w) => w.code === 'expressions')).toEqual([]);
    expect(bound(r.part).map((c) => [c.expr, c.value]).sort()).toEqual([['(hole/2)', 3], ['height', 30], ['width', 20]]);
  });
  it('a formula may name a size by its place, one of the object itself, and a sheet by its label', async () => {
    const at = (x: string) => /path="Constraints\[(\d+)\]" expression="Params.width"/.exec(x)![1];
    const r = await model((x) => { const y = unnamed(x); return y.replace('expression="Params.height"', `expression=".Constraints[${at(y)}] + &lt;&lt;Params&gt;&gt;.depth"`); });
    expect(r.warnings.filter((w) => w.code === 'expressions')).toEqual([]);
    expect(bound(r.part).some((c) => /\+depth/.test(c.expr!) && c.value === 30)).toBe(true);
  });
  it('a distance to the other side is a negative number in FreeCAD', async () => {
    const r = await model((x) => unnamed(x).replace('content="=20 mm" alias="width"', 'content="=-20 mm" alias="width"').replace(/(<Constrain Name="" Type="\d+" Value=")(20\.0*")/, '$1-$2'));
    expect(bound(r.part).map((c) => [c.expr, c.value])).toContainEqual(['-(width)', 20]);
  });
  it('names with other signs, and items of lists, can be read', () => {
    expect(refsOf(parse('Sketch.Constraints.<<Wall 2>> * 2 - Sketch.Constraints[12]')).map((q) => q.path)).toEqual([['Sketch', 'Constraints', 'Wall 2'], ['Sketch', 'Constraints', '[12]']]);
    expect(evalAst(parse('6.5 " / 2'), () => undefined)).toBeCloseTo(82.55, 9);
    expect(evalAst(parse('.Length / 2'), (p) => (p.join() === 'Length' ? 8 : undefined))).toBe(4);
  });

  describe('in the kernel', { skip: !process.env.CK_WASM }, () => {
    let k: WorkerKernel;
    beforeAll(async () => { k = await createWorkerKernel(process.env.CK_WASM!); });
    afterAll(() => k?.close());
    it('the part follows a variable that is changed', async () => {
      const r = await model(unnamed), part = r.part as unknown as { features: Feat[]; variables: Array<{ name: string; expr: string }> };
      const volume = async () => {
        const g = await k.request({ type: 'regen', tag: 'q', part } as never);
        expect((g.result as { errors: unknown[] }).errors).toEqual([]);
        return ((await k.request({ type: 'massProps', tag: 'q' } as never)).result as { volume: number }).volume;
      };
      const hole = Math.PI * 9 * 10;
      expect(await volume()).toBeCloseTo(20 * 30 * 10 - hole, 4);
      part.variables.find((v) => v.name === 'width')!.expr = '25';
      expect(await volume()).toBeCloseTo(25 * 30 * 10 - hole, 4);
    }, 60000);
    it('a box goes where the formulas of its position put it', async () => {
      const r = await model(placed, '60_part_primitives', { object: 'Box' }), part = r.part as unknown as { features: Feat[]; variables: Array<{ name: string; expr: string }> };
      expect(r.warnings.filter((w) => /^expression/.test(w.code))).toEqual([]);
      const at = async () => {
        const g = await k.request({ type: 'regen', tag: 'p', part } as never);
        expect((g.result as { errors: unknown[] }).errors).toEqual([]);
        return ((await k.request({ type: 'massProps', tag: 'p' } as never)).result as { com: number[] }).com;
      };
      const near = (got: number[], want: number[]) => want.forEach((w, i) => expect(got[i]).toBeCloseTo(w, 6));
      const [cx, cy, cz] = await at();
      part.variables.find((v) => v.expr === '30')!.expr = '36'; // 6 higher: x + 1, y - 6, z + 6 and half of the 6 of its height
      near(await at(), [cx + 1, cy - 6, cz + 9]);
    }, 60000);
  });
});
