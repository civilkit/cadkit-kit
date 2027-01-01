"""Shapes for brepStep.kernel.test.ts: solids whose surfaces and seams need care to be written as STEP. Prints the volume of each.
Run with a Python that has OCP: python make_written.py (writes the .brp files beside it, in version 1 of the text format)."""
import math, os
from OCP.gp import gp_Ax1, gp_Ax2, gp_Dir, gp_Parab, gp_Pnt, gp_Vec
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakeWire
from OCP.BRepGProp import BRepGProp
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder, BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol, BRepPrimAPI_MakeSphere, BRepPrimAPI_MakeTorus
from OCP.BRepTools import BRepTools
from OCP.GC import GC_MakeArcOfCircle, GC_MakeArcOfParabola
from OCP.GProp import GProp_GProps
from OCP.GeomAPI import GeomAPI_Interpolate
from OCP.Message import Message_ProgressRange
from OCP.TopTools import TopTools_FormatVersion
from OCP.collections import HArray1_gp_Pnt

HERE = os.path.dirname(os.path.abspath(__file__))
at, cut = (lambda r, z: gp_Pnt(r, 0, z)), (lambda a, b: BRepAlgoAPI_Cut(a, b).Shape())
def face(*edges):
    w = BRepBuilderAPI_MakeWire()
    for e in edges: w.Add(BRepBuilderAPI_MakeEdge(*e).Edge())
    return BRepBuilderAPI_MakeFace(w.Wire()).Face()
turn = lambda f: BRepPrimAPI_MakeRevol(f, gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1))).Shape()

def apple():  # a circle of 5 about a point 2 beside the axis, the part of it on that side, cut off flat 2 below the middle and 3 above
    z = lambda h: 2 + math.sqrt(25 - h * h)
    return turn(face((at(0, -2), at(z(-2), -2)), (GC_MakeArcOfCircle(at(z(-2), -2), at(7, 0), at(z(3), 3)).Value(),), (at(z(3), 3), at(0, 3)), (at(0, 3), at(0, -2))))
def bowl():  # z = r * r / 8 up to a radius of 8
    p = GC_MakeArcOfParabola(gp_Parab(gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(0, -1, 0), gp_Dir(0, 0, 1)), 2), at(0, 0), at(8, 8), True).Value()
    return turn(face((p,), (at(8, 8), at(0, 8)), (at(0, 8), at(0, 0))))
def closed():  # a closed spline through six points, extruded
    p = HArray1_gp_Pnt(1, 6)
    for i in range(6): p.SetValue(i + 1, gp_Pnt((10 + 3 * (i % 2)) * math.cos(i * math.pi / 3), (10 + 3 * (i % 2)) * math.sin(i * math.pi / 3), 0))
    c = GeomAPI_Interpolate(p, True, 1e-7); c.Perform()
    return BRepPrimAPI_MakePrism(face((c.Curve(),)), gp_Vec(0, 0, 4)).Shape()
SHAPES = {
    'hollow': cut(BRepPrimAPI_MakeBox(gp_Pnt(-10, -10, -10), 20, 20, 20).Shape(), BRepPrimAPI_MakeSphere(5).Shape()),
    'apple': apple(), 'bowl': bowl(), 'closed': closed(),
    # the hole goes in from outside, over the point where the two seams of the ring meet
    'ring': cut(BRepPrimAPI_MakeTorus(20, 5).Shape(), BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(20, 0, 0), gp_Dir(1, 0, 0)), 2, 20).Shape()),
}
for name, s in SHAPES.items():
    g = GProp_GProps(); BRepGProp.VolumeProperties_s(s, g, 1e-9); print(name, round(g.Mass(), 6))
    BRepTools.Write_s(s, os.path.join(HERE, f'written_{name}.brp'), False, False, TopTools_FormatVersion.TopTools_FormatVersion_VERSION_1, Message_ProgressRange())
