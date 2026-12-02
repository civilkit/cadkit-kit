// A Python CAD program's material colours reach a STEP export: the import writes the look of each body into the document's `appearance`
// (keyed by the feature that made the body, and the insert in an assembly), and Export STEP sends the looks of the bodies as `colors`.
import { describe, expect, it } from 'vitest';
import { importPyCad } from '@kit/pycad';
import { faceOrigin, lookFor, readBodyFields, type BodyRow } from '../bodies';
import { stepExportColors } from './stepAttrs';

const SRC = `import sand3d as s3d
a = s3d.box("base", 40, 30, 10)
s3d.material(a, "rubber", color="#1b1c1f", roughness=0.6)
b = s3d.at(s3d.cylinder("knob", 12, 8), z=10)
s3d.material(b, "glossy_plastic", color="#c4121c")
s3d.assembly("two", a, b)
`;

describe('material colours of a Python CAD import in a STEP export', () => {
  it('each body of the assembly sends its colour, by lump index', () => {
    const { part } = importPyCad(SRC, 'two.py');
    const fields = readBodyFields(part);
    const keys = Object.keys(fields.appearance ?? {}).sort();
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe('F1002@F1');
    expect(keys[1]).toMatch(/^F200\d@F2$/);
    const [f1, f2] = keys.map((k) => k.split('@')[0]);
    // the rows as the app makes them: a body's look is read through the origin of its faces (the names the kernel gives the faces of a component)
    const row = (key: string, faces: string[]): Pick<BodyRow, 'key' | 'name' | 'docName' | 'look'> => ({ key, name: '', look: lookFor(fields, key, faceOrigin(faces[0])) });
    const rows = [row(`@body:${f1}.C0@F1.1`, [`${f1}.C0@F1.1`, `${f1}.S.e1@F1.1`]), row(`@body:${f2}.C0@F2.1`, [`${f2}.C0@F2.1`, `${f2}.S.e1@F2.1`])];
    expect(rows.map((r) => r.look.color)).toEqual(['#1b1c1f', '#c4121c']);
    expect(rows[1].look.clearcoat).toBe(1);
    const colors = stepExportColors(rows, fields, new Map([[rows[0].key, 0], [rows[1].key, 1]]));
    expect(colors['0'].map((c) => Math.round(c * 255))).toEqual([0x1b, 0x1c, 0x1f]);
    expect(colors['1'].map((c) => Math.round(c * 255))).toEqual([0xc4, 0x12, 0x1c]);
  });
  it('a single part does too', () => {
    const { part } = importPyCad('import sand3d as s3d\nb = s3d.box("B", 10, 20, 5)\ns3d.material(b, "brass")\n', 'b.py');
    const fields = readBodyFields(part);
    const look = lookFor(fields, '@body:F2.C0', faceOrigin('F2.C0'));
    expect(stepExportColors([{ key: '@body:F2.C0', name: '', look }], fields)['0'].map((c) => Math.round(c * 255))).toEqual([0xb8, 0x92, 0x3f]);
  });
});
