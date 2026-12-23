# Surfaces

A surface is a sheet: it has faces and edges but encloses no volume. You build surfaces when a shape is easier to describe by its skin than by a solid, then trim, join and thicken them. This chapter covers the commands on the **Surfaces** tab, how sheets show in the view, and the tools that check a surface.

## Surface bodies

A feature that makes a sheet leaves a **surface body**. Surface features are Planar surface, Extruded surface, Revolved surface, Lofted surface, Trim surface, Fill surface, Extend surface, Pipe cut, a Knit that is not made into a solid, and Delete face on a solid. A surface body is named after the feature that made it.

How sheets look and behave:

- Sheets are drawn with a cool teal tint so you can tell them from solids. Both sides are lit.
- You can pick the faces and edges of a sheet exactly as for a solid, including the border edges (one face) that Fill and Extend use.
- **H** hides the body that holds the selection (a sheet or the solid), and **Alt+H** (Show all) brings everything back. Hiding is for the view only and is not saved.
- Mass properties and interference counts solids only. A part with no solid reports that sheets have no volume or mass. See [Measure and inspect](../analysis/measure.md).
- A section view clips sheets, but a sheet has no inside, so the cut is not capped.

![The Surfaces tab of the ribbon with a wavy extruded surface standing on a plate, tinted teal, and the Create and Edit groups visible.](../img/surfaces-tab.png)

## Where the commands are

| Group | Commands |
|---|---|
| Surfaces > Create | **Planar surface**, **Extruded surface**, **Revolved surface**, **Lofted surface**, **Sweep surface**, **Blend surface**, **Boundary surface** and **Fill surface** (Shift+I), each its own button |
| Surfaces > Edit | **Offset surface**, **Extend surface** (Shift+X), **Trim surface**, **Knit**, **Thicken** and **Freeform**, each its own button |
| Features > Modify | **Pipe cut** |
| Features > Bodies | **Delete body** and **Delete face** |

Each command makes its feature at once, opens the Editor with a live preview, and is one undo step. A command that has nothing to work on says "Nothing to build this feature from: pick what it needs first", or is greyed with a tooltip.

## Making a sheet

| Command | Needs | Defaults |
|---|---|---|
| Planar surface | A closed sketch: the one selected in the tree, else the last that fits | A flat sheet filling the sketch |
| Extruded surface | A sketch with curves, open or closed | Blind, 10 mm |
| Revolved surface | A closed sketch with a construction line as the axis | 360 degrees about the first construction line |
| Lofted surface | Two or more sketches, open or closed, all of one kind | As Loft, with Make a surface on. See [Extrude, revolve, sweep and loft](solids.md#loft) |
| Sweep surface | A profile and a path: the path is the open sketch or curve selected in the tree (else the last open sketch), the profile the closed sketch before it | The profile follows the path, no caps, 0.001 mm tolerance. See [Sweep surface](#sweep-surface) |
| Blend surface | Two picked faces | A ball one tenth of the smallest dimension of the model, along the edge the faces share. See [Blend surface](#blend-surface) |

An open sketch extruded as a surface gives a wall you can thicken later. The Editor for an Extruded or Revolved surface shows the sketch, the End condition and the Depth or Angle. A sheet made by sweeping a profile along a path is **Sweep surface**, below.

## Sweep surface

Sweep surface moves a profile along a path and keeps the sheet it sweeps. The sheet is kept as its definition, so it follows the profile and the path when they change. A path that is an offset curve or a composite curve is swept along its definition. Use it for a tube, a pipe wall, a swept trim or any surface that follows a rail.

1. Make the profile and the path as sketches, or as curves (see [Curves on faces](curves.md)).
2. Select the path in the tree, then choose **Surfaces > Create > Sweep surface**.
3. Check the **Profile** and **Path** in the Editor, set the **Frame**, and press **Enter**.

| Option | What it does | Default |
|---|---|---|
| Profile, Path | A sketch, or a curve feature (including Offset curve, Composite curve and a helix). A list of curves written by a script is shown as it is, with a button to go back to a plain choice. | The selected path, and the last closed sketch |
| Frame | **Follow the path** turns the profile with the path. **Keep orientation** carries it along without turning, so every section stays parallel to the first. | Follow the path |
| Up direction | Follow the path only. Automatic uses the normal of the plane of a flat path, else the world axis furthest from the path. Or choose a world axis or a vector. It must never run along the path. | Automatic |
| Cap the ends | Shown when the profile is a closed sketch: a plane face closes each end, so the sweep is a closed shell that Knit can make into a solid. | Off |
| Tolerance, Gap tolerance (Advanced) | How closely the sweep is converted to a spline, and the largest gap between curves of a profile or path made of several pieces. | 0.001 mm, 0.00001 mm |

The sheet is one face (`W`), and with caps two more (`C0` at the start, `C1` at the end). A closed profile or a closed path gives a seam instead of an open side; both closed (a circle round a circle) give a closed sheet. To make a solid, turn caps on (or sweep a closed profile round a closed path), then choose **Knit** with the solid option.

The Editor warns when there is no profile or no path, when both are the same curve, and when a tolerance is not above 0. A refusal says why and what to change:

| The kernel says | What to do |
|---|---|
| The up direction runs along the path | Choose another up direction, leave it Automatic, or use Keep orientation |
| The profile reaches past a bend of the path (the surface folds) | Use a path with a larger bend radius, or a smaller profile |
| The sweep has no area | The path has no direction at one point, or the profile runs along the sweep direction. Turn the profile away from the path |
| The ends cannot be capped | Caps need a closed, flat profile. Turn them off |
| Curves do not meet, or are not one chain | Close the gap in the sketch, list the curves in order, or raise the gap tolerance |

## Blend surface

Blend surface rolls a ball between two faces and keeps the surface it leaves: a round or a fillet as a sheet of its own, along the edge the faces share or between two points. Its radius can change along the way. The sheet is kept as its definition and follows the faces when they change.

1. In Face mode (**F**) pick the two faces.
2. Choose **Surfaces > Create > Blend surface**.
3. Set the **Radius** and the **Which side** of each face, then press **Enter**.

| Option | What it does | Default |
|---|---|---|
| Blend between | The two faces, with Use selection. They may be faces of the part or of a surface. | The first two picked faces |
| Radius | The radius of the ball. | One tenth of the smallest dimension of the model |
| Vary the radius, End radius | The radius changes in a straight line along the span, from the Radius at its start to the End radius. | Off |
| Which side | For each face, the side the ball lies on. **Flip** moves it to the other side of that face; **Each face toward the other** goes back to the automatic choice. | Each face toward the other |
| Span | **The shared edge** (the one nearest a chosen point when the faces share several), or **Two points**: the blend runs along the line between them, for faces that share no edge. Two points start where the two faces come closest: along the edge they share, or along the middle of the gap between their nearest borders, from the end with the lower x (then y, then z). Picking other faces moves the points there again; you can still type over them. | The shared edge |
| Tolerance (Advanced) | How closely the blend is converted to a spline. | 0.001 mm |

Each side row shows a small picture of the face (the line), its outward normal (the arrow) and the ball on its side, and says in words which side that is. By default each face turns toward the other: inside both on a convex edge (a round), outside both on a concave corner (a fillet). The result is shown live, so a wrong side is easy to see; **Flip** it.

The Editor warns when fewer or more than two faces are picked, when the two faces are the same, when a radius is not above 0, and when the two points of a span are the same. A refusal says why and what to change:

| The kernel says | What to do |
|---|---|
| The ball does not fit | The message names the largest radius that does. Use it, or a smaller one |
| No ball touches both faces along the span | Flip the side of a face, use a smaller radius, or move the span onto the faces |
| There is no span | The faces share no edge. Choose Two points and give the start and the end |
| The side is undefined | One face lies in the surface of the other. Flip a side, or pick other faces |

A closed blend (a full torus round a circular edge) can be knitted into a solid like any closed sheet.

## Boundary surface

Boundary surface makes one sheet (a Coons patch, a smooth blend of its sides) between two curves, shaped by two more if you give them. Use it to close a gap whose edges you already have.

1. Choose **Surfaces > Create > Boundary surface**. Nothing needs to be selected first.
2. Click the two **U curves**, **U1** and **U2**, on opposite sides of the gap. The surface appears as soon as both are in.
3. To shape the other two sides, click the **V curves**, **V1** and **V2**. Leave both blank and the sides are made for you. **Pick** changes a row, **Clear** empties it.
4. Each row is **Touching (G0)** or **Tangent (G1)**. The edge of a sheet starts tangent to its sheet; if the surface cannot be made that way, the row falls back to touching and says so, and the other rows stay tangent where they can (U1 and U2 are tried first). **Magnitude** (1 by default, up to 10) sets how far a tangent side holds its direction. A tangent side that is not a sheet edge needs a face named.
5. Confirm.

Edges or a sketch of four curves selected beforehand fill the rows. With four curves you can pick the edges in any order: they only have to close a loop, and the rows are arranged so that U1 and U2 face each other. If two curves do not meet or cross, the message names the two rows and the corner is marked in the view.

The tolerances are the largest distance of the sides from your curves (0.001 mm), the largest gap at a corner (0.00001 mm) and the largest tangent angle error (0.1 degrees). Curvature continuity (G2, G3) is not offered. If the curves do not meet, cross, fold the patch or are too detailed, the command says which boundary and where.

## Match surface

Match surface moves the control rows next to one edge of a sheet so that it meets another face along that face's edge. The face you match to never moves.

1. In edge mode pick the edge to move (an open edge of a sheet), then the edge to match.
2. Choose **Surfaces > Edit > Match surface**. In the Editor choose the continuity: G0 touches, G1 is tangent, G2 also matches the curvature, G3 also matches how the curvature changes. The default is G2.
3. Optionally set how many rows from the edge may move. By default only as many as the level needs.

The feature reports the measured gap, angle and curvature, so you can see how close it got. If the sheet has too few control points for the level you asked for, the feature stops and says how many it needs. The edge to move must belong to a sheet made from control points and cannot be trimmed or shared with another face.

## Trim, knit, thicken

**Trim surface.** Trim cuts a surface with a plane or with another surface and keeps one side.

1. Select what trims. Either pick the faces of the two surfaces (the first is trimmed by the second), or pick a face of a solid (its plane is the tool).
2. Choose **Surfaces > Edit > Trim surface**.

With nothing picked it uses the surface selected in the tree, then another surface, then the last reference plane. The Editor has:

| Option | What it does | Default |
|---|---|---|
| Surface to trim | The sheet that is cut. | The target chosen as above |
| Trimmed by | A plane (pick a face) or another surface. | The tool chosen as above |
| Keep the other side | Keeps the part on the opposite side. | Off |
| Trim both surfaces | The tool surface is trimmed by the first too. | Off |

If the tool no longer crosses the sheet, the trim fails with "the surfaces do not cut each other". Move the tool or change the sheet.

**Knit.** Knit joins sheets along their shared edges into one sheet.

- With faces picked, Knit uses the surfaces they belong to. Otherwise it uses the one selected in the tree, else every surface in the part.
- The Editor lists the surfaces with a checkbox each.
- **Make a solid when the result is closed** turns a sealed shell into a solid. It is off by default. If the shell still has open edges, the Editor reports that it is not closed.

**Thicken.** Thicken turns a sheet into a solid wall.

1. Pick a surface (Shift+click picks more) and choose **Surfaces > Edit > Thicken**. The Editor opens with the wall shown.
2. Under **Surfaces**, press **Add or remove** and click surfaces in the view. A click adds a surface, a second click takes it out. Press **Done**. Each surface gets its own Thicken, all with the same settings.
3. Set **Thickness** and **Side** (Front, Back or Both), and confirm.

A new Thicken starts at 1 mm (less on a tiny part), or at the last thickness you accepted. If that does not build, a smaller one is tried. If none builds, the Editor still opens and shows why, so you can change the value.

When there is a largest wall on the chosen side, the Editor says **Max about N mm here** under the field. A wall past the tightest bend of the surface cannot be made; the other side, or **Both**, may take more.

Tick **Variable thickness** and the single thickness becomes a ramp: the sheet is thick at one end and thin at the other, which is what a blade or a tapered plate needs.

| Control | What it does | Default |
|---|---|---|
| Ramp along | **X axis**, **Y axis** or **Z axis**: the direction the positions are measured along. A direction that is none of those (set by a script, say) is shown as its vector | Z axis |
| Position | Where a stop sits, in millimetres along that direction | 0, then 10 |
| Thickness | How thick the sheet is at that stop, in millimetres | The thickness you had, then half of it |
| Add stop, Remove | Stops are added at the end and removed from anywhere: 2 to 6 in all | Two stops |

The note in the editor gives the rules: "Thickness at positions along the axis (2 to 6, rising). The stops must cover the whole surface." Between two stops the thickness is interpolated, so the sheet changes smoothly. Positions run from the smallest to the largest, and stops that do not reach across the whole sheet are refused.

### Delete face

Select faces in Face mode and choose **Features > Bodies > Delete face**. In the editor, **Mode** is **Delete** or **Delete and heal the gap**.

- **Delete** removes the faces. Deleting a face of a solid leaves a sheet.
- **Delete and heal the gap** removes the faces and lets the neighbouring faces grow until they meet, so the body stays a solid. Use it to remove a hole, a boss, a pocket or a fillet or chamfer along an edge: select the whole feature together (a hole's wall and its floor, a boss and its cap).

Healing has limits. It tries a limited number of ways of closing the gap (up to 16 on an ordinary part, 4 on a body with a very large number of faces) and stops sooner if the build's time budget runs out; it keeps the best result it found, and if none worked you get the refusals below. A mode that is not "delete" or "heal" (for example one that is not a text) is refused naming the field. Neighbouring faces may be flat, round or free-form (spline or lofted): deleting a fillet or chamfer on a spline-profile block, or on the rim of a lofted taper, gives the sharp edge back. Fillets between two free-form faces, pockets cut into a free-form wall and sweep or fill models have not been tried and may not heal. Deleting only one of the two pieces of a blend is refused (half a fillet is not a feature), and so is a body that is a sheet rather than a solid. It closes at most four runs of faces around one gap, and says so when there are more. Faces that cannot meet, such as two parallel ones, or a free-form wall with nothing left to meet (the cap of a spline prism), are refused with "The faces around the deleted ones don't meet, so the gap can't be closed", and the advice is to select the whole feature together. Other refusals read "The gap can't be healed on these faces", with the advice to delete without healing or to select a simpler feature. The faces must be named exactly: a selection that no longer matches a face (after an earlier edit) is refused. A sketch that a deleted feature used stays drawn as an outline until you hide it with its eye icon or with **Display > Show > Sketches**.

## Fill and extend

**Fill surface** closes a loop of boundary edges with a patch. Pick the edges in Edge mode, or select a surface in the tree, and choose **Fill surface** (Shift+I). Without picked edges it uses the first open loop of the surface.

| Option | What it does | Default |
|---|---|---|
| Continuity | How the patch meets its neighbours: G0 (touching), G1 (tangent), G2 (curvature), G3. An N-sided patch takes G0 or G1 only. | G0 |
| Fairing | How the patch is smoothed: Smooth net, Thin plate, Curvature or Variation. Not used by an N-sided patch. | Smooth net |
| Patch | **Single face** fills the loop with one face. **N-sided** fills a closed loop of at least three edges with one smooth face for each edge, meeting at a new centre point. | Single face |
| Tolerance | N-sided only: the largest distance of a patch side from the edge it stands for. | 0.0001 mm |
| Merge with the surface | Joins the patch to the surface it fills. | On |
| Edges | The boundary edges, with Use selection. | The picked edges |

**Extend surface** continues an open border of a sheet along its own shape. Pick one border edge (or select the surface) and choose **Extend surface** (Shift+X). Distance is about 10% of the model size at first. The command extends the border edges you picked, or else the first open edge of the surface. In the Editor you can add more border edges with Use selection. The kernel extends each open border edge, but only one edge of any one face: two edges of the same face are refused with the code `extendNotBoundary`, and so is an edge that is not an open border (an edge shared by two faces). The kernel's detail text is "only open boundary edges extend". So pick border edges only, at most one per face, or make several Extend features. The **Shape** setting chooses how the surface continues: **Same as the surface** (its own shape, smooth in curvature), **Straight** (runs straight on, tangent at the edge) or **Mirrored** (the end of the surface mirrored, tangent at the edge). Straight and Mirrored work on free-form sheets that still have their four original sides; on a plane, cylinder or extrusion only Same as the surface is available. If the extension would curl back onto the surface, the refusal says so; try a shorter distance.

## Pipe cut

Pipe cut rolls a ball of a given radius along edges and cuts away everything it touches. Select edges in Edge mode, or select faces to use their rim edges, and choose **Features > Modify > Pipe cut**. Radius is about 10% of the smallest dimension at first. The solid becomes a surface body.

## Offset surface

Offset surface makes a new surface body a set distance from faces. Pick faces of a solid (or choose a surface in the tree) and choose **Offset surface** (Surfaces > Edit). A positive **Distance** goes outward on a solid, a negative one into it; the source stays unless you turn **Keep the source** off for a surface. Only flat, cylindrical, conical, spherical and ring faces can be offset, and a distance that reaches the centre of a round face is refused with the limit.

## Not available

- **Project curve**, **Edit curve** and **Freeform** are covered in [Curves on faces](curves.md). Inside a sketch, the Project tool is a different thing: it projects model edges onto the sketch plane. See [Offsets and references](../sketching/offset-reference.md).
- Cut with surface is not built yet.
- Guide curves and strength for Fill are not offered.

For the exact definitions, see [Surfaces and curves](/docs/cad/kernel/format/features-surfaces.html) in the kernel book: [knit](/docs/cad/kernel/format/features-surfaces.html#knit), [fill](/docs/cad/kernel/format/features-surfaces.html#fill), [trim surface](/docs/cad/kernel/format/features-surfaces.html#trimsurface), [thicken](/docs/cad/kernel/format/features-surfaces.html#thicken), [extend](/docs/cad/kernel/format/features-surfaces.html#extend).

## Surface analysis

Five views and a comb help you judge a surface: whether it is smooth, and how close it is to a scan. They colour or decorate the displayed mesh and are never saved with the part. Turn them on from **Evaluate > Surface analysis**.

| Command | Keys | Shows |
|---|---|---|
| Zebra stripes | Alt+Z | Stripes reflected in the surface. A break in a stripe is a break in tangency, a kink a break in curvature. Has a stripe density control. |
| Gaussian curvature | | Red where the surface is dome-like, blue where saddle-like, white where flat or rolled. |
| Mean curvature | | Red where it bulges out, blue where it dips in. |
| Draft analysis | Alt+D | Colours faces by their angle to a pull direction: green has draft, red has none, blue faces the other way. Controls: Pull direction and Least draft (degrees). |
| Mesh deviation | | Colours the body by its distance to the reference meshes that are shown: green within 2 mm, yellow from 2 to 8 mm, red beyond. Use it to check a body built over a scan, such as a shrinkwrapped SubD. The distances are measured to the mesh triangles at the points of the displayed body. |
| Curvature comb | Alt+C | Teeth along edges and sketch curves, as long as the curvature there. Smooth teeth mean a smooth curve. Has a Comb size control. |

Use only one colour mode at a time; the comb can be added to it. The views and the comb read the displayed mesh, not the exact surface; continuity (below) asks the kernel. The Hidden-lines and Wireframe display styles draw no faces, so only the comb shows there.

### Continuity between faces (G1, G2)

**Evaluate > Surface analysis > Continuity** checks how well two faces meet along their shared edge. Unlike the views above it asks the kernel, so it measures the exact surfaces and not the mesh.

1. Click **Continuity** (the button stays pressed while it is on). A bar opens at the bottom of the view.
2. Pick what to check: **one edge** (Edge pick mode), **two faces** that touch (the edge they share), or **one face** (all of its edges). Tick **Whole body** to colour every edge at once.
3. Read the bar. Each row is a level: **Gap** (G0, how far apart the faces are), **Tangent angle** (G1, the angle between their normals) and **Curvature difference** (G2). The bar runs from green (exact) through the tick (the tolerance) to red (twice the tolerance or worse); the white marker is the worst value along the edge. The badge says the highest level the worst edge meets: G0 touching, G1 tangent, G2 same curvature.
4. The edge in the view is drawn thick and coloured green to red along its length, so you see where along it the fit gets worse.
5. **Needed** chooses how far to judge (G0 to G3). A level above it is ignored and does not turn the edge red.

The default tolerances are 0.01 mm, 0.1 degree and 5 per cent curvature. A fillet next to a plane is a good example: gap and angle are green (G1) and the curvature row is red, because a cylinder curves where a plane does not. A sharp corner is not judged (it says so): the faces are not meant to be tangent there. The check follows the part: change a feature and the bar and colours update. It is not available while a sketch is open.

### Analysis while you drag

The zebra stripes, the curvature maps and the draft colours stay on while you drag a handle (a size arrow, a fillet radius) and while you drag a SubD cage point, so you can watch a stripe straighten as you pull. They are redrawn from the preview of each step. The comb is drawn over the edges of the finished body, so it is hidden during a SubD cage drag and comes back when you let go.

## Next

- [Extrude, revolve, sweep and loft](solids.md)
- [Curves on faces](curves.md)
- [Bodies and combining](bodies.md)
- [Measure and inspect](../analysis/measure.md)
- [Offsets and references](../sketching/offset-reference.md)
