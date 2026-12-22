# SubD (subdivision) solids

A SubD solid is built from a **cage**: a net of points joined by quad faces that you push and pull. The smooth solid follows the cage. The part stores the cage, not the smooth faces, so you can go back and reshape it at any time.

CadKit uses Catmull-Clark subdivision. The kernel turns the cage into a solid made of B-spline faces each time the part rebuilds, so the result is an ordinary solid: you can fillet it, cut it, drill it and measure it like any other.

## Make a SubD solid

On the **Home** tab, in the Create group, **SubD box** is the main button. Its drop-down holds the others, including **SubD plane**, the start of a body panel:

| Command | The cage it starts from |
|---|---|
| **SubD box** | A box cage of 2 x 2 quads on each side, so it has points to move in the middle of every face |
| **SubD plane** | A flat sheet of 4 x 4 quads in the XY plane, facing up, with its four corners held. It is a surface, not a solid: add edge loops, shape it, **Cut in half and mirror** to work one half, and give it a thickness in the Panel section |
| **SubD ball** | A box cage pushed onto a ball. It is not a true sphere: its radius varies by about 2% |
| **SubD cylinder** | An 8-sided cylinder about Z with two bands. The ends come out rounded, not flat |

The new solid is centred on the origin. Its size is half the longest side of the body on screen, or 20 mm when the part has no body yet. It is added to the part as one feature (a SubD feature in the tree).

## What the tree note tells you

Next to a SubD feature the tree shows a note such as `240 faces, 216 exact, max deviation 0.0029 mm`. Read it as the accuracy of the solid against the true smooth surface of the cage:

- **Exact faces** are on the true Catmull-Clark surface. A face is exact where its four corners are regular points (each joins four edges) and no crease is near it.
- **The other faces are an approximation.** Next to a point that joins more or fewer than four edges (the corners of a box, the ends of a cylinder), or next to a crease, the true surface cannot be written as one B-spline face. Those faces are fitted to the true surface, and the kernel measures how far they stray. The **max deviation** is that measure, in mm.
- **Neighbouring faces meet without gaps (G0)**, so the solid is closed and valid. Where the cage has a point that does not join four edges, the surface is not guaranteed to be smooth across the seams: the normals are close but not equal. The solid is positionally continuous there, not tangent-continuous.
- The note says "all exact" only when every face is exact. It never rounds an approximation up to exact.

For the three starting shapes at the default 20 mm size, one smoothing step gives:

| Shape | Faces | Exact | Max deviation |
|---|---|---|---|
| SubD box | 240 | 216 | 0.0029 mm |
| SubD ball | 240 | 216 | 0.0027 mm |
| SubD cylinder | 416 | 352 | 0.067 mm |

Raising the smoothing level makes the approximated regions smaller (the box at level 2 has 528 faces, 504 exact, 0.0012 mm). A ball made this way is still within about 2% of a sphere because of the cage, not because of the conversion.

**Limits.** The cage must be closed: every edge belongs to exactly two faces. An open cage (a surface with a boundary) is not supported yet; the kernel refuses it with a message that says what to change. A cage may make at most 400,000 faces.

## Edit SubD

Select a SubD feature in the tree (a new SubD solid is selected for you). The cage appears over the solid with its points, edges and faces, and **Edit SubD** opens as a card beside the feature tree, in the same place as the other feature editors. It is made of sections you can fold:

- **View.** **Both** draws the cage over the smooth skin, **Cage** shows only the cage (its points and edges), **Skin** only the smooth surface, to judge its shape without the lines over it.
- **Selection.** Choose what a click picks: **Points**, **Edges** or **Faces**. The line under the buttons says what to do, and how many are selected once you have picked; **Clear** empties the selection. Shift or Ctrl adds to the selection. A face is picked by clicking inside its outline or on its centre dot. The **?** explains the dragging below.
- **Move.** Set the **Step (mm)**, then the **−** and **+** buttons of X, Y and Z move the selection by that much, for a precise move. A **Soft radius** above 0 makes a move (by button or by drag) bring the points around the selection along, less the further they are, up to that distance. With a reference mesh shown, **Slide on reference mesh** keeps the points that move on the mesh's surface.
- **Shape.** With faces picked, give a **Distance (mm)** and press **Extrude**: the faces grow outwards as new cage faces. With an edge picked, **Insert edge loop** adds a ring of new points and edges across the cage, so there is more cage to shape there. These appear only in the mode they belong to.
- **SubD tab, pie and commands.** Every action below is also a command: on the **SubD** ribbon tab, in the command search, and in the **SubD pie**, which opens on **R** (tap it, then flick or click a slice, or hold R and release over the slice). A command that cannot run says what it needs. **Select creased** (Edges mode) picks every creased edge at once, and **Delete faces** (Faces mode) deletes the picked faces: the cage opens, so a solid becomes a sheet (give it a Thickness to make it solid again), and a face another feature points at is kept.
- **Box select.** Press **X** (or Shift+drag from empty space) and drag a box over the cage: the points, edges or faces inside it, by the Pick mode, are picked. A box dragged to the right takes what is wholly inside; one dragged to the left also takes what it touches. Shift adds to the pick; nothing is hidden by the body, so the whole cage inside the box is picked.
- **Select loop / Select ring.** In Edges mode, these two buttons grow every picked edge: **Select loop** to its edge loop (the same as a double-click), **Select ring** to its edge ring, the row of parallel edges across a band of faces (it stops at a face that is not a four-sided one, or at an open edge). The picked edges then move, crease or loop together, so a whole band of the cage is one pick.
- **Mirror half.** On a closed SubD solid, **Cut in half and mirror** cuts the cage at the **Plane** (Y = 0, X = 0 or Z = 0, through the origin), keeps the half on the side you have picked (the + side when nothing is picked) and turns the mirror on, so you shape one half and the other follows. If the cage has no points on the plane yet, an edge loop is added there first, which makes the surface a little fuller. The cage must cross the plane; the card says why when it cannot cut. Switching the mirror off afterwards leaves just the half.
- **Edge loops.** In Edges mode, a double-click on an edge picks its whole loop: the run of edges that carries on straight through every point where four edges meet, stopping at a corner or an open edge. Shift and double-click adds the loop to what is picked. It is the quick way to pick a line round a body to crease.
- **Crease.** In Edges mode, **Crease the edges** keeps the picked edges sharp and **Clear the crease** makes them smooth again. A crease is where a SubD solid gets a hard edge. **Weight** sets how sharp the picked edges are: 1 is a full crease, 0 is smooth, and in between the edge stays sharp for a few smoothing steps and then rounds over a short distance, like a soft character line on a car panel. The slider shows the weight the picked edges share (a dash when they differ); each release is one undo step.
- **Shrinkwrap to mesh.** With a reference mesh shown, pulls every point of this cage onto the nearest place on the mesh, then relaxes it so the quads stay even (one undo step). **Offset** keeps the cage that far outside (or, negative, inside) the mesh.
- **Smoothing.** How many times the cage is subdivided in the solid, from 1 to 4. Higher is smoother and slower.
- **Done** (or the close button) leaves Edit SubD.

### Dragging the cage

You can also move the cage with the mouse. Press on a point, an edge or a face of the cage and drag: the selected points move in the plane of the view, and the smooth solid is redrawn while you drag (a quick preview of the surface, not the finished solid). Drag from something that is already selected and the whole selection moves. Hold **X**, **Y** or **Z** while dragging to keep the move to that axis (press the key again to let go). **Escape** cancels the drag and changes nothing. When you let go, the solid is rebuilt once, as one edit.

Each change, by drag or by button, is one edit of the SubD feature: one undo step, and the solid and the tree note update at once. If the cage ends up in a state that does not close into a solid (for example an edge that no longer has two faces), the card says why and suggests undoing the last edit or moving the points back.

## Shrinkwrap a mesh

A reference mesh (an STL, a scan) can be wrapped with a clean SubD cage instead of modelling one from a box. Open the mesh's panel (click its row in the tree) and press **Shrinkwrap to SubD**:

- **Shell mode.** **Closed solid** wraps a box cage all round the mesh. **Open half-shell (mirrored)** wraps one half, open underneath, and mirrors it on the **Mirror plane** (XZ, YZ or XY through the origin): the usual start for a car body or a shell. A half-shell can have a **Thickness**, grown **Inward** or **Outward**; 0 keeps the open sheet.
- **Density.** **Coarse**, **Medium** or **Fine**: about 6, 10 or 16 cage faces along the longest side. More faces follow the mesh more closely and are more work to edit.
- **Clip below.** Ignores the mesh below that height (a stand, wheels, a base plate); empty uses the whole mesh.
- **Offset.** Keeps the cage that far off the mesh surface.

**Create SubD** adds a SubD feature with the cage wrapped onto the mesh and opens Edit SubD on it. The wrap is a closest-point fit, so check it: hide the mesh, or turn on **Mesh deviation** in [Surface analysis](surfaces.md#surface-analysis) to see how far the body is from the mesh.

## Body panels from sections

A SubD **panel** is a smooth sheet through a few section curves, the way a car bonnet or door skin is drawn: one sketch per section across the panel, each holding one open chain of lines, arcs or splines. It needs a build of the kernel that has open SubD sheets.

1. Draw two or more section sketches, each with a single open chain.
2. Select them in the feature tree, in the order they run across the panel (the order you pick is the order used).
3. Open the **SubD** drop-down in the Create group and choose **SubD panel**. The command is available only when two or more of the picked sketches each hold one open chain and have a plane in the view.

**3D sketches work as sections too.** A section can be a 3D sketch (the 3D Sketch tool) whose curves are joined end to end at shared points into one open line; it does not have to lie in a plane, so a section can twist or bend through space. Planar and 3D sketches can be mixed in one panel, in the order you pick them. A 3D sketch is used the same way as a planar one: it must hold one open chain, with no branch and no loop. Curves are joined only where they share the same point; two points that merely lie on top of each other are not joined. Point entities and construction curves are ignored. Rebuild from sections works for 3D sketches too.

The panel does not leave anything out quietly. A picked sketch that is not used (it holds no open curve, two separate curves, a branch, or it has no plane in the view) is named in a message with the reason, and the panel is made from the others. If fewer than two sketches can be used, the command says why and which sketches are the problem.

**Section ends must line up.** Neighbouring sections must run the same way (their end-to-end directions less than 60 degrees apart; a section drawn backwards is turned round for you) and must start and end at about the same place along the section. If the start or end of a section is more than 30 % of the shorter section away from the one before it, the panel is made and a message tells you which end leans and to extend or trim it. Beyond 70 % the panel is refused, because the sheet would be sheared: the message names the section and says what to change. Planes that are tipped or fanned against each other work; planes fanned 10 degrees apart and 30 mm apart give about 20 %.

The result is a SubD feature that is an **open sheet**. The cage has the same number of points on every section (seven by default), joined as a grid; the points are then moved so that the smooth surface passes through the points taken along each section. Between those points the surface can depart from your section curves: it is matched at the points, not along the curves. The feature remembers the section sketches.

In Edit SubD a panel has an extra **Panel** section:

- **Mirror.** Turn it on when the cage holds one half of a symmetric panel. The mirror plane is Y = 0 by default (the centre line of a car) and can be X = 0 or Z = 0. The half must lie on one side of the plane and its centre edge must lie on the plane; if not, the card says why and does not turn the mirror on. Points on the plane only slide along it when you move them. If the half does not reach the plane, the mirror image stands apart as a second panel, and the card says so; draw the sections up to the plane to join them.
- **Thickness.** A thickness of 0 keeps the open sheet. A thickness (mm) makes a solid skin as a new body, grown on the **back** or the **front** of the faces. The card shows the thickness the kernel measured, as a range, next to the one you set. With a thickness set, **Soften tight bends & thicken** clears the creases and relaxes tight bends inside the sheet a little, so it can take the thickness cleanly; points on the edge of the sheet stay put, and points on the mirror line stay on it. It changes the cage, as one undo step.
- **The report.** The card shows how many faces there are and how many are exact, the shape error measured along the surface normal, and the measured thickness range.
- **How well the surface meets the section points.** For a cage that is still as the sections give it, the card shows the largest distance of a section point from the smooth surface, as built from the sections. If it is more than 0.1 % of the size of the sections, a message says so and suggests adding a section where the curves bend sharply. Once you have edited the cage by hand the line is not shown, because it would describe a cage you no longer have. The same messages about the section ends are shown on the card.
- **Rebuild from sections.** Makes the cage again from the section sketches, for example after you changed a sketch. **This replaces every edit you made to the cage by hand.** When the cage has been edited, the card says so and the button asks once more ("Replace my edits and rebuild"). One undo brings the edits back.

### What to expect

- **The numbers are measured, not guaranteed.** A face is exact where the surface can be written exactly; the others are fitted, and the report says how far the fitted surface is from the true one.
- **The skin can be thinner than set.** Next to a point of the cage where three faces meet (such as the corner of a box-like panel) the skin can be up to about 8 % thinner than the thickness you set, whatever the cage density. The measured range shows it.
- **Two parts of a sheet closer together than the thickness are not detected.** The skins overlap there.
- **It is not an offset surface.** The thickness is built into the cage and measured, not computed as an exact offset.
- **Faces of a mirrored panel are numbered after the faces of the half you edit,** so a later feature that points at a face of the mirrored side can lose it when the cage changes.

## Good to know

- A SubD solid is made for organic and free shapes. For a part made of planes and cylinders, ordinary features give exact faces and are easier to dimension.
- The cage is plain data in the part file: points, faces, creases and the smoothing level. A script or another tool can write one.
- The solid's faces are named after the feature and the cage's face order. An edit that changes the cage's face layout, such as an extrude or an edge loop, renumbers them, so a later feature that points at one of those faces may need to be picked again. Shape the cage first, then fillet or cut.
