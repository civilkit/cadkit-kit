// Solids with a spherical face that kernels before 0.8.68 read wrong or did not draw. The STEP texts are made here; the right numbers are the closed
// formulas (Open CASCADE reads the same from the same files).
// The importer notices all of them, because it compares the numbers and asks whether every face is drawn (stored.ts).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { turnedSpheres } from './roundSurfaces';
import { blobKey } from './stored';

const FRAME = `#90=CLOSED_SHELL('',(FACES));
#91=MANIFOLD_SOLID_BREP('b',#90);
#92=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));
#93=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));
#94=(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT());
#95=UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-6),#92,'','');
#96=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#95))GLOBAL_UNIT_ASSIGNED_CONTEXT((#92,#93,#94))REPRESENTATION_CONTEXT('',''));
#97=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#91),#96);
#98=APPLICATION_CONTEXT('automotive design');
#99=PRODUCT_CONTEXT('',#98,'mechanical');
#100=PRODUCT('b','b','',(#99));
#101=PRODUCT_DEFINITION_FORMATION('','',#100);
#102=PRODUCT_DEFINITION_CONTEXT('part definition',#98,'design');
#103=PRODUCT_DEFINITION('','',#101,#102);
#104=PRODUCT_DEFINITION_SHAPE('','',#103);
#105=SHAPE_DEFINITION_REPRESENTATION(#104,#97);`;
const step = (body: string, faces: string) => `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('b','',(''),(''),'','','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));
ENDSEC;
DATA;
#1=CARTESIAN_POINT('',(0.,0.,0.));
#2=DIRECTION('',(0.,0.,1.));
#3=DIRECTION('',(1.,0.,0.));
#4=DIRECTION('',(0.,1.,0.));
${body}
${FRAME.replace('FACES', faces)}
ENDSEC;
END-ISO-10303-21;
`;
/** the axis of the sphere, and where its angle begins */
type Axis = 'x' | 'y' | 'z';
const AXIS: Record<Axis, string> = { x: '#3,#2', y: '#4,#3', z: '#2,#3' };

/** A quarter of a ball of radius 5: the sphere between the half circles in y = 0 (x > 0) and x = 0 (y > 0), and two half discs. */
const quarter = (axis: Axis, sense = '.T.') => step(`#5=DIRECTION('',(0.,-1.,0.));
#6=DIRECTION('',(-1.,0.,0.));
#7=DIRECTION('',(0.,0.,-1.));
#8=CARTESIAN_POINT('',(0.,0.,-5.));
#9=CARTESIAN_POINT('',(0.,0.,5.));
#10=VERTEX_POINT('',#8);
#11=VERTEX_POINT('',#9);
#12=AXIS2_PLACEMENT_3D('',#1,#5,#7);
#13=CIRCLE('',#12,5.);
#14=EDGE_CURVE('',#10,#11,#13,.T.);
#15=AXIS2_PLACEMENT_3D('',#1,#3,#7);
#16=CIRCLE('',#15,5.);
#17=EDGE_CURVE('',#10,#11,#16,.T.);
#18=VECTOR('',#2,1.);
#19=LINE('',#8,#18);
#20=EDGE_CURVE('',#10,#11,#19,.T.);
#21=PLANE('',#12);
#22=ORIENTED_EDGE('',*,*,#14,.T.);
#23=ORIENTED_EDGE('',*,*,#20,.F.);
#24=EDGE_LOOP('',(#22,#23));
#25=FACE_OUTER_BOUND('',#24,.T.);
#26=ADVANCED_FACE('',(#25),#21,.T.);
#27=AXIS2_PLACEMENT_3D('',#1,#6,#7);
#28=PLANE('',#27);
#29=ORIENTED_EDGE('',*,*,#17,.F.);
#30=ORIENTED_EDGE('',*,*,#20,.T.);
#31=EDGE_LOOP('',(#30,#29));
#32=FACE_OUTER_BOUND('',#31,.T.);
#33=ADVANCED_FACE('',(#32),#28,.T.);
#36=AXIS2_PLACEMENT_3D('',#1,${AXIS[axis]});
#37=SPHERICAL_SURFACE('',#36,5.);
#38=ORIENTED_EDGE('',*,*,#17,.T.);
#39=ORIENTED_EDGE('',*,*,#14,.F.);
#40=EDGE_LOOP('',(#38,#39));
#41=FACE_OUTER_BOUND('',#40,.T.);
#42=ADVANCED_FACE('',(#41),#37,${sense});`, '#26,#33,#42');

/** A ball of radius 5 cut flat at z = 3: the disc of radius 4 and the big part of the sphere. */
const flat = (axis: Axis) => step(`#5=AXIS2_PLACEMENT_3D('',#1,${AXIS[axis]});
#6=SPHERICAL_SURFACE('',#5,5.);
#7=CARTESIAN_POINT('',(0.,0.,3.));
#8=AXIS2_PLACEMENT_3D('',#7,#2,#3);
#9=PLANE('',#8);
#10=CIRCLE('',#8,4.);
#11=CARTESIAN_POINT('',(4.,0.,3.));
#12=VERTEX_POINT('',#11);
#13=EDGE_CURVE('',#12,#12,#10,.T.);
#14=ORIENTED_EDGE('',*,*,#13,.T.);
#15=EDGE_LOOP('',(#14));
#16=FACE_OUTER_BOUND('',#15,.T.);
#17=ADVANCED_FACE('',(#16),#9,.T.);
#18=ORIENTED_EDGE('',*,*,#13,.F.);
#19=EDGE_LOOP('',(#18));
#20=FACE_OUTER_BOUND('',#19,.T.);
#21=ADVANCED_FACE('',(#20),#6,.T.);`, '#17,#21');

describe('spherical faces', { skip: !process.env.CK_WASM }, () => {
  let k: WorkerKernel;
  beforeAll(async () => { k = await createWorkerKernel(process.env.CK_WASM!); });
  afterAll(() => k?.close());
  const read = async (text: string) => {
    const ask = async (m: unknown) => ((await k.request(m as never)) as { result: any }).result, blob = await blobKey(text);
    const r = await ask({ type: 'regen', tag: 's', part: { format: 'ck-part', version: 1, name: 'x', seq: 2, blobs: { [blob]: text }, features: [{ type: 'importStep', id: 'F1', blob, heal: true }] }, opts: { noView: true } });
    const m = await ask({ type: 'massProps', tag: 's' });
    return { errors: r.errors.length as number, volume: +m.volume.toFixed(3), area: +m.area.toFixed(3), undrawn: (await ask({ type: 'exportMesh', tag: 's', quality: 'normal' })).failed.length as number };
  };
  const ball = (part: number) => +((4 / 3) * Math.PI * 125 * part).toFixed(3), QUARTER = { errors: 0, volume: ball(1 / 4), area: 157.08 }, FLAT = { errors: 0, volume: 469.145, area: 301.593, undrawn: 0 };

  it('a quarter of a ball, wherever the axis points', async () => {
    for (const axis of ['x', 'y', 'z'] as const) expect(await read(quarter(axis)), axis).toEqual({ ...QUARTER, undrawn: 0 });
  }, 30000);
  it('its sphere facing the other way: the other three quarters', async () => {
    expect(await read(quarter('z', '.F.'))).toEqual({ errors: 0, volume: ball(3 / 4), area: 314.159, undrawn: 0 });
  }, 30000);
  it('a ball with a flat, wherever the axis points', async () => {
    for (const axis of ['x', 'y', 'z'] as const) expect(await read(flat(axis)), axis).toEqual(FLAT);
  }, 30000);
  it('a ball with a small notch, from its BRep text and from its STEP text, wherever the axis points', async () => {
    const data = readFileSync(`${process.cwd()}/packages/fcstd/corpus/shapes/ball_notch.brp`, 'latin1'), ask = async (m: unknown) => ((await k.request(m as never)) as { result: any }).result;
    await ask({ type: 'importBrep', tag: 'n', name: 'n', data });
    expect((await ask({ type: 'massProps', tag: 'n' })).volume).toBeCloseTo(518.9273, 3);
    const step = await ask({ type: 'step', tag: 'n', name: 'n' });
    for (const t of [step, ...turnedSpheres(step)]) expect((await read(t)).volume).toBeCloseTo(518.9273, 3);
  }, 30000);
});
