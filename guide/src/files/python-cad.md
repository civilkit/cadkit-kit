# Python CAD programs

A Python CAD program is a short text file (`.py`) that describes a part, or a machine made of several parts, as a list of calls such as `extrude`, `hole`, `group` and `joint`. CadKit CAD opens these files and turns them into a normal part or assembly that you can look at and edit.

The app never runs Python. It reads the text with its own parser, works out the numbers and the calls it understands, and builds the result with the kernel. A program cannot do anything on your computer by being opened.

## Sand3D

The program format is the one used by [Sand3D](https://github.com/Sandflow-ai/sand3d), an open collection of more than 120,000 programs that write 3D objects as short Python programs, in six datasets by Sandflow on Hugging Face: CAD parts ([sand3d-cad](https://huggingface.co/datasets/Sandflow/sand3d-cad)), mechanisms ([sand3d-automate](https://huggingface.co/datasets/Sandflow/sand3d-automate)), articulated objects ([sand3d-articraft](https://huggingface.co/datasets/Sandflow/sand3d-articraft)), Objaverse objects ([sand3d-objaverse](https://huggingface.co/datasets/Sandflow/sand3d-objaverse)), SimReady assets ([sand3d-simready](https://huggingface.co/datasets/Sandflow/sand3d-simready)) and nature ([sand3d-nature](https://huggingface.co/datasets/Sandflow/sand3d-nature)). Sand3D's code is Apache-2.0 and its datasets are CC-BY-4.0. Only the idea and the call names are used here; no Sand3D code, datasets or models are copied into CivilKit. See `THIRD_PARTY.md`.

CivilKit's importer is built for the CAD parts and mechanisms. Articulated objects are only partly supported, and the Objaverse, SimReady and nature programs have not been tried.

### A parts library made with it

More than 20,000 parts converted from the CAD set with this importer are published in a separate repository, [civilkit-sand3d-parts](https://github.com/civilkit/civilkit-sand3d-parts), as nine libraries you can add under Catalog > Libraries (**+ Add library**, then paste the address of a library's `library.json`; the repository's README lists all nine addresses). Each part builds without kernel errors in CivilKit, but about one in eight had a feature dropped or approximated, and features the importer cannot build (mirror, spline, loft) are left out, so the parts are not exact copies of the originals. The programs were rewritten by Sandflow from Zero-To-CAD (Apache-2.0), CADFS (CC BY 4.0), AutoMate (CC0) and Articraft Data (CC BY 4.0); each part carries its source credit and licence, and the converted parts are modified versions.

### What you can change afterwards

For a single part, the program's top-level constants appear by name in the Variables tab. Change one and press Enter: the part rebuilds, and every dimension written with that constant follows, including expressions such as `WIDTH / 2 - 8`. Two things do not follow: the number of times a loop runs and numbers written directly in the program (a fillet radius of 2, say) are fixed when the file is opened. In an assembly the part sizes are fixed too; only the hinge angles in the Motion tab move it. There is no re-run: to change those, edit the `.py` file and open it again, which opens a new tab.

## Open a program

Use the same routes as any other file:

1. Choose **Open** in the top bar and pick the `.py` file, or drag the file onto the window.
2. The app checks that the text looks like a Python CAD program. If it is some other Python file, you get the notice "FILE is a Python file but not a CAD program this app can read, so it was not opened", and nothing is opened.
3. The result opens as a new part, named after the file, and the view fits to it.

If a line of the program is not valid in the Python subset the app reads, the import stops with "Could not import FILE" and the line number. If nothing at all can be built, you get that message too.

## What you get

- **A single part** when the program describes one body: the program's variables become variables of the part (so a dimension written with a variable stays an expression), and each shape becomes a feature in the tree. Names given to bodies in the program are kept as body names.
- **An articulated assembly** when the program groups its shapes and joins them with joints: one part per group, placed where the program puts them at rest, each part with its own feature tree.
- **Colours** from the program's materials are applied to the faces.
- **Hinges.** Each revolute (turning) joint becomes a hinge mate between the two parts, with the joint's range as the limits. Each of the two parts gets a tiny marker pin that carries the hinge; it shows up in the Bodies list as "joint pin", and the import notice says so. The pins are 1 mm bodies and are counted in the mass.
- **Motion studies.** The program's hinges are stored as Motion studies, so you can press Play in the Motion tab at once. See [Motion studies](../assemblies/motion.md).

A notice says what happened: "Imported FILE from a Python CAD program: N steps built", with ", M skipped" when something was left out.

## What is skipped

Anything the app does not understand is left out and counted, and the rest is still built. Left out today:

- shapes and calls the app cannot build yet: for example a torus, a spline, a loft, a mirrored copy, an extrude up to another shape, a twisted extrude;
- holes and bevels on shapes whose size or direction it cannot work out, and bevels (chamfer or fillet) of edges other than the top, bottom or sides of a plain extruded shape;
- slide joints and other joints that are not hinges: they are listed in the report as not driven, and do not move in the Motion timeline;
- a joint that follows another joint, or is not placed on a frame made with `local()`;
- a `range()` of more than 100,000 numbers, a `range()` with a step of 0, and loops that run more than 1,000,000 steps in all: that statement is skipped with a plain message instead of freezing the app, and the rest is still built;
- a function that calls itself without end (more than 200 calls deep): the part that calls it is skipped, and the rest of the program still imports. The notice names the first skipped item with its line; the rest are in the import report.

The notice gives the number skipped and the first skipped item, not the whole list (that is in the import report), so open the program beside the result to find what is missing.

## Check the result

The importer is a reading of the program, not a copy of the program's own geometry, so small differences are possible. Check:

- the key sizes with [Measure and inspect](../analysis/measure.md): overall size and, if the program gives one, the volume;
- the feature tree for what was built, and the program for what the notice says was skipped;
- in an assembly, drive each hinge in the Motion timeline and watch that the right part turns about the right axis.

On a sample of programs, about a quarter differ from the reference by more than 0.2% in volume, mainly because of bevels that were picked differently and features that were skipped. Treat the import as a good starting point, not as a proof that the part is identical.

## Example: a two-link arm

`packages/pycad/samples/two_link_arm.py` is a small program of ours: a rectangular base with a round post, and two links on top, joined by two hinges called "shoulder" and "elbow". Each link is a group with a colour (dark grey base, orange lower link, blue upper link).

Opened, it becomes an assembly of three parts, with two hinge mates and the limits from the program (the shoulder from -20 to 80 degrees, the elbow from -90 to 90). The elbow hangs off the lower link, so the hinges are chained: the app stores one Motion study for each hinge instead of one that moves both.

## Common problems

| Problem | What to do |
|---|---|
| "is a Python file but not a CAD program" | The file does not use the program format this app reads. Only programs written with the Sand3D-style calls open. |
| "Could not import ... line N" | The Python at that line uses something outside the supported subset. Simplify that line, or remove it. |
| "a function calls itself without end (more than 200 calls deep): add a condition that stops it" | A function in the program calls itself with no stopping condition. That part is skipped and the rest of the program still imports. The notice after the import gives the number skipped and the first skipped item (for example "First one: line 3: a function calls itself without end ..."); the full list is in the import report. Add a condition that stops the recursion. |
| "a function calls itself without end, or the program nests too deeply" | The program nests deeper than the reader can follow. Flatten the nesting. |
| Some parts or holes are missing | Read the skipped count in the notice and compare with the program: the unsupported calls above are the usual cause. |
| Two hinges do not move together | Chained hinges (one hangs off the other) each get their own study. Play them one at a time. |
| A slide joint does not move | Only hinges are driven in the Motion timeline so far. |
| A size is a little off | Check the key sizes against the program, as above. |

## Next

- [Importing](import.md) for the other file types.
- [Motion studies](../assemblies/motion.md) to play and edit the hinges.
