# Extrude, revolve, sweep and loft

These four features turn sketches into solids: Extrude pushes a profile in a straight line, Revolve turns it about an axis, Sweep drags it along a path, and Loft blends between several profiles. You can use each one to add material, cut material, or start a separate body.

## How every solid feature works

1. Draw the sketch (or sketches) first. See [Starting a sketch](../sketching/start.md).
2. Run the command. The feature is added to the feature tree straight away with sensible defaults, the Editor opens on it, and the model shows a live preview.
3. Change the options. The preview follows every change.
4. Click the tick at the top of the Editor (or press Enter) to confirm, or the cross (or Esc) to cancel. Confirming is one undo step.

If the kernel cannot build the first attempt (for example Loft with profiles it cannot join), the feature still opens in the Editor as a draft with the reason shown, so you can fix the values. Cancel removes the draft.

**Which sketch is used.** The command uses the sketch you selected in the feature tree. With nothing selected it uses the newest sketch that still has shapes no feature has used. If every sketch is already used, the app says "Every sketch is already used by a feature. Select a sketch in the tree to use it again, or draw a new one (S)." With no sketch at all it says "Draw a sketch first".

While you are inside a sketch, the **Make** group of the Sketch tab has Extrude and Revolve buttons. They finish the sketch and start the feature in one step.

**Ribbon buttons with several tools.** Some buttons hold a family of tools, for example Loft and Sweep. The button shows the tool you used last. Click the small triangle on it, right-click it, or press and hold to open the list. The Extrude button is the exception: it always runs Extrude, and Extruded cut is chosen from its list.

## Extrude

Extrude pushes the closed shapes of a sketch along the sketch normal.

Start it from **Home > Create > Extrude** (Shift+E). **Extruded cut** (Shift+C) is in the same button's list and starts with the operation set to Cut. Right-clicking empty canvas also lists both.

![A block with a circle sketch on its top face and the Extrude editor open in the left panel, with End condition, Operation and Options sections and the preview in the view.](../img/extrude-editor.png)

The Editor has these parts. Defaults are what a new feature starts with.

| Option | What it does | Default |
|---|---|---|
| Profile sketch | The sketch to extrude. Pick changes it. | The sketch chosen as above |
| End condition | How far the extrusion goes (see below). | Blind |
| Depth | Length in mm. Shown for Blind and Mid plane. For Mid plane it is labelled Total depth. | 10 mm |
| Operation | New body, Add or Cut (see below). | Chosen from the situation |
| Body name | Name of the new body. Shown for New body. | Body 1, Body 2, ... |
| Flip direction | Extrude the other way. Not shown for Mid plane or Through all, both ways. | Off |
| Draft angle | Tapers the walls, in degrees. 0 means straight. Not available for Mid plane or Through all, both ways. | 0 |
| Draft outward | Tapers the walls outward instead of inward. Shown when the draft angle is above 0. | Off |
| End scale | Scales the whole outline, holes included, in a straight line to this factor at the far end: 1 means none, 0.5 ends at half size, 1.2 grows. Works with Blind, Mid plane and Flip; hidden with Draft angle or Twist, Through all and Up to next, and not available for a surface extrude. | 1 |
| Thin wall | Builds a wall around the curve instead of filling it (see [Thin walls](#thin-walls)). | Off |
| Shapes | One checkbox per closed shape in the sketch. Shown when the sketch has two or more shapes. | All checked |

Number fields accept expressions and variables. The draft angle is the exception: it takes a plain number. See [Equations and variables](equations.md).

### End conditions

| End condition | The extrusion goes |
|---|---|
| Blind | The Depth you type, from the sketch plane. |
| Mid plane | Half the Total depth each side of the sketch plane. |
| Through all | From the sketch plane through the whole body. |
| Through all, both ways | Through the whole body on both sides of the sketch plane. |
| Up to next | To the next face of the body in the extrusion direction. |
| To object | To a face, a plane, a corner or point, or a named body that you pick in the **Up to** field. The reference is read again on every rebuild, so the end follows it. **Offset along the extrusion** moves the end past (positive) or short of (negative) the object. |

With no body yet, Through all uses a length of 1000 mm. Up to next with no body, or with no face ahead of the sketch, fails with a message in the Editor.

To end a boss at a face, choose **To object** and pick the face (a corner or a plane works the same way); a number in **Offset along the extrusion** stops it that far before or beyond the face. The older end conditions Up to face, Offset from face and Up to point are no longer offered, because To object covers them; a feature saved with one still shows it.

#### Start from an object

With a Blind or To object end, the **Start** field can be changed from **Sketch plane** to **From object**. Pick a face or a corner in **Start at**, and the extrusion starts there instead of on the sketch plane; **Start offset** moves the start along the extrusion. This is how a pocket starts a set distance below the sketch plane. Revolve has no start offset. If the picked start or end is lost after an edit (the face no longer exists), the kernel refuses the feature with a hint; it never guesses another face.

### Add, cut or new body

The **Operation** control decides how the solid meets the body you already have.

- **Add** joins the new solid to the body.
- **Cut** removes the new solid from the body.
- **Intersect** keeps only the volume the new solid and the body share, and removes everything else of the body (the common of the two). It goes into the material like a cut, against the sketch normal, and **Flip** reverses it. **Intersect with** lists the bodies it acts on (every body the shape reaches when none is ticked). If the new solid shares no volume with the body, the feature is refused ("The intersect leaves nothing") and the Editor offers Flip; the body is left as it was. A feature that Intersect has already made cannot be patterned or mirrored: pattern the bodies instead. Extrude, Revolve, Loft, Sweep and Sphere offer it.
- **New body** keeps the new solid as a separate body, even where it overlaps or touches another body. It gets a name (Body 1, Body 2, ...) that you can edit. To merge bodies later, use Join in the Bodies panel. See [Bodies and combining](bodies.md).

A new Extrude starts as:

- **Cut** when you used Extruded cut.
- **Add** when it is the first solid of the part, or when the sketch plane reaches the existing body.
- **New body** when the part already has a solid and the sketch plane does not reach it.

You can always change it in the Editor.

Only Extrude chooses its operation this way. Revolve, Thin revolve, Sweep and Loft always start as **Add**; switch to Cut or New body in the Editor if you need it.

The direction is chosen for you. A boss grows away from the face its sketch sits on. A cut tries both sides and keeps the one that actually touches the body. Tick Flip direction to reverse either.

If a cut removes nothing, the Editor says "Nothing to cut: no body under this sketch." or "Nothing to cut: this cut does not reach any body." The second message comes with a one-click **Add instead** button, and a **Flip direction** fix is offered when the cut misses in this direction.

### Draft and tips

A draft angle tapers the extrusion toward its end. A drafted extrusion of a circle comes to a point at some height. If you type a taller depth, the app lowers it to that height and says "Limited to the tip (N mm)". Lower the angle or the depth to avoid it.

### Shapes (regions)

A sketch can hold several closed shapes, and shapes inside shapes (a circle in a rectangle). By default all are extruded and inner shapes become holes. In the Shapes list, untick a shape to leave it out, or untick the outer one to extrude only the inner disc. One shape must stay ticked. Hovering a row lights the shape in the view. This also lets one sketch feed several features: a new Extrude picks up the shapes nothing has used yet.

### The depth arrow

While the Extrude editor is open, an arrow on the preview sets the depth. Drag it, hold Ctrl to snap to whole millimetres, or type the number in the Editor to be exact. It is shown for Blind and Mid plane only, and not when Depth holds an expression.

### Thin walls

![A C-shaped open spline extruded as a thin wall, with the Thin wall section of the Extrude editor open showing Wall thickness, Side and End caps.](../img/thin-wall.png)

Thin wall builds a wall of a given thickness around the curves instead of filling them. It works on open curves (a C-shape, a polyline), where it gives a wall in one step, and on closed curves, where it gives a hollow wall. It is available in Extrude, Extruded cut and Revolve. The **Thin extrude**, **Thin cut** and **Thin revolve** commands (Home > Create, the button after Extrude) start with it on.

| Option | What it does | Default |
|---|---|---|
| Thin wall | Switches the wall on. | Off |
| Wall thickness | Thickness in mm. | About 10% of the profile size, at least 1 mm |
| Side | Inside, Outside, Both or Mid. Inside is the inner side of a bend, or the interior of a closed loop. Mid centres the wall on the curve. | Inside |
| Other side thickness | Thickness of the second side. Shown for Both. | Same as Wall thickness |
| End caps | Flat or Round. Shown when the sketch has an open chain. | Flat |
| Corners | Mitre or Round. | Mitre |

A thickness the curve cannot take (thicker than a bend radius, or eating a short segment) shows a hint with the largest thickness that works.

If you extrude an open sketch without Thin wall, the Editor shows a card "This profile is open" with three buttons:

- **Make thin wall** turns the option on.
- **Close with a line** adds the missing segment to the sketch, and shows the gap in the view. It is disabled when the sketch has no single chain with two loose ends.
- **Extrude as surface** turns the feature into an extruded surface (Extrude only). See [Surfaces](surfaces.md).

For the exact definition of Extrude and its thin walls, see the kernel book: [extrude](/docs/cad/kernel/format/features-solids.html#extrude), [thin walls](/docs/cad/kernel/format/features-solids.html#thin-walls).

## Revolve

Revolve turns a closed profile about a line of the same sketch.

1. In the sketch, draw the closed profile on one side of a **construction line**. The construction line is the axis. See [Sketch tools](../sketching/tools.md) for how to make a line a construction line.
2. Choose **Home > Create > Revolve** (Shift+R), or the Revolve button in the Sketch tab.

The axis is the first construction line of the sketch. With none, the app says "Draw a construction line for the axis" and creates nothing. The Axis field in the Editor shows the line in use, and lists every line that can be the axis: construction lines first ("Construction line, vertical at x = 127.5"), then the sketch's horizontal and vertical axes, then the edges of the profile ("Profile edge, horizontal at y = -310"). When no line lies on a sketch axis, choosing "Sketch horizontal axis (adds a construction line)" or the vertical one draws that construction line in the sketch and uses it.

The axis lies in the sketch plane. For a ring such as a tyre, sketch the cross-section away from the centre and use the line through the centre that lies in the sketch plane (often the sketch horizontal or vertical axis), not a line from the centre to the section.

| Option | What it does | Default |
|---|---|---|
| Profile sketch, Axis | The sketch and its axis line. | First construction line |
| End condition | Blind turns from the sketch plane by the Angle. Mid plane centres the turn on the sketch plane. | Blind |
| Angle | Degrees of turn. For Mid plane it is labelled Total angle. | 360 |
| Operation, Body name | Same controls as Extrude. A new Revolve always starts as Add | Add |
| Flip direction | Turn the other way. Not shown for Mid plane. | Off |
| Thin wall, Shapes | As for Extrude. | Off, all |

A full 360 degree turn has no end caps. A profile that crosses the axis fails with "the profile crosses the axis": move it to one side. A sketch may hold regions on both sides of the axis; they are revolved together, and refused with "The shapes on the two sides of the axis turn through the same space" only when their (radius, height) shapes really overlap. An L-shaped region with the other region in its notch does not overlap. Revolve has no draft and no other end conditions. See [revolve](/docs/cad/kernel/format/features-solids.html#revolve) in the kernel book.

## Sweep

Sweep moves a closed profile along an open path.

1. Draw the **path** as an open chain of lines and arcs in one sketch, or, for a path that bends in all three directions, as one spline in a [3D sketch](../sketching/sketch-3d.md). A curve feature can be the path too: a helix, or an Edit, Project, Offset or Composite curve (see [Curves](curves.md)).
2. Draw the **profile** as a closed shape in a second sketch on a plane that is perpendicular to the path at its start.
3. Choose **Home > Create > Sweep** (Shift+W), or pick it from the Loft button's list.

With nothing selected, Sweep takes the newest unused closed sketch as the profile and the newest unused open sketch as the path (with no open sketch left, the newest curve feature no sweep uses). A curve feature selected in the tree is the path. The Editor lets you change both.

| Option | What it does | Default |
|---|---|---|
| Profile (closed) | The profile sketch. | Newest unused closed sketch |
| Path (open) | The path: an open sketch, or a curve feature made before the sweep (listed by type and name). An Offset or Composite curve of lines and arcs is followed exactly; other curves along a smooth spline through their points. | Newest unused open sketch |
| Guide curves | Open sketches the profile scales to follow. Add guide adds one; the guide must be as long as the path. | None |
| Twist over the path | Degrees of turn along the path. Hidden when there are guide curves. | 0 |
| Operation, Body name | As for Extrude. | Add |

Common failures: the profile is not perpendicular to the path start, the path has a sharp kink, or a corner between a line and an arc is not tangent (make the arc tangent). Sweeping into a sheet is the separate [Sweep surface](surfaces.md) tool. See [sweep](/docs/cad/kernel/format/features-solids.html#sweep) in the kernel book.

## Loft

Loft joins two or more profiles in order, like a skin stretched between them.

1. Draw one sketch per profile, each closed, on its own plane (for example offset planes).
2. Select the profile sketches in the tree in the order you want, using Ctrl-click, or leave nothing selected.
3. Choose **Home > Create > Loft** (Shift+O).

With no selection, Loft takes the unused closed sketches drawn since the last solid feature, in tree order, or else the two newest unused ones.

![Three square sketches on offset planes lofted into a tapered solid, with the Profiles list showing three rows and the Guide curves section below.](../img/loft-editor.png)

| Option | What it does | Default |
|---|---|---|
| Profiles | The ordered list of sketches. Each row has a drop-down and up, down and remove buttons. Add profile adds a row. At least two. | The sketches chosen as above |
| Auto-order | Appears when the profiles do not follow each other along the loft. One click sorts them. | |
| Guide curves | Open sketches the loft follows along its length. Add guide adds one. | None |
| Make a surface (not a solid) | Builds a sheet instead of a solid. Profiles may then be open curves, all of one kind. | Off |
| Rail smoothing | Shown with three or more profiles (labelled **Between sections**). **Natural** runs one smooth curve through all the profiles and can swell past the widest one. **Local** keeps each section between its two profiles and never swells, but works only on a plain loft (no guide curves, centre line or point end). **Automatic** uses Natural unless it swells, then Local. | Natural |
| Operation, Body name | As for Extrude. Hidden for a surface. | Add |
| End conditions | One drop-down for the first profile and one for the last. **Free** lets the loft settle by itself. **Directional** steers it: the **Angle** is measured from the profile plane (90° leaves straight out along the profile's normal) and the **Weight** says how far it holds that direction before it turns (1 is neutral, more holds it longer). Tangent to a face and Curvature are listed but not available yet. Only for a plain loft: not with guide curves, a centre line or a point end. A file made with the old Start and End tension opens as Directional at 90° with that weight. | Free |

**Points.** The first or the last profile may be a sketch holding a single point. The loft then comes to a tip there. Only one end can be a point; a point cannot be in the middle, and it cannot be combined with guide curves or with a surface loft. The Editor explains whichever rule you break.

**Order.** If the profiles do not run in order along the loft it would fold back on itself. Use **Auto-order**. A loft can only use sketches that come before it in the tree. If you pick a later sketch, the loft moves to just after it and the app says "Loft moved after ...".

**Loft between two faces.** You can also loft between two faces of a body without drawing sketches. In the Loft editor choose **Loft between two faces**, then click the two flat faces to join in the view. The faces must be parallel and face each other. They are used as they are (the editor says "2 sections, picked as body faces").

**Twist.** The **Twist** option turns the far section relative to the near one as the loft runs between them: **None** (the default) joins corner to matching corner, **Degrees** turns the far section by the **Total turn** you type, and **Auto (smallest turn)** picks the smallest turn that lines the corners up. Use it for twisted towers, drill-like fins and decorative columns.

Each profile must be one closed region. Profiles with holes make a hollow loft; they need the same number of holes. See [loft](/docs/cad/kernel/format/features-solids.html#loft) in the kernel book.

## Primitives menu

On the **Home** tab, the **Create** group's **Primitives** button lists **Box**, **Cylinder**, **Sphere**, **Cone**, **Torus**, **Boss** and **Slot**. Choose one, then click a face or plane to place it; its sizes are picked for you and edited in the Editor. **Press Pull** and **Combine** are in **Features > Modify** and act on faces you pick: Combine joins the bodies under the picked faces.

## Box

A box needs no sketch. Choose **Home > Create > Primitives > Box**, or drop **Box** from the **Catalog**. Double-click a Box feature in the tree to edit its size (width, depth, height), its centre and whether it adds material, cuts, makes a new body or keeps only the overlap.

## Sphere

A sphere needs no sketch. Choose **Home > Create > Primitives > Sphere** and click a face or plane, or open the **Catalog** (Shift+K), go to Primitives, and drop **Sphere** (adds material) or **Dimple** (removes material, a spherical pit). A solid ball is a Sphere feature centred where you drop it. A hollow ball (set **Sphere wall (mm)** above 0 and below half the size) is built from a revolved profile instead, and has the Revolve options. See [Catalog parts](../library/catalog.md).

Double-click a Sphere feature in the tree to edit it:

| Option | What it does | Default |
|---|---|---|
| Radius | Ball radius in mm. | Half the size set when it was dropped |
| Centre X, Centre Y, Centre Z | Position of the centre in mm. | Where it was dropped |
| Operation | New body, Add or Cut. | As dropped (Add or Cut) |
| Body name | Name of the new body. Shown for New body. | Body 1, Body 2, ... |

A ball dropped on a face is centred on the spot, so it is half in and half out of the face: it adds a dome or cuts a pit.

## Common mistakes

| Symptom | Cause and fix |
|---|---|
| "Draw a sketch first" | No sketch exists. Draw one, then run the command. |
| "This profile is open" | The sketch is not a closed loop. Close it, use Thin wall, or make a surface. See [When a sketch will not solve](../sketching/troubleshooting.md). |
| An extruded cut changes nothing | The sketch plane does not reach the body, or the cut goes the wrong way. Use Flip direction, or Add instead. |
| A new body appears when you wanted to add | The sketch plane did not touch the existing body. Switch Operation to Add. |
| Extrude with a draft is shorter than Depth | The taper closes to a tip. Lower the angle or the depth. |
| Revolve fails | No construction line, or the profile crosses it. |
| Loft twists or folds | Profiles are out of order, or start points differ. Use Auto-order. |

## Next

- [Fillets, chamfers, shells and drafts](edges.md)
- [Bodies and combining](bodies.md)
- [Surfaces](surfaces.md)
- [The feature tree and history](history.md)

## Torus

A torus is a ring made from numbers, with no sketch. Choose **Home > Create > Primitives > Torus**. It appears at the origin about the Z axis. In the Editor set the centre, the axis (`x`, `y`, `z` or a vector), the **Ring radius** (from the axis to the middle of the tube) and the **Tube radius** (smaller than the ring radius), and whether it adds, cuts or is a new body.

## Pipe

A pipe is a round tube along an open sketch. Draw an open chain of lines and arcs, then choose **Home > Create > Pipe** (the picked sketch, else the last open one). Set the outer **Radius**; give it a **Wall** (thinner than the radius) to make the tube hollow. It is built like a sweep, with the round section at the start of the path.

## Coil

A coil is a spring: a round wire wound round an axis, with no sketch. Choose **Home > Create > Pipe > Coil**. Set the **Radius** (axis to the middle of the wire), the **Wire radius**, the **Pitch** and the **Revolutions** (or a **Height**, which gives the turns), and **Left hand**. The pitch must be larger than the wire is thick, and the radius larger than the wire radius.

## Bounding solid

A bounding solid is the box that just holds the bodies you pick. Pick a face on each body (or nothing, for every solid body) and choose **Home > Create > Pipe > Bounding solid**. It is always a new body; **Padding** grows it on every side, and a flat body needs some padding to have any thickness.

## Dome

A dome raises a rounded cap on a flat face. Pick the face and choose **Dome** (**Features > Modify**). Set the **Height**; a negative height cuts a dish into the body.

| Setting | What it does |
|---|---|
| Shape | On a round face: **Spherical cap** or **Elliptical**. On any other face: **Automatic** (elliptical where the walls are steep, otherwise smooth), **Elliptical** or **Smooth**. |
| Tangent to neighbours (G1) | Smooth and Automatic only, on a face that is not round: the dome leaves the face's edges without a crease where it can. |
| Reverse (concave dish) | The same faces: cuts a dish instead of raising a dome. |

An elliptical dome only rises: a negative height with **Elliptical** is refused. A face the chosen shape cannot be built on is reported on the feature.

## Wrap

Wrap lays lettering or closed shapes from a flat sketch onto a cylinder and cuts or raises them there, so a name on a mug follows the curve. Draw the sketch (or the text) on a plane beside the cylinder, pick the round face, and choose **Wrap** (**Home > Create > Pipe > Wrap**: the **Pipe** button's list holds Pipe, Coil, Bounding solid and Wrap). Wrap is greyed out until a round face is selected. With only the face selected, the editor picks the last sketch itself and shows it in **Profile sketch** (change it with **Pick**). The editor has the sections Profile, Faces, Operation and Other.

- **Operation:** **Cut material** engraves, **Add material** raises. It starts on Cut material. **Depth** is how far (about 0.6 mm for 5 mm text).
- **Method:** **Automatic** chooses for you; **Wrap (keep lengths)** keeps the lengths of the sketch along the surface. There is no separate Project entry in this list.
- **Along the axis (mm), Around (degrees), Rotation (degrees):** slide the shape along the cylinder, turn it round the cylinder, and spin it on the surface. All start at 0. Each takes a number or an expression.
- **Taper** (degrees) slopes the walls. **Flip direction** mirrors the shape round the cylinder. **tolerance** (0.001 by default) is under Other.

A shape wider than one turn of the cylinder is refused, as is one that runs off the face; the message says which shape and by how much. Wrap works on cylinder faces for now; cone and free-form faces come later.

## Cell grid

A cell grid (the command is called **Perforate**) cuts a grid of vents or perforations (honeycomb, round, square or slotted holes) into a flat face, or round the wall of a cylinder, as ONE feature, so a speaker cover or a pen holder takes one edit instead of dozens of copies. Pick the face and choose **Cell grid** (**Home > Pattern**: the **Linear** button's list holds Linear, Circular, Path and Cell grid; also under **Features > Modify**). It starts as a honeycomb of 6 columns by 4 rows going through the part. In the editor a line shows the live cell count.

- **Cell shape** and **Cell size** (rectangles and slots also have a height). **Spacing by** chooses between the **Wall width** left between cells and the centre-to-centre pitch; **Staggered pattern** gives the honeycomb look.
- **How many:** **Rows and columns**, **Fill an area** (width, height and a shift), or **Fit to the area** (honeycomb on a flat face; see below). On a cylinder, leave the area width empty to go all the way round: the column count becomes a whole number and the spacing widens a little to close the ring.
- **Border clearance**, **Turn grid** and **Hole depth** (through the wall, or blind to a depth).

**How long it takes.** Every cell is cut one at a time for now, so the build time grows with the number of cells: on a flat 2 mm plate with round cells, 100 cells take about 2 s, 400 cells about 9 s and 1000 cells (the most one feature can cut) about 33 s, on every change of a field too. The editor shows the estimate from 100 cells up. A faster way to cut flat grids is planned; until then use fewer or larger cells while you are still trying sizes, and raise the count last.

Whole cells are cut by default: if a cell would cross the edge of the face the grid does not build, and the note says to make the area smaller or the margin larger. On a flat face, tick **Allow partial holes** to trim those cells to the face instead; a cell too small to cut is left out and counted in the note (this needs a kernel that supports it; an older one refuses the option). On a cylinder, hexagon, circle and slot cells are fitted curves, so the removed volume can differ from an ideal cell by about 2%; rectangles are exact. A feature holds at most 1000 cells, and a part that is solid under the face needs a blind depth. A sketch region cannot be filled with cells here; use rows and columns or an area. A ring of vents on a tube took about 4 seconds to rebuild in our test, and larger grids take longer; the editor shows "Building..." while it works. A cell that would cross the seam of a cylinder wall that is only part of a turn has not been tried; a full ring is fine.

**Fit to the area** is for a grille that fills a plate evenly with a solid border round it and no cell cut at the edge. Choose it in **How many**, enter the area (the plate's width and height), the **Border clearance**, and the number of **Columns** and **Rows**. The editor works out the hexagon size and the wall between cells so that regular hexagons fill the area minus the border, and shows them with the border it left: for example 10 columns by 5 rows on an 80 x 50 mm plate with a 2 mm border gives cells of about 6.35 mm and walls of about 2.45 mm. Because both sizes must come out right, the wall is a result here, not something you type; the editor lists a few counts that give a sensible wall (not thin, not wider than the cell) for the cell size you have now, and a click on one sets it. Refusals are plain: the border leaves no room, the cells would be under 1 mm, the walls under 0.2 mm, or no hexagon size fits those counts. The numbers are stored in the feature as plain values, so a later change of the plate does not move them: open the grid again to refit it. Fit works for hexagons on a flat face; it replaces **Allow partial holes**, which is the opposite choice (cells cut by the edge).

On a cylinder the fitted curves can add a note to the feature, "the wrap was fitted with curves on part of the face". It is information, not a fault: the shape is within 0.001 mm of the ideal.

When a grid cannot be cut, the message says why and what to change:

| The message says | Do this |
|---|---|
| the cells are larger than the spacing between them, so they overlap | Increase the wall width, or make the cells smaller. |
| the wall between neighbouring cells is thinner than 0.02 mm | Increase the wall width, or make the cells smaller. |
| not even one whole cell fits in the area | Make the cells or the border smaller, or the area larger. |
| some cells would fall outside the face | Use fewer rows and columns, a smaller area or a smaller border. |
| the grid has more cells than one feature can cut (1000) | Use larger cells, or fewer of them. |
| a cell grid can only be cut into a flat face or the wall of a cylinder | Pick a flat face, or the outside or inside of a cylinder. |
| the part is solid under this face, so there is no wall to cut through | Give a blind depth, or pick the wall of a hollow part. |
| the cells can't be cut here | Use fewer or smaller cells, or a larger border. |

## Split face

Split face cuts flat faces in two without cutting the body: the solid and its volume stay, and each cut adds a face. Pick the faces and choose **Features > Modify > Split face**. It starts with the plane across the middle of the longest side; in the Editor change the plane and **Offset**, or cut by the lines of a sketch instead. To make a step, select one of the two halves in face mode and use **Move face** or Press Pull: that half rises or sinks with a wall built along the split line. Round faces are not supported, and a plane that misses every picked face is refused.
