# Sand3D programs

A Sand3D program is a short text file (`.py`) that describes a part, or a machine made of several parts, as a list of calls such as `extrude`, `hole`, `group` and `joint`. CadKit CAD opens these files and turns them into a normal part or assembly that you can look at and edit.

The app never runs Python. It reads the text with its own parser, works out the numbers and the calls it understands, and builds the result with the kernel. A program cannot do anything on your computer by being opened.

## Sand3D

The program format is the one used by [Sand3D](https://github.com/Sandflow-ai/sand3d), an open collection of more than 120,000 programs that write 3D objects as short Python programs, in six datasets by Sandflow on Hugging Face: CAD parts ([sand3d-cad](https://huggingface.co/datasets/Sandflow/sand3d-cad)), mechanisms ([sand3d-automate](https://huggingface.co/datasets/Sandflow/sand3d-automate)), articulated objects ([sand3d-articraft](https://huggingface.co/datasets/Sandflow/sand3d-articraft)), Objaverse objects ([sand3d-objaverse](https://huggingface.co/datasets/Sandflow/sand3d-objaverse)), SimReady assets ([sand3d-simready](https://huggingface.co/datasets/Sandflow/sand3d-simready)) and nature ([sand3d-nature](https://huggingface.co/datasets/Sandflow/sand3d-nature)). Sand3D's code is Apache-2.0 and its datasets are CC-BY-4.0. Only the idea and the call names are used here; no Sand3D code, datasets or models are copied into CivilKit. See `THIRD_PARTY.md`.

Sand3D is a third-party library by Sandflow (Apache-2.0; the datasets are CC BY 4.0). CivilKit reads programs written for it and is not affiliated with Sandflow.

CivilKit's importer is built for the CAD parts and mechanisms. Articulated objects are only partly supported, and the Objaverse and SimReady programs have not been tried. A few programs of the nature kind (scenes made of organic shapes) open whole: see [Nature programs](#nature-programs-organic-shapes) below.

### A parts library made with it

More than 20,000 parts converted from the CAD set with this importer are published in a separate repository, [civilkit-sand3d-parts](https://github.com/civilkit/civilkit-sand3d-parts), as nine libraries you can add under Catalog > Libraries (**+ Add library**, then paste the address of a library's `library.json`; the repository's README lists all nine addresses). Each part builds without kernel errors in CivilKit, but about one in eight had a feature dropped or approximated, and features the importer cannot build (mirror, spline, loft) are left out, so the parts are not exact copies of the originals. The programs were rewritten by Sandflow from Zero-To-CAD (Apache-2.0), CADFS (CC BY 4.0), AutoMate (CC0) and Articraft Data (CC BY 4.0); each part carries its source credit and licence, and the converted parts are modified versions.

### What you can change afterwards

For a single part, the program's top-level constants appear by name in the Variables tab. Change one and press Enter: the part rebuilds, and every dimension written with that constant follows, including expressions such as `WIDTH / 2 - 8`. Two things do not follow: the number of times a loop runs and numbers written directly in the program (a fillet radius of 2, say) are fixed when the file is opened. In an assembly the part sizes are fixed too; only the hinge angles in the Motion tab move it. There is no re-run: to change those, edit the `.py` file and open it again, which opens a new tab.

## Open a program

Use the same routes as any other file:

1. Choose **Open** in the top bar and pick the `.py` file, or drag the file onto the window.
2. The app checks that the text looks like a Sand3D program. If it is some other Python file, you get the notice "FILE is a Python file but not a Sand3D program this app can read, so it was not opened", and nothing is opened.
3. The result opens as a new part, named after the file, and the view fits to it.

If a line of the program is not valid in the Python subset the app reads, the import stops with "Could not import FILE" and the line number. If nothing at all can be built, you get that message too.

Programs as you download them usually work as they are:

- The `if __name__ == "__main__":` block at the end (the program's own command line: reading arguments, exporting a file) is not run, and the import notes say so.
- When nothing is made at the top of the program, the app runs the function that makes the assembly (one that calls `assembly()`, itself or through a function it calls). When no function makes an assembly, each function that needs no arguments, gives back a shape or a group and is not called by another function (a `spoon()` and a `fork()`, not their shared `handle()`) is run, and each result is one part, side by side along Y.
- `**` arguments in a call are read when they are a dictionary the app can work out (a dictionary written in the program, or `json.loads` of a text). Otherwise only that call is skipped.
- Sizes can be given by name as well as in order, for example `s3d.rect(w=60, d=200, r=10)` or `s3d.hole(plate, d=7, on=...)`.

## The code editor

You can also write or change a program inside the app. Open the **Script** tab (the `</>` icon in the left panel), or choose **Code editor beside the model (split)** or **Code editor over the model (full)** from the command search or the **View** tab.

- **Split** keeps the editor in the left panel and makes that panel half the window wide, with the model beside it. **Full** puts the editor over the whole model view. **Back to tab** returns the panel to its usual width.
- **Language.** The editor reads the language from what the program imports. A program that starts with `import sand3d as s3d` is Python (Sand3D) and builds a part here. Anything else is the built-in script language. A build123d program is recognised and named, but is not supported yet. The language shows in the chip above the box.
- **Run** (or Ctrl/Cmd+Enter) builds a new part the first time. After that it **rebuilds that same part and applies only what changed**: shapes before your edit are kept as they are, and the kernel rebuilds from the first changed shape on, not the whole part. Edit a size near the end and Run again to see how quick it is. A mistake in the program appears in the list with its line number.
- **Examples.** The **Examples** menu has a **Python samples** group with short commented programs: a plate with a hole, a turned vase, a row of posts made by a loop, a loft, a twisted tower and a text label. Pick one, press Run, then change a number.
- **Open** and **Save** use `.py` for a Sand3D program. The **Sand3D guide** link in the editor opens this page.

Edits you make by hand in the tree (dragging a face, changing a dimension) are not merged back into the program: the next Run applies the program's own changes only.

## What you get

- **A single part** when the program describes one body: the program's variables become variables of the part (so a dimension written with a variable stays an expression), and each shape becomes a feature in the tree. Names given to bodies in the program are kept as body names.
- **An articulated assembly** when the program groups its shapes and joins them with joints: one part per group, placed where the program puts them at rest, each part with its own feature tree.
- **Materials.** `material(shape, kind, color=, roughness=, metallic=, opacity=)` sets the look of the body: its colour, how rough or shiny it is, whether it is metal, and how see-through. Each of Sand3D's 22 kinds (oak, steel, chrome, glossy_plastic, rubber, glass and so on) has its own colour and finish; `glossy_plastic` has a clear coat. The colours are also written into a STEP file when you export one.
- **Hinges.** Each revolute (turning) joint becomes a hinge mate between the two parts, with the joint's range as the limits. Each of the two parts gets a tiny marker pin that carries the hinge; it shows up in the Bodies list as "joint pin", and the import notes say so. The pins are 1 mm bodies and are counted in the mass.
- **Slides.** Each prismatic (sliding) joint becomes a rail: two coincident mates that leave one freedom, along the joint's axis, and a distance mate that is its Motion driver, with the joint's range in mm as its limits. Each of the two parts gets a 1 mm "slider rail" body.
- **Joints inside a part.** A joint keeps its place on the part it was read on (with `local()`, `face()` or `bbox()`), so a caster made with its wheel's joint and then placed on a stand takes the joint along. When a joint moves a piece inside another part (a wheel inside its caster's group), that piece becomes a part of its own, where it stands, and the import notes say so. The exception is a piece inside a part that slides (a hook in a sliding boom): it stays fixed in that part and its joint is not made live, because a hinge hung on a slider does not solve in a motion study yet. The import notes name each joint left fixed this way.
- **snap() and dent().** `snap()` with no direction puts each point on the nearest point of the shapes, as Sand3D does; with `direction=` it goes where the line from the point first meets them, and a point whose line misses is left out. `dent(shape, points, r, depth)` presses a round hollow into the skin at each point: it is cut as a ball at the nearest point of the skin, as deep as asked and as curved as the middle of Sand3D's hollow, all the balls of one call in one cut. Sand3D's hollow fades out softly to nothing at `r`; here it is narrower and has a sharp edge. A later `snap()` onto the shape lands in the hollows.
- **Joints that follow another.** A joint written with `follows=` (the other joint's name, or the part it moves) and `ratio=` keeps its own hinge or slide and is coupled to the joint it follows: two hinges by a gear mate (a negative ratio turns the other way), a hinge and a slide by a rack and pinion mate. You drive the joint at the head of the chain and the others move with it. When a slide leads and hinges follow it, the app drives the first of those hinges (over the slide's range times the ratio) and the slide moves with it: the motion is the same, and the rack and pinion mate carries the slide's name. A slide that follows another slide has no such mate: it keeps its own driver, with the leader's range times the ratio, and the Motion studies move the two together. The relation is also kept on the joint's mate (`follows`, `followRatio`).
- **Motion studies.** The program's joints are stored as Motion studies, so you can press Play in the Motion tab at once: "Move all joints" runs every driven joint over its whole range, and when joints hang off or follow each other there is also one study for each joint that leads. `pose(part, value)` sets the value of that joint's driver and adds a "Posed" study that moves the mechanism there; the parts themselves are built at rest. See [Motion studies](../assemblies/motion.md).

One short notice says what was built, for example "bridge.py: 11 parts, 272 bodies built.", with "A few details are not drawn (see Details)." when some calls were left out. Its **Details** link opens the Python import notes: every call that is not drawn, grouped by kind (for example "bend() is not supported by the kernel: shown straight"), how many times, and the program lines. The notice is amber only when something real is missing: a part that could not be built, or more than 5% of the steps left out. For a big program the rough preview shows first (the Preview chip and the banner say so) and the notice comes when the exact solids are built.

## What is skipped

Anything the app does not understand is left out and counted, and the rest is still built. Left out today:

- shapes and calls the app cannot build yet: for example an extrude up to another shape, a twisted extrude, a closed hollow of a turned or straight shape (`shell` without `open="top"`; a loft can be hollowed closed, and a ball that was split can be hollowed with `open="cut"`);
- shapes the program never joins to the rest: only the last shape made, or the shapes joined, cut or attached to each other, are in the part, and the notice names the others;
- holes and bevels on shapes whose size or direction it cannot work out, and bevels (chamfer or fillet) of edges other than the top, bottom or sides of a plain extruded, turned or lofted shape (see below);
- joints that are not hinges or slides: they are listed in the report and do not move;
- a joint that is not placed on a frame made with `local()`, `bbox()` or `face()`, and the coupling of a joint that follows one the program does not have: the parts are all still built, the joint or the coupling is left out and the report says which;
- a `range()` of more than 100,000 numbers, a `range()` with a step of 0, and loops that run more than 1,000,000 steps in all: that statement is skipped with a plain message instead of freezing the app, and the rest is still built;
- a function that calls itself without end (more than 200 calls deep): the part that calls it is skipped, and the rest of the program still imports. The Python import notes (Details in the notice) list it with its line.

The notice only says that something was left out; the Python import notes list every left-out call with its lines, so open the program beside the result to find what is missing.

## Loft, wire and spline

These build like the other shapes:

- `s3d.loft(name, section, section, ...)` makes one solid through two or more outlines. Each section is a `rect`, `circle`, `ellipse` or `superellipse` outline placed with `s3d.at(outline, z=...)`. With `follow=True` each section is turned square to the line through the sections' middles; a section that faces against the line (a skirt whose sections were all placed facing one way, running back along its far side) keeps its own upright and turns about it. With `loop=True` the loft closes into a ring: it is made as two lofts that meet at two sections and are joined to each other only, so the skin has a crease there. A loft through anything that is not a placed outline is skipped with a reason.
- `superellipse(w, d, n, taper)` with a taper is an egg: narrower by the taper at its +Y side and wider at its -Y side. Its points can be read as `outline.loops[0].pts`.
- An outline minus another that crosses its edge (the slots between a fork's tines) can be extruded: the extrude is cut through by each of them.
- `stroke(curve, t)` is the outline of an open 2D spline or a list of points drawn `t` thick, with square ends.
- `sweep(name, profile, path, scale=k)` along a straight path is a loft from the profile at the start to the profile scaled by `k` at the end. Along a bent path it is skipped with a reason.
- A 3D `spline(points, tangents=(start, end))` is followed through points close along the curve that leaves and arrives along those directions.
- `gear(name, teeth, module, width, bore=)` is a spur gear: involute teeth with a 20 degree pressure angle, drawn through points, extruded, with its bore. There is no backlash.
- `s3d.spline([(x, y, z), ...])` is a smooth path through points in 3D, and `s3d.wire(name, path, diameter)` sweeps a round wire of that diameter along it. A spline with tangents, a closed spline, or a wire with a fillet is skipped with a reason.
- A 2D spline works inside a `poly()` outline, through its points and from its first point to its last.

Example, a vase lofted from a square, a circle and an ellipse:

```python
import sand3d as s3d

s3d.loft("vase",
         s3d.at(s3d.rect(40, 40), z=0),
         s3d.at(s3d.circle(30), z=30),
         s3d.at(s3d.ellipse(50, 20), z=60))
```

As with the other shapes, the kernel can still refuse a part that uses one of these; the import then builds the part again without that verb and says so in the import report.

## Split, shell, fillet and soften

- `split(shape, frame, keep="above")` cuts the shape by the plane of the frame and keeps the side its normal points to (`"above"`), the other side (`"below"`), or both. With `keep="both"` you get the two halves as a group.
- `fillet(shape, r, edges=...)` and `chamfer` work on a box, on any straight extruded shape (a cylinder's rims, a slot), on a turned shape and on a loft. On a turned shape `"top"` and `"bottom"` are the edges at the highest and lowest level of its outline and `"side"` the ones between. On a loft `"bottom"` is the rim of its first section and `"top"` the rim of its last. `soften(shape, r)` rounds every edge.
- `shell(shape, wall, open="top")` or `open="bottom"` of a straight shape (an extrude, a box, a cylinder) is the shape minus its inside, open at that end.
- `transform(shape, mirror="x", x=...)` mirrors the shape across the world plane first, then moves or turns the image.
- `seat(host, part)` cuts the part out of the host where it sits (a drawer's bay, a groove for a glass); the part stays. If the part does not reach the host, the import notes say so.
- `shell(ball, wall, open="cut")` of a ball that was split (round, or stretched by `scale()`) is the ball minus a smaller one inside it, so it opens where it was cut. For a stretched ball the wall is exact along its axes and a little thinner between them.
- `shell(shape, wall)` of a loft through stations hollows it, closed or open at `"top"`, `"bottom"` or both. The hollow is a smaller loft through the same stations, so **the wall is approximate**: it is measured in the planes of the stations, not square to the surface, and is thinner where the skin leans. The import report says so for each such shell.
- Round a loft **before** you cut or split it. A fillet of a loft that was already cut or split is left out, with the reason in the report, because the result would not be a valid solid. The chamfer of a smooth loft's rim is left out for the same kind of reason.
- `at()` after `transform()` sets its values in the frame the shape was placed in, as Sand3D's guide describes it: a wheel turned with `transform(wheel, ry=90)` and then placed with `at(wheel, y=, z=)` goes to that y and z. Earlier it went along its turned axes.

## Torus, ellipse and intersect

A torus, an ellipse and an intersect build like the other shapes:

- `torus(name, ring_diameter, tube_diameter)` makes a ring that sits on the ground plane like the sphere and the cylinder; the tube must be thinner than the ring.
- `ellipse(width, height)` is an outline for `extrude` and the like. A chamfer or fillet of an elliptical rim is skipped, with a reason, because the kernel cannot blend an ellipse edge.
- `intersect(shape, other, ...)` keeps only what the shapes have in common. An intersect with a shape that has other operations on it is skipped with a reason.

The kernel can still refuse a part that uses one of these (a torus joined into other shapes, for example). The import then **builds that part again without the verb** that the kernel could not combine, keeps the verb in the other parts of an assembly, and says so in the import report ("the kernel could not build this part with torus: skipped there"). A program never gets more kernel errors than it had without these verbs. Check the report for what was left out.

A list comprehension counts its steps against the same loop cap as `for` loops, so a huge range, nested or not, stops with a plain message instead of freezing the tab.

### Arcs are in degrees

The angles of `arc()` in an outline are **degrees**. Before 0.8.30 they were read as radians, so arcs in outlines came out wrong. In our check of about 2,000 programs with an arc in an outline, about three in four came out with a different profile, and most of those still built with no error: import such a program again. Library parts converted by the separate hub converter are not affected.

## Nature programs (organic shapes)

The nature programs describe scenes, such as a bamboo footbridge, a castle tree house, a water fountain and a growing rack of potted plants. They use more calls than a CAD part does, and thousands of shapes. Seven such programs were tried, and each opens as an assembly whose parts all build without a kernel error. What you get is close to the program, not the same, and the import report says where it differs.

The four programs named above are Sandflow's own: [Sand3D Nature programs](https://huggingface.co/datasets/Sandflow/sand3d-nature) by Sandflow, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). CivilKit builds them as solids, so what it shows is modified by the import (see the differences below). The programs are not part of CivilKit, and CivilKit is not affiliated with Sandflow.

Built as the program writes them:

- `loft` through `station` sections, `wire` with one diameter or a diameter law, `revolve`, `tube`, `cone`, `torus`, `hull` (the convex solid through its points);
- `shell(shape, wall, open="top")` of a turned or a straight shape, and `offset` of an outline;
- places: `grid`, `ring`, `along`, `Frames`, `jitter`, `vary`, `snap`, `scatter`, `bbox`, `face`, `edge("top")`, `local`, and `at` with `on=`, `scale=` and `anchor=`;
- `branches` (the axes of a shrub, to make wires of) and `tufts` (grass).

Different from the program, each said in the report:

- `displace` and `bend` are not made: the shape is built without them.
- Inside `facets(n)` with n of 12 or fewer, round and smooth shapes (loft sections, cylinders, cones, balls, wires along a curve) are drawn with n flat sides, as Sand3D draws them.
- A blade of `tufts` is a thin three-sided spike with a volume. Sand3D's blades are flat ribbons.
- `lay` moves a piece as a whole onto the surface. It is not draped over it.
- A scale that differs by direction is made for balls, hulls, boxes and lofts through stations. A turned shape stretched by different amounts across its axis is drawn with flat sides around the axis and its outline through points, and the import notes say it is approximate. For other shapes it is skipped.
- A wire through points with sharp corners is built as one straight piece between each two points, with a ball in each corner. `wire(fillet=)` does not round the corners to the radius asked for.
- Random values (`vary`, `jitter`, `scatter`, `noise`, numpy's generators) come from the importer's own generators: the counts and the spreads are the program's, the single values are not Sand3D's.
- A colour given as a function is read once, at the middle of the shape, so the shape has one flat colour.
- The inside of a `shell` of a curved outline follows the outline with short straight pieces.

### Very large programs are built lighter

The view fails on a single mesh of about 2 million triangles. Before it builds anything the importer works out about how many triangles the program will draw. When that is more than 1.5 million it builds the program lighter, one step at a time, until it fits: smooth and round shapes are drawn with fewer flat sides (first 12, then 8, then 6), and very many blades of grass are thinned out. The notice and the first line of the report then start with "made lighter" and give the number before and after.

If the program is still too large after the last step, the report says so. If the view then fails, the notice says how many triangles the program was expected to draw. Make the program lighter (fewer copies, or a smaller count in `facets`) and open it again.

## Check the result

The importer is a reading of the program, not a copy of the program's own geometry, so small differences are possible. Check:

- the key sizes with [Measure and inspect](../analysis/measure.md): overall size and, if the program gives one, the volume;
- the feature tree for what was built, and the program for what the notice says was skipped;
- in an assembly, drive each hinge in the Motion timeline and watch that the right part turns about the right axis.

On a sample of programs, about a quarter differ from the reference by more than 0.2% in volume, mainly because of bevels that were picked differently and features that were skipped. Treat the import as a good starting point, not as a proof that the part is identical.

## Example: a two-link arm

`packages/pycad/samples/two_link_arm.py` is a small program of ours: a rectangular base with a round post, and two links on top, joined by two hinges called "shoulder" and "elbow". Each link is a group with a colour (dark grey base, orange lower link, blue upper link).

Opened, it becomes an assembly of three parts, with two hinge mates and the limits from the program (the shoulder from -20 to 80 degrees, the elbow from -90 to 90). The elbow hangs off the lower link, so the hinges are chained: the app stores a "Move all joints" study and one more study for each hinge.

## Common problems

| Problem | What to do |
|---|---|
| "is a Python file but not a Sand3D program" | The file does not use the program format this app reads. Only programs written with the Sand3D-style calls open. |
| "Could not import ... line N" | The Python at that line uses something outside the supported subset. Simplify that line, or remove it. |
| "a function calls itself without end (more than 200 calls deep): add a condition that stops it" | A function in the program calls itself with no stopping condition. That part is skipped and the rest of the program still imports. The Python import notes (Details in the notice) list it with its line (for example "line 3: a function calls itself without end ..."). Add a condition that stops the recursion. |
| "a function calls itself without end, or the program nests too deeply" | The program nests deeper than the reader can follow. Flatten the nesting. |
| Some parts or holes are missing | Open Details in the notice and compare the listed lines with the program: the unsupported calls above are the usual cause. |
| A joint has no slider in the Motion tab | It follows another joint. Drive that one. |
| Only some of the parts are there | The program's function stopped at a call the app cannot read before it reached `assembly()`. The groups made up to there are shown; the Python import notes (Details in the notice) give the line. |
| A size is a little off | Check the key sizes against the program, as above. |

## Next

- [Importing](import.md) for the other file types.
- [Motion studies](../assemblies/motion.md) to play and edit the hinges.
