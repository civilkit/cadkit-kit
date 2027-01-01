"""Stored shapes that are sound in FreeCAD and need care to be read: solids that touch themselves, and a pipe bend whose circle leans a little.
Run with a Python that has OCP: python make.py (writes the .brp files beside it, in version 1 of the text format)."""
import os
from OCP.gp import gp_Pnt, gp_Ax1, gp_Ax2, gp_Dir, gp_Circ
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeRevol
from OCP.BRepAlgoAPI import BRepAlgoAPI_Fuse
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_MakeWire, BRepBuilderAPI_MakeFace
from OCP.BRepTools import BRepTools
from OCP.TopTools import TopTools_FormatVersion
from OCP.Message import Message_ProgressRange
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp

HERE = os.path.dirname(os.path.abspath(__file__))
box = lambda x, y, z, a, b, c: BRepPrimAPI_MakeBox(gp_Pnt(x, y, z), a, b, c).Shape()
fuse = lambda a, b: BRepAlgoAPI_Fuse(a, b).Shape()

def save(name, s):
    g = GProp_GProps(); BRepGProp.VolumeProperties_s(s, g)
    BRepTools.Write_s(s, os.path.join(HERE, name + '.brp'), False, False, TopTools_FormatVersion.TopTools_FormatVersion_VERSION_1, Message_ProgressRange())
    print(name, round(g.Mass(), 6))

plate = box(0, 0, 0, 20, 20, 4)
save('touch_edge', fuse(fuse(plate, box(2, 2, 4, 8, 8, 6)), box(10, 10, 4, 8, 8, 6)))      # two blocks on a plate meet in one upright edge
save('touch_point', fuse(fuse(fuse(plate, box(2, 2, 4, 8, 8, 6)), box(10, 10, 10, 6, 6, 4)), box(14, 14, 4, 6, 6, 6)))  # a block on a post touches the first block with one corner
c = gp_Circ(gp_Ax2(gp_Pnt(40, 0, 0), gp_Dir(3e-5, 1, 0)), 5)
w = BRepBuilderAPI_MakeWire(BRepBuilderAPI_MakeEdge(c).Edge()).Wire()
save('pipe_bend', BRepPrimAPI_MakeRevol(BRepBuilderAPI_MakeFace(w).Face(), gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1)), 2.6).Shape())

from OCP.BRepPrimAPI import BRepPrimAPI_MakeSphere
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
save('ball_notch', BRepAlgoAPI_Cut(BRepPrimAPI_MakeSphere(gp_Pnt(0, 0, 0), 5).Shape(), box(3, 1, 1, 6, 6, 6)).Shape())  # for kernelSpheres.kernel.test.ts
