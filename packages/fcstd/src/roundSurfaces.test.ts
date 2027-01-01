import { describe, expect, it } from 'vitest';
import { roundSurfaces } from './roundSurfaces';

/** a circle of radius 2 about `c` (normal `n`), turned about the z axis */
const turned = (c: string, n: string, sense = 'T') => `DATA;
#1=CARTESIAN_POINT('',(${c}));
#2=DIRECTION('',(${n}));
#3=DIRECTION('',(0.,0.,1.));
#4=AXIS2_PLACEMENT_3D('',#1,#2,#3);
#5=CIRCLE('',#4,2.);
#6=CARTESIAN_POINT('',(0.,0.,0.));
#7=DIRECTION('',(0.,0.,1.));
#8=AXIS1_PLACEMENT('',#6,#7);
#9=SURFACE_OF_REVOLUTION('',#5,#8);
#10=ADVANCED_FACE('',(#20,#21),#9,.${sense}.);
ENDSEC;
`;

describe('circles turned about an axis in STEP text', () => {
  it('a circle beside the axis is a torus; the face is turned when the old surface faced inward', () => {
    const [t, ...more] = roundSurfaces(turned('10.,0.,5.', '0.,1.,0.'));
    expect(more).toHaveLength(0);
    expect(t).toContain("#9=TOROIDAL_SURFACE('',#14,10.,2.);"); expect(t).toContain("#11=CARTESIAN_POINT('',(0.,0.,5.));");
    expect(t).toContain("#10=ADVANCED_FACE('',(#20,#21),#9,.F.);");
    expect(roundSurfaces(turned('10.,0.,5.', '0.,-1.,0.'))[0]).toContain('#9,.T.);');
    expect(t.indexOf('#14=')).toBeLessThan(t.indexOf('ENDSEC;'));
  });
  it('a circle about a point of the axis is a sphere: both sides are offered', () => {
    const list = roundSurfaces(turned('0.,0.,5.', '0.,1.,0.'));
    expect(list).toHaveLength(2);
    expect(list.every((t) => t.includes("SPHERICAL_SURFACE('',#14,2.)"))).toBe(true);
    expect(list.map((t) => /#9,\.([TF])\.\)/.exec(t)![1])).toEqual(['T', 'F']);
  });
  it('anything else is left as it is: a tilted circle, one that is not in the plane of the axis, one that crosses it', () => {
    for (const [c, n] of [['10.,0.,5.', '0.,1.,0.1'], ['10.,0.01,5.', '0.,1.,0.'], ['1.,0.,5.', '0.,1.,0.']]) expect(roundSurfaces(turned(c, n))).toEqual([]);
  });
});
