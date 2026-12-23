# Measure and inspect

This chapter covers the tools that look at a part without changing it: mass properties, measuring distances and angles, section views, interference between bodies, and surface analysis. None of them edits the document, and every result is a read-only query of the part as it is on screen.

## Where the tools are

The **Evaluate** ribbon tab has them. Mass properties, Measure, Interference check, Intersection check and Section view open the **Inspect** tab of the bottom drawer, which holds one card for each. You can also open the drawer with the backslash key (**\\**) and choose Inspect, or find any of them in the command search (press **F**).

| Tool | Command | Key |
|---|---|---|
| Measure | Measure | M |
| Mass properties | Mass properties | |
| Section view | Section view | |
| Interference check | Interference check | |
| Intersection check | Check intersection | |
| Zebra stripes | Zebra stripes | Alt+Z |
| Gaussian curvature, Mean curvature | the same names | |
| Draft analysis | Draft analysis | Alt+D |
| Curvature comb | Curvature comb | Alt+C |

The commands need a solid on screen; Measure also works on a part that only holds a shown reference mesh (see [Measuring on a reference mesh](#measuring-on-a-reference-mesh)). There is no separate probe tool: to read a position, pick a corner with Measure. The size of what you have selected appears in a small card in the corner of the view (a lone corner has a position, not a size, so it shows no card): see [The quick readout](#the-quick-readout).

![The Inspect tab of the drawer under a part, showing the Mass properties card and the result of measuring the distance between two corners.](../img/inspect-drawer.png)

## Mass properties

Open the Inspect tab and the mass card computes at once, or press **Compute**. It shows:

- Volume (mm³), surface area (mm²) and mass,
- the centre of mass, the bounding box and its size,
- the principal moments of inertia (g·mm²).

Mass depends on the **Density** field (g/cm³). It starts from the part's material (steel is 7.85, aluminium 2.70 and so on). A note under the field says which material it took the density from. If the part has no material, or one whose density is not known, the field starts at 1 and the note asks you to set a density. You can type any value, and the mass and moments follow at once. To change the material itself see [Materials and appearance](../assemblies/appearance.md).

**Settings > General > Mass display** chooses how a mass is shown: automatic (grams below one kilogram, kilograms above), grams, kilograms, pounds or ounces, with 3 to 6 significant digits. It applies wherever a mass appears (this card, the material editor, the bill of materials and drawing tables). The values are the same; only the unit and the digits change, and it is kept on this device.

A part made of several solid bodies lists volume and mass per body in a table. Surface bodies have no volume; they are left out of the mass, and a note says so.

Once you have a result it stays current: after an edit the card shows "Out of date: the part changed." and recomputes. **Copy** puts the numbers on the clipboard as tab-separated lines for pasting into a spreadsheet.

## Measure

1. Press **M**, or choose **Start measuring** in the Measure card. The drawer opens on the Inspect tab.
2. Pick one or two items in the model. The usual selection modes work: **Q** for faces, **E** for edges, **V** for corners.
3. Read the result in the card. A red leader with the value is drawn in the view too.

Picks add up instead of replacing each other. A third pick keeps the last two. **Clear picks** empties the list, and **Copy** puts the results on the clipboard. **M** again, or **Stop measuring**, ends the tool.

| You pick | You get |
|---|---|
| A corner | Its position |
| An edge | Length. A circular edge also gives radius, diameter and centre. |
| A face | Area and surface kind. A cylinder, cone, sphere or torus also gives radius, diameter and centre. |
| Two corners | Minimum distance and the offset along each axis |
| A corner and an edge | Minimum distance |
| A corner and a face | Minimum distance, and the distance along the normal for a flat face |
| Two edges | Minimum distance. Two straight edges also give the angle (0 to 90 degrees); two circles give the centre distance. |
| A face with a face or an edge | Minimum distance, normal distance and the angle between them, from the exact surface |

Distances that involve corners and edges are taken from the lines drawn on screen, so on a curved edge they are as fine as the display. Anything with a face uses the exact surface. If a pair cannot be measured the card says "No measurement for this pair."

### Measuring on a reference mesh

While Measure is on, a click on a shown [reference mesh](../files/import.md#mesh-files-stl-obj-glb-and-3mf-a-model-to-sketch-on) (an imported STL, OBJ, GLB, 3MF or SketchUp mesh) picks the point where the click meets its triangles, in any selection mode. The mesh must be in front of the part there, or the part must not be under the pointer; otherwise the part is picked as usual. The card lists it as **Point on mesh** with the mesh's name and position, and the selection list as a point on a mesh.

A point on a mesh is measured like a corner: two points (on one mesh, on two meshes, or one on a mesh and a corner of the part) give the minimum distance and the offset along each axis; a point and an edge give the distance to the edge; a point and a face of the part give the distance to the face's triangles and, for a flat face, along its normal. Values are in millimetres. The card says that the point lies on the mesh's triangles, not on an exact surface, so the result is only as exact as the mesh. Hidden meshes are not picked, and the points leave the selection when Measure ends (no other command uses them).

## The quick readout

A small card in the corner of the view shows the size of the selection as you make it. It needs no tool and no drawer: pick something with the usual selection modes and the card is there. It shows only the value lines, with no visible heading.

| You pick | The card shows |
|---|---|
| One straight edge | Length |
| One circular edge | Diameter, radius and circumference. A curved edge shows its length instead |
| One face | Area. A round face also gives its radius and diameter |
| Two items | The minimum distance between them, and the angle when there is one (two straight edges or two circular edges; two corners give the distance alone) |
| Three or more | How many items are selected |

The numbers are in the units of the rest of the app (millimetres and degrees) and follow the selection as you add and remove picks. On a phone or a tablet the card sits at the top left of the view instead of the bottom right.

It is hidden while a sketch is open and while the Measure tool is running: Measure draws its own leader with the value in the view, and its card in the drawer holds the full result.

### Common problems

| Symptom | Fix |
|---|---|
| The card is not there | Nothing is selected, a sketch is open, or Measure is running. Pick something with Measure stopped |
| The card and the selection list overlap | They share the bottom-right corner, and the card is drawn over the list. Collapse the list with its arrow button |
| It shows a count instead of a size | It gives sizes for one or two items; with three or more it shows the selection summary: the count with the total area or length, for example "3 edges, 60 mm" |
| A curved edge shows no diameter | A curve that is not a circle has no diameter: the card shows its length |

## Section view

A section cuts the part open so you can see inside. It is a view only: it does not change the model, and Measure, Mass properties and exports do not use it.

1. In the Section card choose **Front**, **Top** or **Right**. The plane starts through the middle of the part. To cut on a face, select one flat face first and choose **Selected face**; the plane starts on that face. If you have not selected a flat face you get a notice.
2. Drag the **Offset** slider, or type a number in millimetres, to move the plane along its normal.
3. Tick **Flip side** to keep the other half.
4. Choose **Off** to remove the cut. The **Section view** command on the ribbon turns the last section on or off.

The cut face is filled so the section looks solid. Selection, hover colours and design-issue colours are not clipped. The section stays while you rebuild the part or switch drawer tabs.

## Interference check

Interference finds bodies of one part that share volume. Press **Check** in the Interference card. If the part has only one solid, the card says "Needs two or more solid bodies". Otherwise it lists each pair that overlaps with the shared volume, or says "No interference between N bodies". Click a pair to select the faces involved and frame them. The result goes out of date when the part changes, and you must press **Check** again.

For components in an assembly, the Assembly tab has its own **Interference check** that names the pairs by component. See [Assemblies and mates](../assemblies/assemblies.md). Note that bodies made by overlapping features in one part are merged by the kernel, so this check mainly finds overlaps between separate bodies you have kept apart.

An overlap that is meant, such as a press fit, can be marked with **Intended**. It is then listed apart under **Intended overlaps** and no longer counted as a clash. **Count again** takes the mark off. The mark is saved with the part, and the pair counts again if its overlap grows by more than 5%.

## Intersection check

The Intersection check proves where faces meet. Where two faces cross, the kernel traces the curve of intersection; the check then tests every span of that curve and says whether it is proved to lie on one arc of the true intersection. Choose **Evaluate > Measure > Intersect** (or **Check intersection** in command search) and press **Check** in the Intersection check card. Nothing in the part changes.

With no face selected the check covers the whole part against itself. Select faces first to check only those against the rest of the part; this is also what to do when the card says there are too many face pairs (at most 400 at a time). The card shows the number of face pairs, the intersection curves and the spans proved. Curves that are exact (lines, circles, ellipses) need no proof and are only counted. A span that could not be proved is listed with its reason: a tangent contact or pole, branches too close together, or a surface kind with no proof yet. Click a row to select the two faces and frame them. An unproved span is not an error: it only means no guarantee could be given there. The result goes out of date when the part changes, and you must press **Check** again.

## Surface analysis

These tools colour the model to show how smooth the surfaces are. Turn one on in the **Surface analysis** group of the Evaluate tab, or in the **Analysis** section of the Display menu, which also has the settings. A colour legend appears over the view.

| Mode | What it shows |
|---|---|
| Zebra stripes | Stripes reflected in the surface. A break in a stripe is a break in tangency; a kink in a stripe is a break in curvature. A Stripe density slider changes the spacing. |
| Gaussian curvature | Red for dome-like, blue for saddle-like, white for flat or rolled areas. |
| Mean curvature | Red where the surface bulges out, blue where it dips in. |
| Draft analysis | Faces coloured by the angle to a pull direction (X, Y or Z) with a Least draft setting in degrees: green has draft, red has none, blue faces the other way. |
| Curvature comb | Teeth along edges and sketch curves as long as the curvature there. Smooth teeth mean a smooth curve. A Comb size slider scales it. |

Analysis colours opaque bodies only. For manufacturing checks that report numbers instead of colours, see [Design checks](design-checks.md).

## Limits

- Everything is in millimetres, grams and g/cm³. There is no unit switch.
- Mass uses one density for the whole part. A part has one material; per-body materials are not available.
- A pair of corners and edges is measured on the display lines, not the exact geometry.
- A view-only import (see [Importing](../files/import.md)) is only drawn in the viewport. The inspect tools test for a solid built from the part's features, so they should treat a part holding only an import as having no solid. This comes from reading the code, not from running it.

## Next

- [Checks and diagnostics](checks.md)
- [Design checks](design-checks.md)
- [Assemblies and mates](../assemblies/assemblies.md)
- [Selecting things](../getting-started/selection.md)
