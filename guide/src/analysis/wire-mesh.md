# Wire mesh

**Evaluate > Wire mesh** shows how ready-made square mesh (welded or woven wire) would sit on a shape,
and gives you the files to build it: a flat blank to cut and a printable former to bend it over.

> **Geometry only.** The wires keep their cell size and the cells skew into diamonds. Wire stiffness,
> springback, weld strength and buckling are **not** predicted. Try a piece of your real mesh before
> relying on a result.

## Open the panel

Open or import a part, look at the side you want to cover, and choose **Evaluate > Wire mesh**. Any body
works: a solid, a surface, a SubD body or an imported mesh. Nothing is added to the feature history, and
the settings are saved with the part.

| Setting | What it does |
|---|---|
| Body | Which body to cover |
| Cell size | Spacing of your mesh, in mm |
| Wire gauge | Wire diameter, in mm. It must be under half the cell size |
| Wire | The metal, for the weight |
| Side covered | The side in view, or an axis direction. **Cover the side in view now** takes the current view |
| Wire angle | Turns the two starting wires |
| Pick start point | Click the part where you will fix the mesh first. **Start in middle** undoes it |

## Read the drape

The wires are drawn on the part. **Green** cells are square, **yellow** are skewed about 25 degrees and
**red** 40 degrees or more. The drape stops at 60 degrees, so an uncovered patch means square mesh will
not follow the shape from that start. Turning the angle or moving the start point often helps.

The panel counts the straight **wires**, their **total length** and **weight**, how much of the chosen side
is **covered**, and the typical and worst **skew**.

One blank covers one side. To go all round, cover each side in turn and join the pieces yourself.

## The flat blank

**SVG** and **DXF** give the mesh laid flat at full size, with the outline to cut, a red start mark and an
up arrow. The DXF has the layers `MESH`, `CUT` and `START`, in mm. Print the SVG at 100 % and check the
50 mm bar.

## A pattern on the mesh

**Load SVG** lays a flat drawing on the mesh the way fabric would take it: a printed or cut pattern, lettering
converted to paths, a perforation. It is drawn in blue on the part and added to the flat blank in its own layer
(`PATTERN` in the DXF), so a pattern cut or printed on the flat sheet lands where you saw it.

**Size** scales it; **Move across** and **Move up** slide its middle away from the start point. Whatever falls
outside the covered area is left off, and the panel says how much. Lines, arcs and curves are read; fills,
images and live text are not. The drawing is saved with the part unless the file is very large.

The flat-to-shape mapping is the mesh drape, so it is as good as that: check heavily skewed areas.

## Wire frame

Choose **Wire frame** at the top of the panel to turn the skin into single wires all over, at the gauge you set.

| Pattern | What it makes |
|---|---|
| Sections, two ways | Flat cuts through the whole skin across its two longest directions. Each wire lies in a plane. |
| Square grid (one side) | The draped square mesh as wires. It covers the side you pick, not the whole skin. |
| Triangles | Triangles about the spacing across, over the whole skin. The stiffest and the most wire. |
| Hexagons | A honeycomb over the whole skin. |
| Cage or body edges | A wire on the skin under every edge of the SubD cage, or along the body edges when there is no SubD. |

A surface with an open border also gets a rim wire round it. The panel lists the number of wires, total length, weight and joints.

**Add the wires to the model** puts them in as a mesh body (one undo step). Each wire is a closed tube and crossing
wires run into each other. **STL** saves the same tubes. **STEP lines** saves the centre lines only, not solid rods.
**Bending templates** (PDF, SVG or DXF) draw each wire at full size on A4: lay the wire on the paper and bend it
to the line. X marks its start, ticks mark where other wires cross, numbered. A wire that lies flat (every wire of
the Sections pattern) is exact. One that does not is drawn from two sides with a bend table of straight lengths,
bend angles and turns; treat it as a guide and check it on the former. A wire bigger than a page runs over several
sheets to tape together. Check the 50 mm bar after printing.

**Cut list** saves a CSV of every wire and its length. Weight and lengths are along the centre line and do not allow
for joints or bend radius.

## Flat panels

For sheet metal, card or fabric, **Flat panels** cuts the skin along seams and lays each panel flat at full size.
A surface curved two ways cannot lie flat without stretching. More seams mean less of it, and the panel shows what
is left: green keeps its size, yellow is 5% and red 10% or more stretch or shrink. Stiff sheet will not take the
red areas; fabric may.

Seams are suggested from the direction each part of the skin faces (**Six sides** or **Two halves**); picking your
own seam lines is not built yet. **Draw the wire pattern on them** carries the current wire frame pattern onto the
panels. SVG and DXF hold the outlines and pattern at full size. **Seam allowance** (0 to start) adds that much
round each panel: cut on the solid line and join on the dashed one. No bend lines are added.

## The former

**Export former** downloads a zip of STL pieces: the shape shrunk by one wire gauge, hollowed to the
**wall** thickness, and cut so each piece fits your printer. **Pilot holes** go round each rim and along
the two starting wires, for screwing the mesh down.

- Set the pilot hole to 0 for none.
- A hollow part is printed from its outside only.
- Where a body has several separate lumps, only the largest is used.
- The pieces have no locating pins: line them up by their edges.

## Building it

1. Print the former pieces and join them.
2. Cut the mesh to the blank's outline.
3. Fix the start point, then the two starting wires along their rows of holes.
4. Smooth the mesh outward from there, screwing it down as you go.
