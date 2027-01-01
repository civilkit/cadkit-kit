# FreeCAD FCStd import

Status: `openFcstd(kernel, bytes, name)` (`packages/fcstd/src/result.ts`) is the one entry for the app, the page and the scorer. It rebuilds
the history step by step, compares each step and the finished part with the shapes FreeCAD stored in the file, and gives one of three results:
full history, history up to a step (the rest held as an exact solid), or exact solid, with the reason. See "Stored shapes and the three
results". `.FCStd` opens from the picker and by drop (`apps/cad/src/files/fcstdFile.ts`), behind the unsaved-changes guard.

It is verified against FreeCAD itself: `packages/fcstd/corpus` holds 84 small documents saved by FreeCAD 1.1.4 (our own scripts, see
`corpus/README.md`) and FreeCAD's measurements of the shape it stored for every object. `corpus.kernel.test.ts` imports every document,
builds it with the kernel and compares volume, area, centre of mass and bounding box with those numbers; `corpus/RESULTS.md` is the
current table and `corpus/ROADMAP.md` lists what is left by cause.

| 84 models (226 Body Tips / Part results) | EXACT | CLOSE or APPROX | UNSUPPORTED | MISMATCH | FAILED |
|---|---|---|---|---|---|
| before the oracle work (models) | 23 | 0 | 37 | 2 | 22 |
| now (models) | 61 | 2 | 21 | 0 | 0 |
| now (Tips and results) | 194 | 2 | 30 | 0 | 0 |

(Class meaning, tolerances and how the gate works: "The oracle test" below.)

## What an FCStd is

A ZIP (deflate) with `Document.xml` (objects and all their properties), `GuiDocument.xml` (visibility, colours; only when saved from the
GUI), one cached `<Object>.Shape.brp` per shape-bearing object (OCCT BRep text; files from 0.14 to 0.16 call them `PartShape<N>.brp`) and
small side files (`Map.txt` element-name tables, colour arrays). The feature tree lives only in `Document.xml`; the cached shapes are
results, per feature, which is what makes per-step verification possible.

Facts that shaped the mapping (each was checked against the corpus):

- FreeCAD is Z-up, the kernel has three standard planes (`front` = XY, `top` = XZ, `right` = ZY with `u = -z`). The importer keeps FreeCAD's
  coordinates. A sketch goes on the standard plane with the same normal axis (with an `offset` plane when it is not through the origin), any
  other one on a plane feature with a frame of its own (`mode: 'frame'`). The placements of Bodies and of `App::Part` groups are carried.
- A sketch's `Placement` property is already the resolved attachment. "Sketches on faces" below says how it follows the face again.
- A reversed frame (normal opposite to ours) mirrors the sketch: arcs get their ends swapped, pads get `flip`. Pad and Pocket share one flip
  rule, `flip = Reversed xor (FreeCAD normal opposite to the plane normal)`; a Groove turns the other way round from a Revolution.
- FreeCAD 1.0 replaced `Midplane` by `SideType`; old files only have `Midplane`. Pre-0.17 files have no Body `Group` (the order comes from
  the `BaseFeature` chain from the Tip back), the sketch link is `Sketch` not `Profile`, and the pocket `Type` enum differs. Enumerations
  are stored as indices into lists that change between releases; the importer reads the 1.1 lists (see ROADMAP: per-version tables).
- The Body ends at its `Tip`: features after it are not part of the Body (FreeCAD rolled it back) and are reported, not imported.
- 1.x writes mapped names next to index names: `<Sub value="Axis" shadowed="Axis0"/>`; the index name wins. The origin features of the
  second and later Bodies are `X_Axis001`, `YZ_Plane002` ...; they are found by their role (the name without the number).
- Edge and face references are names like `Edge12` / `Face6` into the cached shape of the base feature, in OCCT's `TopExp::MapShapes`
  order. `brep.ts` reads the BRep text (locations, lines, circles, planes and the other analytic surfaces, the TShapes graph with
  orientations), walks it in that order and returns the middle point of each edge and the outward normal and an inner point of each planar
  face. The kernel's `resolve` query turns a point (and normal) into an edge reference or a face id. Some files store a solid inside out, so its
  normals point inwards: the body in the kernel says which way a face looks, and a face that is only parallel to the one named is not taken.
- A construction curve is marked by a `<Construction>` element or, in newer files, only by the second flag from the right of
  `geometryModeFlags`. An arc with the normal (0, 0, -1) runs clockwise from the left.
- Expressions: see "Expressions and parameters".

## What the importer supports

A step that is not in this table, or that comes out different from its stored shape, is held as the exact solid with the reason; nothing is
dropped without a word.

| FreeCAD | ours | notes |
|---|---|---|
| Sketcher: line, circle, arc, ellipse, arc of ellipse, B-spline, point (construction kept) | sketch entities | ends that meet become shared points; lines that lie on each other are cut where they meet; hyperbola and parabola as splines. Curves of other objects that the file counts as curves of the profile (first bit of their `Flags`) are drawn at their fixed places (warning `outsideCurves`) |
| coincident, horizontal, vertical, parallel, perpendicular, tangent, equal, point on object, radius, diameter, distance, distance X / Y, angle | same names (`hdist`, `vdist`) | driven dimensions are left out; block, internal alignment and what else has no equal are counted in a warning, the solved positions stay |
| Pad / Pocket: length, two lengths, midplane, reversed, taper, through all, up to first / last / a planar face, along the normal or an own direction | extrude (`mid`, `through`, `upToNext`, `upToFace`, `draft`) | a direction that leans is a loft between the two ends; the profile may be a face, edges or another flat shape. Up to a shape: held |
| a profile that is a part of a sketch (`Edge<n>`, `InternalFace<n>`) | a copy of the sketch in which only those curves are left, the others are construction | `pickedSketch` in `spine.ts`; when the part is not found all of the sketch is taken (warning `pickedEdges`) and the comparison decides |
| a profile with areas side by side | an extrude for each area | one extrude of ours keeps a wall between them, FreeCAD's areas are one solid |
| Revolution / Groove | revolve | axis: sketch axis, construction line, origin axis, datum line or edge, when it lies in the plane of the sketch |
| Mirrored, LinearPattern, PolarPattern, MultiTransform | mirror, lpattern, cpattern | of features or of the whole shape, a LinearPattern also in rows and columns (`Direction2`); a chamfer or rounding cannot be repeated by the kernel: held |
| Fillet, Chamfer (equal, two distances, distance and angle), Thickness, Draft | fillet, chamfer, shell, draft | edges by the middle points of the stored edges; a radius that changes along the edge, and rounded corners of an outward thickness: held |
| Hole | hole on a point sketch | at the circles and arcs of a sketch, or of a face, some edges or a binder; the cosmetic thread is not made; tapered, counterdrill, modelled thread: held |
| AdditiveLoft, SubtractiveLoft, Part::Loft | loft | ruled between each pair of sections; a smooth loft through three or more sections differs from FreeCAD's (6 % in our example): held |
| AdditivePipe, SubtractivePipe, Part::Sweep | sweep | one section along a sketch, some edges of it, or a helix (`spine.ts`). Several sections that are the same outline: the first one is swept (warning `sameSections`); different ones: a loft along the path. A section that leans to a straight path: a loft between its two ends. Round corners (`Transition` 2) of a round bar: a sweep for each straight or smooth run, and a ball at each corner. Along a spline: a composite curve is the path, and FreeCAD's solid is held as long as the kernel's differs. Along a closed outline or the edges of a solid: held |
| AdditiveHelix, SubtractiveHelix, Part::Helix | helix + sweep | `helix.ts`; the profile lies in a plane through the axis, as for a thread. A conical or growing helix: held |
| a suppressed feature | the same feature, `suppressed` | one that cannot be mapped is left out with a warning |
| PartDesign::FeatureBase (a body that begins as a copy of another) | the features of that body once more | |
| a line picked for a round or a chamfer where a face closes on itself or runs on smoothly into the next | left out, `propagate` when the kernel names it | FreeCAD passes over it; a pick that is on no face and no edge holds the step |
| corners of rounds and chamfers | `propagate`, then `cornerStyle` `smooth` and `sharp` for a fillet, `flat` for a chamfer, then `tangentAngle` 0.1 (lines a hair off tangent go on as one chain) | tried in this order when the plain one is not the stored solid, the corner styles only when the plain one is made and differs, not when the kernel refuses it; written only when the comparison passes; a kernel without `sharp`, `flat` and `tangentAngle` refuses or ignores them and the step is held |
| Draft array of a shape with roundings, walls or bodies put together | the shape once, `moveBody` with `copy` for each copy (up to 80) | rows and rings; of other shapes a `lpattern` or `cpattern` |
| PartDesign::Boolean, binders | combine; reference only | bodies are named, the tool body goes into the other one |
| Part: Box, Cylinder, Cone, Torus, Sphere, Prism, Wedge, Tube (also as PartDesign primitives) | sketch with the sizes of the object + extrude, revolve, `sphere` or loft | a cylinder that is a part of a turn is a rectangle turned by its angle. Ellipsoid: held |
| Part: Extrusion, Revolution, Cut, Fuse, Common, MultiFuse, Compound, Mirroring, Fillet, Chamfer, Thickness, Refine | the same features | a boolean with one plain shape is an extrude or revolve that adds or cuts; with more it is a body of its own and a `combine` |
| Draft and other Python objects: wire, rectangle, circle, polygon, array (rows, rings), clone; `App::Link` | sketch, pattern, a second copy | rows of rows become one pattern in two directions; a link into another file, and a row of links (`ElementCount`), is not mapped |
| Python objects that only hold, copy or place other objects (building parts, equipment, walls copied from a wall) | those objects | when the stored shape is that of the objects they name |
| Copies along a path (Draft PathArray, `Align` off) | the object again for each place, a body each, or each taken away | the places are read from the stored shape; copies that are turned: held |
| Pipe of the building workbench; elbow and U-bolt of the piping workbench | a path sketch, a ring on a plane square to it, sweep | `scripted.ts`; the sizes of the object are the dimensions. A pipe with a profile of its own or cut back at its ends: held |
| Join Connect | the bodies whole, then their insides taken away | when each object is one shape cut out of another; else held, and the objects it joins stay as they are |
| Parts an assembly tool copied from another file (`sourceFile`) | FreeCAD's exact solid | they have no history in this file and count as `imported` |
| Python objects whose program is not in the file (screws, profiles of add-ons ...) | when the stored solid is one a person would draw in a few steps: an extruded outline, outlines on each other (`plain.ts`), a turned section, also with flats around it or a socket in it (nuts, screws without a modelled thread; `axial.ts`): sketches + extrudes and revolves, with the warning `drawnFromShape`. In a Body, what such a step adds when that is one extruded outline (the bend and the wall of a sheet, `addedOf`); the length of the outline is one of the `sizes`, the rest is in the sketch | else held |
| Milling tools (`BitBody`), building parts and others that only show another object | the object they show, when their stored shape is the same | drawn or held as above |

Files of 0.14 to 1.1 are read: Bodies without a `Group` (the order comes from the `BaseFeature` chain), `Midplane` before `SideType`, `Dir` with
the length in it.

`FcImport.steps` records which of our features each FreeCAD object produced and its stored shape; `verify.ts` compares them one by one, looks
up the edges and faces a step names in the body as it is just before it, and holds a step that differs. `skipped` lists what was left out. That
no feature is dropped silently is a test (`import.corpus.test.ts`).

A PartDesign step whose shape file is empty failed in FreeCAD: it is left out with that reason (`failedInFile`), and the body goes on from the
step before.

**Several bodies.** The copies of a pattern join, or cut, whatever they touch, not only the body the pattern belongs to. When a part of several
bodies differs for that reason, what the pattern repeats is made once more as a tool of its own, copied there, and put to its body with a
`combine` (warning `patternOnItsOwn`). An exact solid that takes the place of a body takes away all solids of it (`BodyPlan.more`), also the
copies of a pattern and the second solid of a stored shape. A `combine` and a cut take one solid for the name of a body: when the tool, or
the body that is cut, consists of several solids that do not touch, each is named by one of its faces, and pieces that only a later one
connects are united by a last `combine`. These readings are tried only when the plain one differs from the stored shape. A Body that was saved with another shape than its last step has is held; the other
bodies keep their history.

## Sketches on faces

A part that has the right shape but falls apart when a size changes is not its full history. A sketch attached to a face is therefore put on
that face of the rebuilt body (`attach.ts`): `plane: {kind: 'face'}`, or a plane at a distance from the face when the sketch has an offset or
stands on a datum plane above it. The support is followed through datum planes and other sketches. The points, the ends of arcs and the
constraints are written anew in the frame the kernel gives that face, and the features that use the sketch turn their direction when its normal
is the other one.

The face is found by its place: our face that holds the middle of the stored face, or most of its edge, in the same plane. It is looked for in
the body as it is just before the sketch; when a later step took it away, in the body as it was after the step it belongs to, with a plane at
distance 0 that is made there. A face of another body works too: bodies are put in an order where that body comes first. A sketch that leans to
its face, or is turned on it, gets a construction line of its own on the face and a plane at an angle through it. A binder of one face, or of the
curves of one sketch, counts as what it was copied from.

When a step only comes out as stored without the face, its sketches go back to their fixed planes; when another way to read the step proves
right, they are put on their faces again and checked once more (follow.ts, verify.ts).

A sketch that cannot follow keeps the plane it has in the file and gets the warning `fixedPlane` with the reason (attached to a curve or a corner,
a face that is not on the rebuilt body, a face that came from a step held as an exact solid). `openFcstd` lists those that are in the part in
`notFollowing` (sketch, label, why). A profile drawn after a face, a binder or a flat shape put together from others (booleans of outlines) does
not follow either (`fixedProfile`).

## Expressions and parameters

`fcexpr.ts` parses FreeCAD's expression language (units, the inch mark, `Sheet.alias`, `Obj.Prop`, `Obj.Constraints.Name`, `<<Label>>.Prop`, ranges,
functions with `;`, conditionals) and `fcparams.ts` turns the expressions that bind a property into part variables: spreadsheet cells and
aliases, VarSet and custom properties, named sketch constraints and other bound properties become `part.variables`; a bound field holds the
kernel expression over them (`"=depth"`), a bound sketch dimension its variable in `expr`. Every translation is evaluated and must give
the value FreeCAD stored (1e-6 relative); otherwise the number is kept and the reason is reported. A size without a name is bound by its place
in the list (`Constraints[12]`), and may be named like that in other expressions; `.Length` is a property of the object itself, and an object may
be named by its label when no other has it. The size gets the value of its expression, so the kernel leaves the solved sketch as it is until a
variable changes. A size measured to geometry of another object is not carried, and neither is its formula.
The position of a box or a cylinder (`Placement.Base.x`, `.y`, `.z`) follows its formulas as well: two distances from the origin in its sketch and the
distance of its plane, where nothing moves or turns the object besides its own Placement. Expressions with no kernel form
(conditionals, comparisons) keep the computed number.

`FcImport.params` lists the editable parameters (`Pad.Length`, `Sketch.Constraints.Width`, `Params.alias:width`, `Vars.Wd`, ...), each with
a `set(part, value)` that writes the value where it belongs (a variable, a field, or a constraint `expr`, which is what makes the kernel
solve the sketch again). The corpus uses them to test "same recipe, different parameter".

## The oracle test

`packages/fcstd/src/corpus.kernel.test.ts` (helpers `corpusOracle.ts`, `corpusVariant.ts`), kernel-backed, run on the CI box:

```
tools/remote_vitest.sh --worktree <kit> --kernel <kernel> --wasm <ck_wasm.wasm> -- packages/fcstd
UPDATE_CORPUS=1 tools/remote_vitest.sh ... -- packages/fcstd/src/corpus.kernel.test.ts > log && node packages/fcstd/tools/extract-results.mjs log
```

For each model it imports every Body (and, for models without a Body, every Part result object), builds it, and compares the Body Tip's
(or the result's) volume, area, centre of mass and bounding box with the dump. The box counts one-sided (ours must not stick out of
FreeCAD's: OCCT boxes of curved shapes are loose); face counts are shown, not gated. Classes: EXACT (relative 1e-5 on volume and area,
1e-5 mm on centre and box), CLOSE (1e-3), APPROX (1e-2), UNSUPPORTED (the importer says which feature it cannot map), MISMATCH (builds but
differs), FAILED (importer or kernel error, or a silent drop). Ranked in that order: an honest refusal beats a silently different shape.
When a build is not EXACT the harness also builds the prefix after each imported feature and compares it with that feature's stored shape,
to name the first feature that deviates.

`corpus/expected.json` holds the class every model and every Tip reaches today. The test fails when one gets worse, notes when one gets
better (run with `UPDATE_CORPUS=1` and review the diff), fails when a model is missing, and fails when a model of the `mustBeGood` set is
not EXACT or CLOSE. The output ends with a totals line, e.g. `FCStd corpus models: 84 total, 49 EXACT, 1 CLOSE, ...`.

Variants: for each model with a `.v1` file, (a) the `.v1.FCStd` is imported and compared with the v1 dump, and (b) the base file is
imported, the parameter(s) that differ between the two dumps are changed through `FcImport.params`, and the result is compared with the v1
dump. `NA` means the importer has no parameter for a change (placements, datum offsets, expression text).

## Stored shapes and the three results

FreeCAD stores the shape of every object as BRep text. The kernel reads it (`importBrep`); `stored.ts` measures it, compares parts with it and
holds it in a part as an exact solid. `brpText.ts` prepares the text (placements, versions); `brep.ts` reads names and points out of it for
references and never stops an import.

- **Which objects are the part** (`results.ts`): the solids a person sees when the file is opened. When the file says
  what was visible, that is every visible solid that is not a feature inside a Body, also one that another is made from: the original of a mirror
  image or a clone, a base that was shown again beside its cut. What is in a hidden `App::Part`, Body or assembly is not seen, unless a visible link shows it. Only a solid that lies inside a visible result that was made from it is not one
  more (`StoredShapes.contains`: at most 0.1 % of its volume outside, told by straight lines through the triangles of both, `within.ts`; what cannot be told counts as outside). "Made from" goes step by step through
  what holds a shape. When nothing is visible, or the file does not say, they are the solids that no other one is made from. A Body
  saved without a shape stands for its last feature that has one; that shape does not include the Placement of the Body (`shapePlace`).
- **Nothing is passed over without a word** (`behind.ts`): an object below a result that no step and no warning speaks of gets the warning
  `behind`, which names the object that stopped the reading (one that is not mapped, is held, or is drawn from its stored solid). A copy
  of an object that is held as its stored shape is held too, and no rebuilt step.
- **The same** means: volume and area within 1e-4, the centre within 1e-4 of the size, the moments of inertia within 5e-4, the same number of
  solids, and points of each on the surface of the other within 1e-3 mm + 1e-4 of the size, at most 1e-2 mm: the ends and middles of the stored
  edges on the part, then those of the edges of the part on the stored shape (all of them up to 6000 points, every n-th of more; 400 for each of
  several bodies side by side, which were compared alone before). Numbers alone are not enough: a turned ring of holes has the same
  ones, and a chamfer of 0.1 mm on a large part changes them by less than the limit. One direction is not enough either: where three chamfers
  meet, FreeCAD cuts the corner flat and ours runs to a point, so the stored edges lie on our part and our corner lies off the stored one (such a
  step is held). On a wound face the kernel misses the nearest place now and then; when the triangles pass by a point ten times closer than
  it says, the triangles are believed. In the files measured so far, points of right parts were 0.006 mm off at most, wrong corners 0.03 mm and more.
- **Work is counted, not timed.** When a step differs, other readings of it are tried; how many depends on the features rebuilt for them
  (`STEP_WORK` for a step, `FILE_WORK` for a file), so that a file gives the same part on a fast and on a busy machine. A clock is only the last limit
  for the file as a whole (`timeMs`, 120 s): a step may take half of what is left and is held when it needs more, a step that is not begun
  by the end is held as well, and both have the time as their reason. No other reading is tried for what a clock stopped. Two clocks of the kernel
  remain: 40 s for a rounding, and the time for points on a face, which decides nothing. Reading a stored solid has the kernel's own limit.
- **Every face must be drawn.** A solid can have the right volume and area and still leave faces without triangles, which a person sees as a hole
  (a sphere patch that faces the wrong way does this), or draw a face too wide. `undrawn()` asks the kernel's mesh: faces that both the coarse and
  the normal mesh leave out, and bodies whose triangles do not close up (as vectors the areas of a closed skin add up to nothing: at most
  6e-5 of the area on good parts, 3e-2 with a face drawn too wide; the limit is 3e-4, so a smaller hole than that passes). A copy like that is not taken when another one is whole, and a finished part like that is not
  called full, partial or exact.
  What the coarseness of the triangles leaves open gets smaller with finer ones, a hole does not: in doubt the fine mesh is asked. When a face of
  a rebuilt part is not drawn, `blind.ts` finds the first step after which it is missing, and the file is opened again with the stored shape in
  its place, at most three times; the steps before and after it keep their history.
- **An exact solid** is the kernel's STEP text of the stored shape in an `importStep` feature, read back and compared. `roundSurfaces.ts` writes
  circles turned about an axis as the torus or sphere they are, since the STEP reader refuses them as surfaces of revolution, and puts the poles
  of balls elsewhere, since where they lie decides which part of the ball a face is read as. A text is only taken when it measures the same.
- **Our own STEP text** (`brepStep.ts`) is the second one tried: it writes the stored shape entity for entity (the same surfaces, curves and points,
  joined where the file joins them), without the kernel in between. It is what helps when the kernel reads a stored solid well and its own text of it
  does not come back. Three things need care: at a point where the seam of a face meets its edge, the way on is told by the curves in surface
  coordinates; parabolas, hyperbolas and circles that cross the axis they are turned about are written as the piece that is used, a rational spline
  of degree 2, which is exact; closed splines get ends (`splines.ts`). A shape the kernel does not read as a solid at all is loaded by way of this
  text (`loadWritten`), under the same checks as below: as many sound solids as the file has, drawn whole, every stored edge on them.
- **Two readings of one shape** can differ in the fourth digit when its curves lie loosely on its faces (parts that came from other programs). Up to
  5e-4 our text then stands for the shape, when it passes the same checks.
- **Solids that touch themselves** along an edge (four faces meet there) or in a point are sound in FreeCAD, not for the kernel. `touching.ts`
  writes such an edge or point twice, each for the faces that belong together; the point is put 2e-7 mm aside, because the kernel takes two points
  within 1e-7 mm as one. No curve and no surface moves, and edges and faces keep the numbers they have in the file.
- **"The faces enclose no volume"**: a cone that is read a turn too wide (the chamfers of nuts) adds a volume that grows with the distance from
  the origin. The shape is read 1000 mm away, where it counts as a solid, copied there, and the checked copy is put back (`loadFar`).
- **A closed shape the kernel does not trust** (`volumeUnverified`, since 0.8.66) or that encloses nothing for it: it read the region of a face wrong and keeps surfaces. In the
  written copy that face is worked out anew; the copy stands for the shape when it is a sound solid, drawn whole, with the numbers of its own
  triangles and of those of the shape as it was read, and with every stored edge on it (`loadLoose`).
- **When the numbers of the shape and its copy differ**, the triangles decide which is wrong. Volume integrals can be wrong on faces whose curves
  run over the seam, in our kernel and in Open CASCADE.

| `kind` | meaning |
|---|---|
| `full` | every step was rebuilt and the part is the stored one; `imported` counts the parts that are solids without a history in the file (the app and the page say "Full history, N parts are imported solids"), `drawn` those drawn from their stored shape because the program that made them is not in the file ("N parts were drawn from their shape"). When there are only those, or those and imported solids, `reason` is `DRAWN_ONLY` and the app and the page say "Drawn from its shape", not "Full history": their sizes can be changed, but the file has no history |
| `partial` | the part is the stored one; `steps` says which steps are `rebuilt` and which are `held` as exact solids, `reason` why, `upTo` names the last rebuilt step when all steps before the first held one were rebuilt and none after it |
| `solid` | the part is the stored solid, `reason` says why there is no history (`NO_HISTORY` when the file has none: every solid is an imported one, side by side or in a group) |
| `none` | nothing could be opened; or, with `unchecked`, `part` holds a solid that could not be shown to be the stored one. Whoever shows it must say so. When the stored solid of one object cannot be read, `reason` names it, and `part` holds the others, with their checked history and `sizes` where they have one |

`sizes` lists the numbers that can be changed, with FreeCAD's names, values and units (`sizes.ts`); one that follows another by an expression is
left out. `noHistory` (a reason) makes only the exact solid, for a file that takes too long. Files are opened one after the other on a kernel,
because the checks use scratch bodies there.

## The page

`apps/freecad` is a page of its own: a person drops FreeCAD files or a folder, sees a card with a picture and the result for each, opens one and
changes its sizes. Everything runs in the browser, nothing is uploaded. `node tools/build_freecad.mjs <folder> <ck_wasm.wasm>` builds it as static
files. "Try an example" opens `example/plate.FCStd`, made from our own corpus by `example/make.py`.

- `queue.ts`: one to three files at a time (one on a phone). A file gets 8 seconds while others wait, then goes to the end of the queue; there it
  has 30 seconds, after which it comes as its exact solid (up to 120 seconds for that) with that reason and a button to rebuild it without a limit.
- `kernel.ts`: a kernel in a worker for each place in the queue, thrown away when a file is cut off, when it stops, and after 20 files. Work that
  was cut off never asks the next kernel anything.
- `words.ts`: the reasons in plain words; the importer's and the kernel's own text is behind "Details" in the open part.
- `part.ts`: a new number that the part cannot be built with is put back and said so. The kernel keeps the last shape of a sketch that cannot be
  solved without an error, so `met.ts` measures the solved sketch against its dimensions.

## What is left

- **`importBody` with format `brep`** (kernel): the kernel's `importBody` holds a body from its original data for `sldprt` and `f3d`. With the
  BRep text as a third format an exact solid would be the stored shape itself, without the way through STEP: every held solid would be read once
  instead of written, read and compared.
- Of the 209 real files four keep solids that are refused with a reason: an extrusion along an offset of a free curve, a nut whose thread runs out
  in a cone, edge curves that end 10 mm off their vertex, and a thread put together from fragments.
- **The coarse mesh** (kernel) leaves out some strips 0.01 mm wide that the normal and the fine mesh draw; hence `undrawn` asks for both.
- Binary shapes (`.bin`) are refused with a reason; none was met in the 209 files. So are placements with a scale.

## Running it

```
python3 -I packages/fcstd/tools/analyse.py file.FCStd ...        # objects, body sequences, sketch geometry and constraints
npx vitest run packages/fcstd/src/import.test.ts packages/fcstd/src/import.corpus.test.ts packages/fcstd/src/brep.test.ts   # no kernel needed
tools/remote_vitest.sh ... -- packages/fcstd                      # everything, on the CI box
CK_WASM=... FCSTD_DIR=<dir> FCSTD_VOLS=<vols.json> FCSTD_FILES=a.FCStd,b.FCStd npx vitest run packages/fcstd/src/real.kernel.test.ts   # your own files, per-step volumes
```

FreeCAD documents other than the corpus are not checked in (the two FreeCAD sample files this package used to carry were LGPL-2.1 and
have been removed; their tests now use corpus models).
