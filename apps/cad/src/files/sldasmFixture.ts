// A synthetic SolidWorks assembly container for tests (no third-party file): the component tree stream only. TOP holds the part
// `Plate` twice (the second hidden) and a sub-assembly holding `Bracket` once.

const crc32 = (b: Uint8Array): number => {
  let c = 0xffffffff;
  for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return (c ^ 0xffffffff) >>> 0;
};
const le = (n: number, bytes: number): number[] => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 0xff);

/** One stream of the container, stored (not compressed). */
function container(name: string, data: Uint8Array): Uint8Array {
  const out = [0, 0, 0, 0, 0, 0, 0, 4, 0x14, 0x00, 0x06, 0x00, 0x08, 0x00, ...le(0, 4), ...le(crc32(data), 4), ...le(5 + data.length, 4), ...le(data.length, 4), ...le(name.length, 4),
    ...[...name].map((c) => ((c.charCodeAt(0) << 4) | (c.charCodeAt(0) >> 4)) & 0xff), 1, ...le(data.length, 2), ...le(~data.length & 0xffff, 2), ...data, ...new Array(16).fill(0)];
  return new Uint8Array(out);
}

const ID = '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1';
const at = (xMetres: number): string => `1 0 0 0 0 1 0 0 0 0 1 0 ${xMetres} 0 0 1`;
const ref = (who: string, n: number, model: string, transform = ID, hidden = false): string =>
  `<swReference id="${who}${n}" swComponentName="${who}" swReferenceNumber="${n}" swConfigurationName="Default" swSuppressed="NO" swHidden="${hidden ? 'YES' : 'NO'}" swModelRef="${model}" swTransform="${transform}"/>`;

export function syntheticAssembly(): Uint8Array {
  const xml = `<?xml version="1.0"?><swSolidWorks><swHeader><swFile id="3" swDocType="ASSEMBLY" swPath="C:\\x\\TOP.SLDASM"/><swFile id="6" swDocType="PART" swPath="C:\\x\\Plate.SLDPRT"/>`
    + `<swFile id="7" swDocType="PART" swPath="C:\\x\\Bracket.SLDPRT"/><swFile id="9" swDocType="ASSEMBLY" swPath="C:\\x\\SUB.SLDASM"/></swHeader><swModelList>`
    + `<swModel id="5" swName="Plate" swConfigurationName="Default" swFileRef="6"/><swModel id="4" swName="Bracket" swConfigurationName="Default" swFileRef="7"/>`
    + `<swModel id="8" swName="SUB" swConfigurationName="Default" swFileRef="9">${ref('Bracket', 1, '4')}</swModel>`
    + `<swModel id="2" swName="TOP" swConfigurationName="Default" swConfigurationId="0" swFileRef="3">${ref('Plate', 1, '5')}${ref('Plate', 2, '5', at(0.05), true)}${ref('SUB', 1, '8', at(0.1))}</swModel></swModelList>`
    + `<swConfigurationList><swConfiguration id="1" swName="Default" swMostRecentConfiguration="YES" swModelRef="2"/></swConfigurationList></swSolidWorks>`;
  return container('swXmlContents/COMPINSTANCETREE', new TextEncoder().encode(xml));
}

// ---- mates: the object stream `Contents/Config-0-MatesList`, as the kernel's own assembly tests write it ----

const u16 = (n: number): number[] => le(n, 2);
const u32 = (n: number): number[] => le(n, 4);
const f64 = (...v: number[]): number[] => { const b = new Uint8Array(8 * v.length), d = new DataView(b.buffer); v.forEach((x, i) => d.setFloat64(8 * i, x, true)); return [...b]; };
const mstr = (s: string): number[] => [0xff, 0xfe, 0xff, s.length, ...[...s].flatMap((c) => u16(c.charCodeAt(0)))];

/** Geometry one side of a mate is on, in metres, in the part's own coordinates placed as the assembly places it. */
export type SideGeom = { plane: { at: number[]; normal: number[] } } | { axis: { at: number[]; dir: number[]; radius: number } };
export interface SyntheticSide { /** e.g. `Base-1@TOP` */ ref: string; /** 4x4 as in the component tree */ placement: number[]; geom: SideGeom }
export interface SyntheticMate { kind: 'Concentric' | 'Coincident'; name: string; sides: [SyntheticSide, SyntheticSide] }

const geometry = (g: SideGeom): number[] => ('plane' in g
  ? [...f64(0.01, -0.01, 0.01, -0.01), ...f64(...g.plane.at), ...f64(...g.plane.normal), 1, ...f64(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1)]
  : [...f64(0.01, -0.01, 0.01, -0.01), ...f64(...g.axis.at), ...f64(...g.axis.dir), ...f64(g.axis.radius), 1, ...new Array(8).fill(0x77)]);

function sideRecord(placement: number[], mate: number, number: number, geom: SideGeom): number[] {
  const turned = [0, 1, 2].some((r) => [0, 1, 2].some((c) => placement[4 * r + c] !== (r === c ? 1 : 0)));
  const place = [1, 0, turned ? 1 : 0, ...(turned ? [0, 1, 2].flatMap((r) => [0, 1, 2].flatMap((c) => f64(placement[4 * r + c]!))) : []), ...f64(...placement.slice(12, 15)), ...f64(1)];
  return [...u32(0x7b), ...place, 0, ...place, 0, 1, 0, 0, 0, 0, 0, 0, 0, ...[mate, 180 + number, number, 2, 7000].flatMap(u32), ...geometry(geom)];
}

export function matesStream(mates: SyntheticMate[]): Uint8Array {
  const out = [0x58, 1, 0, 0, ...u16(mates.length)];
  mates.forEach((m, i) => {
    const cls = `moMate${m.kind}`, id = 0x20 + i;
    out.push(0xff, 0xff, 1, 0, ...u16(cls.length), ...new TextEncoder().encode(cls), 0x20, 0x80, ...mstr(m.name), 0, 1, 0, 0, 0, 0, 0, ...u32(((id << 8) | 0xc0) >>> 0), 0, 0, 0, 0, 0,
      0xff, 0xfe, 0xff, ...new Array(13).fill(0), 0, ...new Array(8).fill(0));
    m.sides.forEach((s, k) => out.push(...mstr(s.ref), ...sideRecord(s.placement, id, k, s.geom)));
    out.push(0, 0, 0, 0, 0, 0);
  });
  return new Uint8Array(out);
}

/** A hinge: `Base` grounded at the origin and `Arm` on top of it, held by a concentric mate on the vertical axis through
 *  (5, 5) mm and a coincident mate of the two touching faces (the parts are boxes `w` x `d` x `h` mm from their origin). */
export function hingeAssembly(box = { w: 20, d: 10, h: 5 }): Uint8Array {
  const up = [0, 0, 1], m = 1 / 1000, base = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], arm = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, box.h * m, 1];
  const xml = `<?xml version="1.0"?><swSolidWorks><swHeader><swFile id="3" swDocType="ASSEMBLY" swPath="C:\\x\\TOP.SLDASM"/><swFile id="6" swDocType="PART" swPath="C:\\x\\Base.SLDPRT"/><swFile id="7" swDocType="PART" swPath="C:\\x\\Arm.SLDPRT"/></swHeader><swModelList>`
    + `<swModel id="5" swName="Base" swConfigurationName="Default" swFileRef="6"/><swModel id="4" swName="Arm" swConfigurationName="Default" swFileRef="7"/>`
    + `<swModel id="2" swName="TOP" swConfigurationName="Default" swConfigurationId="0" swFileRef="3">${ref('Base', 1, '5')}${ref('Arm', 1, '4', arm.join(' '))}</swModel></swModelList>`
    + `<swConfigurationList><swConfiguration id="1" swName="Default" swMostRecentConfiguration="YES" swModelRef="2"/></swConfigurationList></swSolidWorks>`;
  const axis = (z: number): SideGeom => ({ axis: { at: [5 * m, 5 * m, z * m], dir: up, radius: 2 * m } });
  const face = (z: number, n: number[]): SideGeom => ({ plane: { at: [5 * m, 5 * m, z * m], normal: n } });
  const a = (geom: SideGeom): SyntheticSide => ({ ref: 'Base-1@TOP', placement: base, geom });
  const b = (geom: SideGeom): SyntheticSide => ({ ref: 'Arm-1@TOP', placement: arm, geom });
  const mates = matesStream([
    { kind: 'Concentric', name: 'Concentric1', sides: [a(axis(0)), b(axis(box.h + 1))] },
    { kind: 'Coincident', name: 'Coincident1', sides: [a(face(box.h, up)), b(face(box.h, [0, 0, -1]))] },
  ]);
  const tree = container('swXmlContents/COMPINSTANCETREE', new TextEncoder().encode(xml)), list = container('Contents/Config-0-MatesList', mates);
  return new Uint8Array([...tree, ...list.slice(8)]);
}

/** A chain of two hinges: `Base` grounded, `Pan` on top of it turning about (5, 5), `Tilt` on top of the pan and set 8 mm along x,
 *  turning about (13, 5). Turning the first hinge must carry the tilt with the pan. Parts are boxes `h` mm high from their origin. */
export function chainAssembly(h = 10): Uint8Array {
  const m = 1 / 1000, up = [0, 0, 1], at = (x: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x * m, 0, z * m, 1];
  const places = { Base: at(0, 0), Pan: at(0, h), Tilt: at(8, 2 * h) }, names = Object.keys(places) as Array<keyof typeof places>;
  const xml = `<?xml version="1.0"?><swSolidWorks><swHeader><swFile id="3" swDocType="ASSEMBLY" swPath="C:\\x\\TOP.SLDASM"/>${names.map((n, i) => `<swFile id="${6 + i}" swDocType="PART" swPath="C:\\x\\${n}.SLDPRT"/>`).join('')}</swHeader><swModelList>`
    + names.map((n, i) => `<swModel id="${20 + i}" swName="${n}" swConfigurationName="Default" swFileRef="${6 + i}"/>`).join('')
    + `<swModel id="2" swName="TOP" swConfigurationName="Default" swConfigurationId="0" swFileRef="3">${names.map((n, i) => ref(n, 1, String(20 + i), places[n].join(' '))).join('')}</swModel></swModelList>`
    + `<swConfigurationList><swConfiguration id="1" swName="Default" swMostRecentConfiguration="YES" swModelRef="2"/></swConfigurationList></swSolidWorks>`;
  const side = (n: keyof typeof places, geom: SideGeom): SyntheticSide => ({ ref: `${n}-1@TOP`, placement: places[n], geom });
  const hinge = (parent: keyof typeof places, child: keyof typeof places, x: number, z: number, i: number): SyntheticMate[] => [
    { kind: 'Concentric', name: `Concentric${i}`, sides: [side(parent, { axis: { at: [x * m, 5 * m, 0], dir: up, radius: 2 * m } }), side(child, { axis: { at: [x * m, 5 * m, z * m], dir: up, radius: 2 * m } })] },
    { kind: 'Coincident', name: `Coincident${i}`, sides: [side(parent, { plane: { at: [x * m, 5 * m, z * m], normal: up } }), side(child, { plane: { at: [x * m, 5 * m, z * m], normal: [0, 0, -1] } })] },
  ];
  const tree = container('swXmlContents/COMPINSTANCETREE', new TextEncoder().encode(xml));
  const list = container('Contents/Config-0-MatesList', matesStream([...hinge('Base', 'Pan', 5, h, 1), ...hinge('Pan', 'Tilt', 13, 2 * h, 2)]));
  return new Uint8Array([...tree, ...list.slice(8)]);
}
