# Holes and threads

The Hole feature drills plain, counterbored and countersunk holes at points you place on a face, using standard metric sizes. The Thread feature then marks a hole wall or a shaft as threaded, either as a drawing-style marker or as a real helical groove.

## Make a hole

A hole is drilled at the points of a sketch. There are two ways to start.

**From a face.**

1. Select one flat face of the body. Face mode (Q) makes this easy.
2. Choose **Home > Create > Hole** (Shift+H).
3. A new sketch opens on that face with the Point tool active and the hint "Click the hole centres (they snap to circle centres and edge midpoints), or press Tab to type X and Y; or use Corner holes. Then confirm the sketch". Click to place one point per hole.
4. Confirm the sketch with the tick. The hole is added and the Hole editor opens on it.

If you confirm a sketch with no point, the hint appears again and no hole is made. Cancelling the sketch adds nothing.

**From a sketch of points.** If the part already has a sketch that contains point entities, Hole with no face selected uses it at once. It uses the sketch selected in the tree, else the last sketch that has points. Draw such a sketch with the Point tool on a face or plane. See [Sketch tools](../sketching/tools.md).

The direction is chosen so the hole goes into the body. If it points the wrong way, tick **Flip direction** in the Editor.

Hole is disabled until the part has a solid and you have either one face selected or a sketch of points. The right-click menu on a face also lists Hole.

### A hole on a curved face

A hole on the curved side of a cylinder needs no sketch.

1. Choose **Hole** with nothing selected, then click the curved face (for example the side of a cylinder).
2. The hole is placed where you clicked, not at the middle of the face, and the Hole editor opens on it. The Place section shows X, Y and Z.
3. With handles on, a red diamond handle sits on the surface at the hole. Drag it and the hole slides round and along the surface; the preview follows, and when you let go the X, Y and Z fields show the new place.
4. You can type X, Y and Z instead. The point is snapped to the face, so a number a little off the surface is fine.
5. Confirm with the tick. The hole is drilled straight into the surface at that spot, along the surface normal there.

If the click gave no point, a cylinder's hole starts with the Place fields **Around the axis** (degrees) and **Along the axis** (mm; empty means the middle of the face). Dragging the handle replaces these with X, Y and Z. The same applies to any other curved face, which takes X, Y and Z. A flat face still opens a sketch, as above. The diamond handle shows only while the Hole editor is open on a hole that sits on a face.

### Corner holes

![A rectangular plate seen face-on with the hole sketch open, the Corner holes card at the top right of the canvas, and four hole points placed in the corners.](../img/corner-holes.png)

When you start a hole from a face, a **Corner holes** card appears at the top right of the canvas. It places mounting holes on a rectangular plate in one click.

| Field | What it does | Default |
|---|---|---|
| Inset | Distance from both edges to each hole centre, in mm. | 10 |
| Match corner fillet (R x mm) | Shown when the face has equal rounded corners. The inset follows the corner radius, so each hole sits concentric with its corner. | On when shown |
| Holes along X, Holes along Y | Holes on each row and column, corners included. 2 and 2 is the four corners. 3 adds a hole in the middle of each side. | 2 and 2 |

Click **Place holes**, then confirm the sketch. Placing again replaces the earlier corner points, but keeps points you added by hand. When you reopen the hole later, the same card shows with **Update holes**, which re-places the points against the face as it is now (useful after the plate changes size) without touching the hole's size or type.

The card refuses an inset of 0 or less, or of half the plate or more, and counts below 2. It warns when less than 1 mm of material is left at the edge. If the face is not a rectangle with equal corners, the holes are placed against its bounding box and the card says so. Slanted edges, unequal corners and slots all fall into this case. The inset is a plain number. The card is not shown for a sketch on a standard plane (use the Point tool).

## The Hole editor

A counterbore or countersink wider than the face it sits on, or a cut that would remove the whole body, is refused with a plain sentence and advice, and the body is kept. Make the head smaller and the hole builds.

Double-click the hole in the feature tree to reopen it. The Editor has the sections Type, Size, End and Options (Counterbore and Countersink add their own fields to Type).

| Control | What it does | Default |
|---|---|---|
| Hole type | Simple, Counterbore or Countersink. | Simple |
| Counterbore diameter, Counterbore depth | Size of the step. Counterbore only. | Table values for the size |
| Countersink diameter, Countersink angle | Size and included angle of the cone. Countersink only. | Table diameter, 90 degrees |
| Size | M2 to M24, or Custom diameter. Custom is for Simple holes only. | M6 |
| Diameter | Hole diameter in mm. Custom only. | |
| Fit | Tap drill, Close, Normal or Loose. Tap drill is for Simple holes only. | Normal |
| Hole diameter | A read-out of the finished diameter from size and fit. | |
| End condition | Blind, Through or Up to next. | Through |
| Depth | Depth in mm. Blind only. | Twice the diameter, at least 10 mm |
| Drill point tip (118 degrees) | Ends a blind hole in a drill-point cone. Blind only. | Off |
| Flip direction | Drills the other way. | Off |
| Threaded | Adds a thread to the wall (see below). Simple holes only. | Off |

A new hole starts with the type, size and fit of the last hole you confirmed. A plain diameter you type is remembered for the next hole. With nothing selected, **Hole** shows the bar "Hole: pick the flat face (or a plane) the hole centres go on" with a **Cancel** button and the three origin planes in the view; click a face or a plane and opens the centre sketch there; type the centres, set the diameter, and choose **Blind** or **Through**. Number fields take expressions and variables. See [Equations and variables](equations.md).

### Sizes and fits

Choosing a size fills in everything that goes with it. The hole diameter depends on the fit: Tap drill suits a hole you will tap, Close and Normal are clearance for a bolt, and Loose is a generous clearance. All values are in mm.

| Size | Tap drill | Close | Normal | Loose | Counterbore diameter x depth | Countersink diameter |
|---|---|---|---|---|---|---|
| M2 | 1.6 | 2.2 | 2.4 | 2.6 | 4.3 x 2.3 | 4.4 |
| M2.5 | 2.05 | 2.7 | 2.9 | 3.1 | 5.0 x 2.8 | 5.5 |
| M3 | 2.5 | 3.2 | 3.4 | 3.6 | 6.5 x 3.4 | 6.5 |
| M4 | 3.3 | 4.3 | 4.5 | 4.8 | 8.0 x 4.4 | 8.6 |
| M5 | 4.2 | 5.3 | 5.5 | 5.8 | 10.0 x 5.4 | 10.4 |
| M6 | 5.0 | 6.4 | 6.6 | 7.0 | 11.0 x 6.4 | 12.4 |
| M8 | 6.8 | 8.4 | 9.0 | 10.0 | 15.0 x 8.6 | 16.4 |
| M10 | 8.5 | 10.5 | 11.0 | 12.0 | 18.0 x 10.6 | 20.4 |
| M12 | 10.2 | 13.0 | 13.5 | 14.5 | 20.0 x 12.6 | 24.4 |
| M16 | 14.0 | 17.0 | 17.5 | 18.5 | 26.0 x 16.6 | 32.4 |
| M20 | 17.5 | 21.0 | 22.0 | 24.0 | 33.0 x 20.6 | 40.4 |
| M24 | 21.0 | 25.0 | 26.0 | 28.0 | 40.0 x 24.8 | 48.4 |

The counterbore values follow ISO 4762 socket-head screws, and the countersink diameters follow ISO 10642. Counterbores and countersinks always use an ISO size, so they have no Custom diameter. For them, Tap drill counts as Normal. You can type your own counterbore or countersink dimensions; impossible values (a step wider than the body, a cone with no room) come back as an error with a hint.

For a size that is not in this table, choose Custom diameter on a Simple hole.

### Holes in a part with several bodies

A hole cuts every body it meets. A hole feature in a part file can carry a `target` that names the bodies it drills, as extrude and revolve do; the Hole editor does not have the field, so set it in the file or the script's raw `.feature({ type: 'hole', ... })`. See the kernel book, "hole".

### End conditions

- **Blind** drills to the Depth you type.
- **Through** drills through the whole body. There is no bottom face.
- **Up to next** is offered, but the kernel currently drills it the same as Through.

### Several positions

A hole with several points shares one set of settings: editing it edits all positions at once. Each position has its own wall, which matters for threads.

### The diameter handle

For a Simple hole, select the cylindrical wall of the hole in the view. A dot appears on the wall. Drag it to change the diameter, which then becomes a Custom diameter. Counterbore and countersink holes take their sizes from the table, so there is nothing to drag.

For the exact definition, see [hole](/docs/cad/kernel/format/features-edits.html#hole) in the kernel book.

## Teardrop holes for 3D printing

A hole printed on its side sags at the top, because the roof of a round hole has nothing under it. A **teardrop** adds a peak above the round hole, with sides no steeper than the printer's overhang limit, so every layer rests on the one below. **Teardrop hole** puts that peak on a hole you already have.

1. Select the wall of the round hole (face mode, **Q**) and choose **Teardrop hole** in the right-click menu (or the command search).
2. Choose which way the peak points. **Peak points toward** is the direction that is up when the part is printed; it starts at the model's up direction. The direction is projected onto the plane of the hole's mouth, so the hole must not run along it (the dialog says so). **Turn by** rotates the peak about the hole's axis, counter-clockwise seen from the mouth.
3. **Peak angle** is each side's angle from the peak's axis. 45 degrees makes a 90 degree peak, the usual limit for printing without support. It can be 20 to 60.
4. Tick **Flat top** to cut the tip off flat: a printed bridge across the top is easier than a sharp tip. **Flat at** is its distance from the hole's centre, between the tangent points and the tip.
5. When the hole is part of a pattern, **Pattern** adds the peak to all of its holes at once; untick it for the picked hole only. Press **Add teardrop**.

The round hole stays exactly as it is. The peak is cut along the same axis, as deep as the hole (through, or the blind hole's depth), as a **Teardrop** folder in the tree: a plane, a sketch and a cut for each hole. Switch the folder's eye off to see the plain hole again, or undo to remove it in one step. The peak is a cut, so it follows the hole only until you change the hole: if you move or resize the round hole later, delete the folder and add the teardrop again.

A 6.6 mm hole with the usual 45 degree peak reaches 4.67 mm from its centre (the radius times the square root of two), so leave that much wall above it. A peak that runs out through a thin wall is cut where the wall is; it does not fail.

## Heat-set seat on a hole

A heat-set insert is pressed into a hole with a soldering iron. **Heat-set seat** starts the Heat-set insert panel from a hole you already have.

1. Select the wall of the round hole (face mode, **Q**) and choose **Heat-set seat** in the right-click menu (or the command search).
2. The panel opens with the insert at the hole's mouth, going into the part along the hole's axis, and with the size whose insert hole is nearest to your hole. Change the size, the dimensions or the thread there as for any insert.
3. A hole narrower than the insert hole is opened up to it. A hole that is already as wide is left as it is. Press **Add insert**.

The hole must run along the X, Y or Z axis; for a slanted hole use **Add heat-set insert** and type its origin and axis. The insert table is from typical manufacturer data and has not been checked against a particular brand, so check the hole and insert sizes against the datasheet of the inserts you buy.

## Threads

A thread feature marks a cylindrical face as threaded: the wall of a hole, or a shaft. It records the standard, size, class, length and hand. By default it is **cosmetic**: the model does not change, the thread appears as a marker in the view, and it is available to drawings and checks. If you turn on **Model the thread**, the kernel cuts a real helical groove.

### Add a thread to a hole

The easy way is inside the Hole editor.

1. Open the hole in the Editor and tick **Threaded** at the top of the Size section. Only Simple holes can be threaded.
2. The hole is drilled to the tap drill of the thread. The size picker becomes a thread picker. A **Thread options** section appears with Length, Hand and Model the thread.
3. Confirm. The hole and the thread are one undo step, and editing the hole later updates the thread with it.

Clearing Threaded puts the hole's own size back and removes the thread. With several hole positions you get one thread per position, all with the same settings.

### Add a thread to any cylinder

Use this for shafts, or for holes made some other way.

1. In Face mode, select the cylindrical face. The command only enables for a cylinder, not for a flat face with a round hole in it.
2. Choose **Home > Create > Thread** (Shift+T). It is in the Hole button's list.
3. The Thread editor opens. The new thread uses the metric size nearest the face diameter, full length, right hand, cosmetic.

You can select several faces first (Ctrl-click or Shift-click) and get one thread per face, all editable together. **Select same size** (Select tab, Expand group) selects every cylinder in the body with the same diameter and kind, so all holes of one diameter are one click.

### The Thread editor

| Control | What it does | Default |
|---|---|---|
| Standard | ISO metric coarse, ISO metric fine, UNC, UNF, BSP parallel (G), NPT (tapered), Trapezoidal (Tr), Acme. Changing it picks the nearest size of the new standard. | ISO metric coarse |
| Common sizes | Chips for the usual sizes of the standard. | |
| Size | A search box. Type to filter (`m6`, `1/4`, `g1/2`), use Up and Down, and Enter to pick. The sizes nearest the face diameter come first. | Nearest to the face |
| Class | The tolerance class. It is recorded with the thread and does not change the geometry. | The standard's usual class |
| Length | Full (the whole face) or Custom (a number in mm, held between one pitch and the face length). | Full |
| Hand | Right or Left. | Right |
| Start | Open end, Top or Bottom. Shown only when it matters, that is when both or neither end of the face is open. | Open end |
| Model the thread | Cuts a real helical groove. Slower to rebuild. Remembered as the default for new threads. | Off |
| Print clearance | Shown with a modelled thread: **None**, **Wider** (a looser fit, for a thread that will be printed) or **Narrower**, with the amount in mm (up to 1 mm). A wider external thread cannot fit a shaft drawn at the nominal size, so it falls back to a cosmetic thread with a warning: draw the shaft near the loosened size. | None |

A read-out card shows the pitch and the diameters that matter: for a hole the tap drill and minor diameter, for a shaft the major diameter and root diameter.

**Fit check.** The thread editor compares the face with the thread. An internal thread wants a hole within 3 percent of the tap drill, and an external one wants a shaft within 3 percent of the major diameter. A green "Fits" line means it does. An amber line gives the kernel's advice and a one-click **Use M8** (or whatever is nearest) button. For example, a 6.5 mm hole with an M6 thread shows "hole is 6.5, M6 tap drill is 5". Drill the hole to the tap drill, or pick the size that fits.

**Length handle.** While the Thread editor is open, a dot sits on the axis at the end of the thread. Drag it to set the length; at the face length it becomes Full. Ctrl snaps to whole millimetres. The value goes into the Editor, and you confirm as usual.

When threads are made together, or sit next to each other with identical settings, the Editor edits them as a group, and the face chip says "4 holes, Ø 5 mm". To edit one alone, change its settings first, or give it its own Shift+T.

### Cosmetic or modelled?

| | Cosmetic (default) | Modelled |
|---|---|---|
| Body geometry | Unchanged | A helical groove is cut |
| In the view | A helix along the threaded length (one turn per pitch, turning the way the thread's hand says), dashed rings at both ends and the size as a label; hide them with **View > Appearance > Show > Threads**. A very long thread shows at most 60 turns, so the helix is a picture of a thread, not its exact pitch | The groove itself |
| Rebuild time | Fast | Slower, many more triangles |
| Good for | Normal modelling, drawings, hole callouts | Showing or printing a real thread |

Some threads cannot be modelled, and then the thread stays cosmetic and the Editor shows "Not built: ..." with the reason. This happens for tapered NPT threads, threads of more than 60 turns, lengths shorter than one turn, a bore or shaft that does not match the thread, and a failed cut.

### Patterns

A linear or circular pattern, or a mirror, copies the threads of the features it repeats. The copies are not separate tree rows. Edit the source thread and every copy follows. See [Patterns, mirror and scale](patterns.md).

For the exact definition, see [thread](/docs/cad/kernel/format/features-edits.html#thread) in the kernel book.

## Common problems

| Symptom | Fix |
|---|---|
| Hole is greyed out | Select exactly one flat face, or make a sketch of points first. |
| The hole goes the wrong way | Tick Flip direction. |
| Thread is greyed out | Select a cylindrical face in Face mode. A flat face with a round hole in it is not a cylinder; select the wall inside the hole. |
| Amber "does not fit" line | The hole or shaft diameter is not the thread's tap drill or major diameter. Use the suggested size, or edit the hole. |
| "The thread tables are not loaded yet" | Wait a moment and try again. |
| The Threaded box is disabled | Only Simple holes can be threaded. Counterbore and countersink walls are not a single cylinder. |

## Next

- [Patterns, mirror and scale](patterns.md)
- [Fillets, chamfers, shells and drafts](edges.md)
- [Equations and variables](equations.md)
- [The feature tree and history](history.md)
