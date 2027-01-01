"""Shapes for drawn.kernel.test.ts: solids as add-ons for screws, nuts and sheet metal leave them, drawn here from plain numbers.
Run with a Python that has OCP: python make_drawn.py (writes the .brp files beside it, in version 1 of the text format)."""
import math, os
from OCP.gp import gp_Ax1, gp_Ax2, gp_Circ, gp_Dir, gp_Pnt, gp_Vec
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common, BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakeWire
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCP.BRepTools import BRepTools
from OCP.GC import GC_MakeArcOfCircle
from OCP.Message import Message_ProgressRange
from OCP.TopTools import TopTools_FormatVersion

at = lambda r, z: gp_Pnt(r, 0, z)
def turned(points):
    """a section in the xz plane about z; a point given as ('arc', middle, end) is reached by an arc"""
    w, p = BRepBuilderAPI_MakeWire(), points[0]
    for q in points[1:] + [points[0]]:
        if q[0] == 'arc':
            w.Add(BRepBuilderAPI_MakeEdge(GC_MakeArcOfCircle(at(*p), at(*q[1]), at(*q[2])).Value()).Edge()); p = q[2]
        elif q != p:
            w.Add(BRepBuilderAPI_MakeEdge(at(*p), at(*q)).Edge()); p = q
    return BRepPrimAPI_MakeRevol(BRepBuilderAPI_MakeFace(w.Wire()).Face(), gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1))).Shape()
def outline(points, z, h):
    w = BRepBuilderAPI_MakeWire()
    for a, b in zip(points, points[1:] + points[:1]): w.Add(BRepBuilderAPI_MakeEdge(gp_Pnt(*a, z), gp_Pnt(*b, z)).Edge())
    return BRepPrimAPI_MakePrism(BRepBuilderAPI_MakeFace(w.Wire()).Face(), gp_Vec(0, 0, h)).Shape()
hexagon = lambda flat, z, h: outline([(flat / math.sqrt(3) * math.cos(i * math.pi / 3), flat / math.sqrt(3) * math.sin(i * math.pi / 3)) for i in range(6)], z, h)
cut, common, fuse = (lambda a, b: BRepAlgoAPI_Cut(a, b).Shape()), (lambda a, b: BRepAlgoAPI_Common(a, b).Shape()), (lambda a, b: BRepAlgoAPI_Fuse(a, b).Shape())

def nut():  # flats 8 apart, the corners cut at 30 degrees, a hole of 4.2 with countersinks
    e, f = 8 / math.sqrt(3), 3.8; d = (e - f) * math.tan(math.pi / 6)
    return common(turned([(2.1, .3), (2.4, 0), (f, 0), (e, d), (e, 4 - d), (f, 4), (2.4, 4), (2.1, 3.7)]), hexagon(8, 0, 4))
def screw(dome):  # shank 4, head 7 (a cylinder, or a part of a ball about the axis), socket 3 with a drilled end and a countersink, a rounding under the head
    c = .2 * (1 - math.sqrt(.5)); ball = lambda r: (r, math.sqrt(3.5 ** 2 + 1.5 ** 2 - r * r) - 1.5); top = ball(1.9)[1] if dome else 4; head = [('arc', ball(2.9), ball(1.9))] if dome else [(3.5, 3.7), (3.2, 4)]
    s = turned([(0, -10), (1.7, -10), (2, -9.7), (2, -.2), ('arc', (2 + c, -c), (2.2, 0)), (3.5, 0)] + head + [(0, top)]); e = 3 / math.sqrt(3)
    hole = common(hexagon(3, .2, top), turned([(0, .4), (2.5, .4 + 2.5 * math.tan(math.pi / 6)), (2.5, top + 1), (0, top + 1)])); sink = turned([(0, top - 1), (0, top + .5), (e + .55, top + .5), (e + .05, top), (e - .95, top - 1)])
    return cut(cut(s, hole), sink)
def steps():  # a wall with two rebates: three outlines on each other
    return fuse(fuse(outline([(0, 0), (20, 0), (20, 6), (0, 6)], 0, 5), outline([(0, 0), (20, 0), (20, 4), (0, 4)], 5, 7)), outline([(0, 0), (14, 0), (14, 4), (0, 4)], 12, 3))
HERE = os.path.dirname(os.path.abspath(__file__))
for name, s in (('nut', nut()), ('socket', screw(False)), ('dome', screw(True)), ('steps', steps())):
    BRepTools.Write_s(s, os.path.join(HERE, f'drawn_{name}.brp'), False, False, TopTools_FormatVersion.TopTools_FormatVersion_VERSION_1, Message_ProgressRange())
