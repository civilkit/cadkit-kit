# Sketch tools

This chapter describes every tool in the sketch editor: how to draw lines, arcs, circles, rectangles, polygons, ellipses, slots, splines and points; how to trim, extend, fillet, chamfer, mirror, offset, pattern, move, copy, rotate and scale; how to project edges of the part into the sketch; and how to mark geometry as construction. Dimensions and constraints are in [Constraints and dimensions](constraints.md).

![The Draw group of the sketch ribbon with the Rectangle flyout open, listing the tool names and their keys.](../img/sketch-tools-palette.png)

## Choosing a tool

All tools are on the **Editing** tab of the ribbon while a sketch is open, in the groups **Draw**, **Dimension**, **Constrain**, **Modify** and **Reference**. **Select** and **Finish** stay pinned at the left end while the other groups scroll between them, and the scroll arrows sit beside the tools rather than over them. They are also in command search while you sketch.

- Several tools share one button. The button shows the tool you used last. A small arrow, a long press or a right click opens the family with names and keys.
- Some tools have a single key. Press it while the pointer is over the viewport.
- **Select** (in the **Select** group) returns to selecting and dragging. `Esc` also goes there when no shape is in progress.
- A tool stays active after it finishes a shape, so you can draw the next one. Click **Select** or press `Esc` when you are done.

| Key | Tool or command | Key | Tool or command |
| --- | --- | --- | --- |
| `L` | **Line** | `D` | **Dimension** |
| `R` | **Rectangle** | `H` | **Horizontal** |
| `C` | **Circle** | `V` | **Vertical** |
| `A` | **3-point arc** | `T` | **Trim** |
| `Q` | **Text** | `E` | **Extend** |
| `O` | **Offset** | `X` | **Construction** |
| `P` | **Project edges** | `N` | **Look normal** |

## Typing values while you draw

Most tools show small fields beside the pointer while you draw, labelled with short names such as `len`, `ang`, `w`, `h`, `rad`, `dia`. Each tool's fields are listed in its entry below, in the order `Tab` visits them: Line `len`, `ang`; Rectangle and Centre rectangle `w`, `h`; Rounded rectangle `w`, `h`, `corner`; Circle `rad`, `dia` (either one ends the circle); Ellipse `major`, `ang`, then `minor`; Slot `len`, `ang`, then `w`. Type digits (or `.` or `-`) and the first field takes them; letters are not typed into fields, and with no field on screen `D` switches to the Dimension tool. Press `Tab` to lock the value as a driving dimension and move to the next field, or `Enter` to lock it. A value you type but do not lock only previews. `Esc` clears typed values first, then the shape. A field also accepts an expression or a variable name, such as `=width/2`.

**A first point.** While Circle, Line, Point, Rectangle, Centre rectangle, Centre arc or Ellipse waits for its first point, type a digit, a minus sign or a point to open a position box and type `x,y`. The point is dimensioned from the origin; an expression or a variable name typed there stays linked to the variable.

The setting **Values beside the pointer** chooses whether the fields show dimensions only (the default), dimensions and positions, or nothing. See [Units and settings](../getting-started/settings.md).

In a field that holds a plain number, **ArrowUp** and **ArrowDown** change it by 1 (**Shift** by 10, **Alt** by 0.1) and the preview follows. A formula or a variable name in the field is left alone. The length, angle and radius boxes widen as you type a formula such as `=width*2+wall` so it stays readable.

## Snaps and inferred constraints

As you move the pointer, CivilKit CAD snaps to existing points and curves and shows a marker and a name: **endpoint**, **centre**, **origin**, **midpoint**, **quadrant**, **intersection**, **perpendicular**, **tangent**, **on curve**, **extension**, **aligned** and **grid**. The same markers appear for model geometry: **model endpoint**, **model midpoint**, **model centre**, **model quadrant**, **model crossing**, **mid-extent**, **body centre** and **mid of extrusion**.

- Move the pointer near the middle of an existing line and a dotted guide shows from it; with two midpoints the pointer lands where their guides cross. The **Midpoints** switch in the Snaps menu turns this off.
- Move the pointer along the straight-on continuation of a line past its end, or along the tangent continuation of an arc past its end, and it snaps to that **extension**: a dashed guide runs from the end to the pointer and a box-and-plus marker shows the spot. With **Add constraints from snaps** and **Auto-constrain from guides** on, a point placed on a line's extension is made to lie on that line.
- Hold `Alt` while you click to turn snapping off for that click.
- With **Infer constraints while drawing** on (the default), the tools add horizontal, vertical, coincident and tangent constraints as you draw. Hold `Shift` at a click to turn that off for the click. A snap to a guide places only the point, unless **Add constraints from snaps** and **Auto-constrain from guides** are on.
- Hold `Shift` while you click a model snap to attach the point to the model: a fixed reference point is added there and your point is made coincident with it.
- The **Snaps** menu in the **Status** group switches each snap kind on or off.

## Draw

| Tool | How to use it |
| --- | --- |
| <a id="tool-line"></a>**Line** (`L`) | Click to start, click for each next end. The chain continues from the last end. Click the first point again to close the outline. Horizontal and vertical are inferred within 2 degrees. Type `len` and `ang` for an exact segment: `Enter` after the length keeps it and leaves the angle to the pointer, `Tab` moves on to the angle box. On a chained line the angle is the turn from the previous line (0 continues straight on, a left turn is positive); the first line of a chain is measured from the x axis, and `T` switches to absolute angles. Press `M` or `A` to continue with a tangent arc, and `L` or `M` to return to lines; with **Line to tangent arc** set to **Rest the pointer on the end** (the default), resting the pointer on the end of the chain switches too. |
| <a id="tool-centerline"></a>**Centreline** | Two clicks make a construction line. It is never extruded. Use it as the axis of a revolve. |
| <a id="tool-arc-three-point"></a>**3-point arc** (`A`) | Click one end, then the other end, then move the pointer to pull the arc out between them and click to place it; the arc passes through the pointer. Collinear points are refused. |
| <a id="tool-arc-centre"></a>**Centre arc** | Click the centre, the start (this sets the radius), then the end. The shorter way round is drawn unless the pointer goes past half a turn. |
| <a id="tool-arc-tangent"></a>**Tangent arc** | Click the free end of a line or arc, then click where the arc should end. It is made tangent to that curve. To set the radius, type it in the `rad` field and press `Enter`: the arc bends to the side the pointer is on, ends in the pointer's direction and keeps the radius as a dimension. `Esc` clears a typed radius before it ends the tool. |
| <a id="tool-circle"></a>**Circle** (`C`) | Click the centre, then click for the radius. Type `rad` or `dia` to set it exactly. |
| <a id="tool-ellipse"></a>**Ellipse** | Click the centre, click the end of the major axis, then click (or type) the minor radius. |
| <a id="tool-rectangle"></a>**Rectangle** (`R`) | Click one corner, then the opposite corner. Type `w` and `h`. The four sides are kept horizontal and vertical. Hold `Alt` for a square: both sides take the longer pointer offset, and a typed side sets the other too. |
| <a id="tool-rounded-rectangle"></a>**Rounded rectangle** | Click a corner, then the opposite one, like Rectangle. The four corners are rounded; the field `corner` is the radius (it stays for the next one, and is held to just under half the shorter side unless you type it). A typed radius becomes a driving dimension on each corner arc. |
| <a id="tool-center-rectangle"></a>**Centre rectangle** | Click the centre, then a corner. The rectangle is symmetric about the centre. Hold `Alt` for a square about the centre. |
| <a id="tool-slot"></a>**Slot** | Click the first centre, the second centre, then set the width with the pointer or by typing. The result is two lines and two arcs, kept tangent, with equal end radii and the width held as a dimension, so constraining one side horizontal or vertical moves the centres and never changes the end radii. |
| <a id="tool-arc-slot"></a>**Arc slot** | A curved slot, in the Slot button's flyout. Click the arc centre, click the start point (it sets the radius and the start angle; `len` and `ang` fields), click the end of the arc (the `sweep` field; the arc follows the pointer round, either way), then set the width with the pointer or by typing (`w`). The result is two concentric arcs joined by two half-round ends, all kept tangent. A typed radius and width are held as dimensions. To change the slot later, click one of its arcs in the sketch: the fields **rad** (radius of the centre arc), **ang** (start angle), **sweep** and **w** (width) appear, and typing a value and pressing Enter reshapes the whole slot, keeping it tangent. |
| <a id="tool-polygon"></a>**Polygon** | Click the centre, then a second point: its distance is the radius and its direction the rotation. The default is 6 sides. Press `+` to add a side. The fields, in order, are `radius` (or `apothem`), `ang` and `sides`: type digits for the first and press `Tab` to lock it and move on, and so reach `sides`. Press `M` to switch between a polygon whose corners touch the circle (**radius**) and one whose sides touch it (**apothem**). The sides are kept equal. |
| <a id="tool-spline-add"></a>**Add spline point** | Click a spline where it should get one more point. The new point lies on the curve between its two neighbours, and you can drag it to bend that part. The spline is fitted through all its points again, so it can shift slightly. |
| <a id="tool-spline"></a>**Spline** | A smooth curve through the points you click. Press `Enter` or click the last point again to finish. Click the first point to close the curve. `Esc` cancels. |
| <a id="tool-cvspline"></a>**Control-point spline** | A curve shaped by control points; it passes through the first and last only. Same keys as the spline. The degree is 3; it cannot be changed in the interface. |
| <a id="tool-bridge"></a>**Bridge curve** | Click a free end of one curve, then a free end of another. A smooth spline joins them. Press `1` for tangent continuity (the default) or `2` for curvature continuity. |
| <a id="tool-equation"></a>**Equation curve** | Click where the curve starts, then type formulas `x(t)` and `y(t)` in its panel. See [Equation curves](equation-curves.md). |
| <a id="tool-point"></a>**Point** | Each click adds a point. Points mark where **Hole** will drill. |
| <a id="tool-text"></a>**Text** (`Q`) | Click where the text goes. See [Text](text.md). |

## Select and edit by hand

With the **Select** tool:

- Click a line, arc, circle or point to select it. `Shift`-click or `Ctrl`-click adds to the selection.
- Drag on empty space to draw a box. Drag **right** for a **window** box that picks what is fully inside; drag **left** for a **crossing** box that picks what the box touches.
- `Ctrl+A` selects everything; `Delete` or `Backspace` removes the selection; `Esc` clears it.
- Drag a point to move it. If the sketch is fully defined, CivilKit CAD says so and does not move it: remove a constraint first. If the move would break a constraint, it says "This move conflicts with the constraints".
- With one item selected, type a digit to start editing its size.

## Modify

| Tool | How to use it |
| --- | --- |
| <a id="tool-trim"></a>**Trim** (`T`) | Click a part of a line, arc or circle. It is removed back to the nearest crossings with other curves. A part with no crossings is deleted. A circle needs two crossings. Hover shows what will go. Splines and ellipses are not trimmed. Tick **Include axes** (the box that appears while Trim is active) and the sketch's X and Y axes cut too: a line that crosses an axis can be trimmed back to it, which is how a half profile for a revolve is made. The first cut on an axis adds a construction line on that axis (fixed, never extruded) and binds the new end to it; a cut through the origin uses the origin. The box is off by default and remembered. Break does not use the axes. |
| <a id="tool-extend"></a>**Extend** (`E`) | Click a line or arc near the end you want to lengthen. It runs on to the first curve it meets. A circle cannot be extended. |
| <a id="tool-split"></a>**Split entity** | Click a place on a line, arc, circle or fit spline. It is broken there into two pieces that share one new point, so an outline through it stays closed and still extrudes. Picking an end of the curve is refused. Control-point splines and ellipses cannot be split. Constraints that cannot carry over to both pieces are dropped, and the status line names them. |
| <a id="tool-break"></a>**Break** | Click a line, arc or circle. It is split at every place another line, arc or circle crosses it, in one step, so each stretch between crossings is its own curve. Hover shows the crossings. A crossing at an end is skipped, and a curve nothing crosses is refused. Constraints carry over as for Split entity. Splines and ellipses are not broken. |
| <a id="tool-close-gaps"></a>**Close gaps** | Click anywhere (or press `Enter`). Loose ends that nearly meet, within 0.5 mm, are joined into one point with a coincident constraint. A chain that still has two loose ends is closed with one line between them: click on the chain to close that one, or on empty space when only one chain is open. The pointer shows the gap as a line first, and the status line says how many ends it joined and how many chains it closed. It is the same step as Join loose ends and Close with a line in the Extrude panel. |
| <a id="tool-fillet"></a>**Fillet** | Click two lines that meet at a corner (or click the corner), then type or accept a radius to replace the corner with a tangent arc. A radius you type before picking is applied as soon as you pick the corner and is kept as a dimension. |
| <a id="tool-chamfer"></a>**Chamfer** | The same picks as the fillet. The distance is the length cut from the corner along both lines. |
| <a id="tool-offset"></a>**Offset** (`O`) | Click a line, arc, circle or spline. For lines and arcs, the whole connected chain is selected. Move the pointer to the side you want. The pointer's distance is the offset distance, or type digits for the single field, `dist`, and press `Enter` to apply it. `F` flips the side. Click to place. See [Offsets and references](offset-reference.md). |
| <a id="tool-mirror"></a>**Mirror** | Click the entities to mirror (click again to unselect), press `Enter` (or the Next button), then click a construction line as the mirror line, or press `X` or `Y` to mirror about an origin axis. The other half is tied to the first by symmetric constraints. The source geometry stays. |
| <a id="tool-pattern-linear"></a>**Linear pattern** | Select entities, press `Enter`. A panel opens with the same groups as the Linear pattern feature: see [Patterns](#patterns) below. |
| <a id="tool-pattern-circular"></a>**Circular pattern** | Select entities, press `Enter`, click the centre. A panel opens with the count and the angle: see [Patterns](#patterns) below. |
| <a id="tool-move"></a><a id="tool-copy"></a><a id="tool-rotate"></a><a id="tool-scale"></a>**Move**, **Copy**, **Rotate**, **Scale** | Select entities first (or click them in the tool), press `Enter`, click a base point (the centre for **Rotate**), then move the pointer and click, or type the values. The fields, in order, are `dx`, `dy` and `copies` for Copy; `dx` and `dy` for Move; `ang` and `copies` for Rotate; `factor` and `copies` for Scale. Type digits for the first field and press `Tab` to lock it and move on. Copy, Rotate and Scale take a number of copies (at most 99); with 0 copies, Rotate and Scale change the selected geometry in place. |

### Patterns

The **Linear pattern** makes a grid of copies, in columns and rows. Pick the shapes (click them, or select them first), press `Enter`, and the pattern panel opens, with a live preview of every copy on the canvas.

- **Direction 1 (columns)**: `Count` (the number of instances, the first one included), `Angle` (typed, or press `Pick a line` and click a line of the sketch to take its direction; horizontal until you set it), and the distance. `Spacing` is the distance between neighbours; switch to `Total length` to give the distance from the first copy to the last (the spacing follows the count).
- **Direction 2 (rows)**: the same group. Its count starts at 1, which means no rows; raise it to make rows. Its angle starts at 90 degrees to direction 1. Spacing and total length work as above.
- `Enter` or **OK** makes the pattern. `Esc` first clears what you typed, then goes back a step; **Cancel** leaves the tool.

The shortcut still works: before you move onto the panel, the pointer sets direction 1 (where it sits is where the second copy goes) and a click on the canvas makes the pattern. Digits typed go into the fields next to the pointer: `count`, `space` and `ang` of direction 1.

The result is real geometry with these constraints:

- Each step along direction 1 is a driving dimension (a horizontal and vertical distance from the previous copy; a horizontal or vertical constraint instead when one of them is 0).
- With rows, direction 2 adds ONE dimension, the step from the first copy to the first copy of row 2. Every other copy in the rows repeats that step again from the copy below it, as a dashed construction line kept parallel and equal to the first step. Editing a spacing dimension (double-click it) moves every copy that depends on it; no other dimension is added.
- A count cannot be changed afterwards: delete the copies and make the pattern again. The pattern is also not linked to the shape you started from.
- At most 99 in one direction and 200 copies in all. The two directions must not be parallel.

The **Circular pattern** panel has the `Count` (the first one included), the angle and an `Angle type`: `Step angle` (the angle between neighbours, negative for clockwise) or `Total angle` (the turn from the first copy to the last; 360 spreads the copies right round). The step angle is a driving dimension between construction lines from the centre.

### What the edit tools do to constraints

- **Trim** and **Extend** bind the new end to the curve it stops at. A length dimension or equal constraint on a trimmed line is dropped, because its length changed. Horizontal, vertical, parallel and perpendicular constraints stay.
- **Fillet** and **Chamfer** replace the corner point; a dimension or coincident constraint on that point goes with it. The fillet arc is tangent to both lines.
- **Delete** on a shape also removes what only existed for it: deleting a circle takes its centre point and the dimensions on that point with it.
- **Offset** keeps the copy parametric: each copied line gets a parallel constraint and a distance dimension; each copied arc or circle shares the centre of its source and keeps a radius difference.
- **Mirror** ties each copied point to its source with a symmetric constraint, and the radius of a copied circle to the source radius.
- **Patterns** write the spacings or the step angle as visible dimensions. The copies follow those, not later changes to the shape of the source.
- **Move**, **Rotate** and **Scale** re-measure dimensions that mention what changed. A fixed point cannot be moved. Relations to geometry that did not move are kept, so the solver can pull the shape back; if it refuses, press `Ctrl+Z`.

## Reference

| Tool | How to use it |
| --- | --- |
| <a id="tool-project"></a>**Project edges** (`P`) | Hover an edge of the part to preview its projection onto the sketch plane and click to project it. Press `Enter` to project the edges and faces you selected before opening the sketch. The result is fixed reference geometry, drawn dashed, that is not extruded. |
| <a id="tool-construction"></a>**Construction** (`X`) | Click a line, arc, circle, ellipse or spline to switch it between normal and construction. `Shift`-click switches the whole connected chain. |

The **Construction** button in the **Reference** group is a mode: while it is on, new geometry is drawn as construction (dashed, not extruded). With geometry selected, **Make construction** switches the selection between normal and construction. Points cannot be construction.

**Project edges** is a snapshot. If the part changes later, the projected geometry does not follow it. Edges that are square-on to the plane project to nothing and are skipped, and a tilted circle becomes a spline.

## Importing a drawing

While a sketch is open, the **Import** group of the ribbon has **Import DXF** and **Import SVG**. **Import DXF into sketch** (also in command search) adds the lines, arcs, circles, polylines and splines of an ASCII DXF file to the current sketch. **New sketch from DXF** makes a new sketch from a file. Binary DXF is not supported. **Import SVG into sketch** and **New sketch from SVG** do the same for an SVG drawing: paths (curves become splines, circular arcs stay arcs), rectangles, circles, ellipses, lines and polygons, with the file's size in millimetres, centimetres or inches. See [Importing](../files/import.md).

## An image to trace

**Image** (in the Import group of the sketch tab) puts a photo or a scanned drawing (PNG, JPEG, WebP or GIF, up to 6 MB) on the plane of the open sketch, so you can trace it with the sketch tools. It starts 100 mm wide, centred on the origin, half see-through, under the grid and your lines. A sketch has one image; **Replace** in the panel swaps it.

The **Image to trace** panel sets the **Width** (the height follows the picture), the **Centre X** and **Centre Y** and the **Turn** in degrees; type a number and press Enter or leave the field, each change one undo step. **Opacity** runs from 5 to 100 percent, **Show the image** hides it without removing it, and **Lock it in place** keeps the fields and Calibrate from changing it.

**Calibrate** gives the picture its true size. Click two points of the image that you know the real distance between (the two ends of a ruler, the edges of a part you measured), type that distance, and the image is scaled so the points are exactly that far apart, with the first point staying where it is. Calibrate works in a sketch on the image's plane and in the 3D view: there the two clicks land on the image's plane. Click the **Image** button again to bring the panel back after closing it.

### An image on a plane, outside a sketch

Right-click **Front Plane**, **Top Plane** or **Right Plane** in the tree and choose **Add image on this plane…** to put an image on the plane without starting a sketch. Its panel then has a **Plane** list to move it to another of the three planes.

The panel opens in the same place as the other editors. **Centre** puts the image's centre on the origin of its plane, and **Sit on ground** moves it so its lower edge is on the plane's horizontal axis (Y = 0). While it is open and the image is not locked, drag the image in the view to move it, in the 3D view or in a sketch on its plane. **Show in 3D view** keeps the image visible in the 3D view on its plane; untick it to see the image only in its sketch.

Each image has a row near the top of the tree, under the material row: the eye hides and shows it, a click or the pencil opens its panel, and right-click gives **Edit image**, **Hide image** (or **Show image**), **Replace image…** and **Delete image**.

The image is kept in the part file. It is not part of the model and is not exported or printed; cancelling a new sketch removes an image that was added in it.

## 3D sketch tools

A 3D sketch is a separate tool: it is not one of the flat sketch tools above. It draws lines, arcs and splines whose points have three coordinates, for use as a sweep path. See [3D sketches](sketch-3d.md) and, for a first walk-through, [Introduction to 3D sketching](intro-3d-sketching.md).

## Next

- [Constraints and dimensions](constraints.md)
- [Offsets and references](offset-reference.md)
- [Text](text.md)
- [When a sketch will not solve](troubleshooting.md)
