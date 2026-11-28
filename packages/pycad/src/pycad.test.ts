import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { importPyCad, looksLikePyCad } from './index';
const ARM = readFileSync(process.cwd() + '/packages/pycad/samples/two_link_arm.py', 'utf8');

const BOX = `import sand3d as s3d
W = 40
b = s3d.box("Plate", W, 20, 5)
`;
describe('pycad', () => {
  it('sniffs Sand3D programs', () => {
    expect(looksLikePyCad(BOX)).toBe(true);
    expect(looksLikePyCad('print("hi")')).toBe(false);
  });
  it('builds a box with a variable', () => {
    const { part, report } = importPyCad(BOX, 'plate.py');
    const vars = part.variables as Array<{ name: string; expr: string }>;
    expect(vars).toEqual([{ name: 'W', expr: '40' }]);
    const feats = part.features as Array<Record<string, unknown>>;
    expect(feats.map((f) => f.type)).toEqual(['sketch', 'extrude']);
    expect(feats[1].depth).toBe('=5');
    expect((feats[0].constraints as Array<Record<string, unknown>>).some((c) => c.expr === '=abs((-(W)/(2)))' || String(c.expr).includes('W'))).toBe(true);
    expect(report.built.length).toBeGreaterThan(0);
  });
  it('cuts a hole and joins a cylinder', () => {
    const src = `import sand3d as s3d
b = s3d.box("Base", 40, 20, 5)
c = s3d.at(s3d.cylinder("Boss", 10, 8), z=5)
s3d.join(b, c)
s3d.hole(b, 4, on=[0, 0])
`;
    const { part, report } = importPyCad(src);
    const types = (part.features as Array<Record<string, unknown>>).map((f) => f.type);
    expect(types).toContain('hole');
    expect(types.filter((t) => t === 'extrude')).toHaveLength(2);
    expect(report.skipped).toEqual([]);
  });
  it('reports what it cannot build', () => {
    const { report } = importPyCad(BOX + 's3d.loft("L", 1, 2)\n');
    expect(report.skipped.join(' ')).toMatch(/loft/);
  });
  it('a two-link arm becomes an assembly with two hinges and stored studies', () => {
    const { part, report } = importPyCad(ARM, 'arm.py');
    const feats = part.features as Array<Record<string, any>>;
    expect(part.kind).toBe('assembly');
    expect(feats.filter((f) => f.type === 'insertPart').map((f) => f.name)).toEqual(['base', 'lower_link', 'upper_link']);
    expect(feats.filter((f) => f.type === 'insertPart').map((f) => f.fixed)).toEqual([true, false, false]);
    const mates = feats.filter((f) => f.type === 'mate');
    expect(mates.map((m) => [m.kind, m.name])).toEqual([['hinge', 'shoulder'], ['hinge', 'elbow']]);
    const motion = part.motion as { drivers: any[]; studies: any[] };
    expect(motion.drivers.map((d) => [d.min, d.max])).toEqual([[-20, 80], [-90, 90]]);
    expect(motion.studies).toHaveLength(2);          // the elbow hangs off the shoulder: one study each
    expect(Object.values(part.faceAppearance as Record<string, any>).map((c) => c.color)).toContain('#d9822b');
    expect(report.skipped).toEqual([]);
  });
  it('ids are F<number> and body names are kept', () => {
    const { part } = importPyCad(ARM, 'arm.py');
    const ids = JSON.stringify(part).match(/"id":"([^"]+)"/g)!.map((x) => x.slice(6, -1));
    expect(ids.filter((id) => !/^(F\d+|O|p\d+|e\d+|k\d+|eax|pa|pb|c|front|top|right|s\d+)$/.test(id))).toEqual([]);
    expect(Object.values(part.bodyNames as Record<string, string>)).toContain('lower_link / beam');
  });
  it('a range that is too long or has a zero step stops with a plain message, quickly', () => {
    const run = (r: string) => importPyCad(`import sand3d as s3d\nfor i in ${r}:\n    b = s3d.box("B", 10, 10, 5)\n`, 'x.py');
    const t0 = Date.now();
    expect(run('range(30000000)').report.skipped.join(' ')).toMatch(/too many/);
    expect(run('range(10, 0, 0)').report.skipped.join(' ')).toMatch(/step that is not 0/);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(run('range(3)').report.skipped).toEqual([]);
  });
  it('an articulated import says it adds joint pins', () => {
    const { report } = importPyCad(ARM, 'arm.py');
    expect(report.notes.join(' ')).toMatch(/joint pin/);
  });
  it('a function that calls itself without end is skipped with its line, and the rest of the program still builds', () => {
    const src = `import sand3d as s3d\ndef f(n):\n    return f(n + 1)\nx = f(1)\nb = s3d.box("Plate", 40, 20, 5)\n`;
    const { part, report } = importPyCad(src, 'rec.py');
    expect(report.skipped.join(' ')).toMatch(/calls itself without end/);
    expect(report.skipped.join(' ')).toMatch(/line [34]:/);
    expect((part.features as unknown[]).length).toBeGreaterThan(0);   // the plate was still made
  });
});
