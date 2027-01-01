# Fillets, chamfers, shells and drafts

These features change a body that already exists. Fillet rounds edges, Chamfer bevels them, Shell hollows the body, and Draft tilts faces so a part can leave a mould. Select edges or faces on the model and run the command, or run Fillet, Chamfer or Shell with nothing selected and pick them in the panel that opens.

## Selecting what to change

Pick modes decide what a click selects. The Select tab and the keys switch them: **Face** (Q), **Edge** (E), **Corner** (V), **Body** (B). The mode named **Auto** picks whatever is nearest the pointer. See [Selecting things](../getting-started/selection.md).

- **Fillet and Chamfer** accept selected edges, selected corners, or two or more selected faces.
  - Edges: each selected edge is rounded.
  - A corner: every edge that ends at the corner is rounded, so rounding a cube corner rounds its three edges.
  - Two or more faces: every edge that two of the selected faces share is rounded. For two faces that is their common edges, including every arc of a ring that is split into arcs. If the faces share no edge, the command says "These faces do not share an edge" and adds nothing.
- **Shell** needs one or more selected **faces**: the faces that are left open.
- **Draft** needs one or more selected **faces**: the faces to tilt.

A command that cannot run is greyed, and its tooltip says why. The messages include "Select edges, or two or more faces, to round", "Select a second face (or select edges) to round", "Switch to edge selection to round edges" and "Select one or more faces to leave open".

Each command is also in the canvas right-click menu: right-click an edge or corner for Fillet and Chamfer, and a face for Fillet, Chamfer, Shell and more.

## Fillet

A fillet rounds the sharp edge between two faces with a smooth arc.

1. Select the edges (or faces) as above.
2. Choose **Home > Modify > Fillet** (Shift+F). **Chamfer** (Shift+B) shares the same button and is in its list: click the small triangle on the button.
3. The Editor opens with a small radius, so the first preview shows only a slight rounding. Type the radius you want, then confirm with the tick or Enter.

![A plate with three edges around its top corner selected and the Fillet editor open showing Variable radius, Radius, Profile and Follow tangent edges.](../img/fillet-editor.png)

A new fillet starts with a small radius: about 5% of the smallest dimension of the body, rounded to a tidy value (a 40 x 25 x 10 mm body gives 0.5 mm). Change it to the size you need. A new chamfer starts with the same small distance.

| Option | What it does | Default |
|---|---|---|
| Edges | The list of edges. Use selection fills it from the model and keeps following the selection until you click Done. | The selected edges |
| Radius | Constant radius in mm. For the Chordal profile it is labelled Chord width. | About 5% of the smallest dimension |
| Full round | Rolls a ball tangent to three planar faces between the two sides and removes the centre face. | Off |
| Variable radius | Gives each edge a Start radius and an End radius that blend along it. The start is the end of the edge nearer where you picked it. These two fields take plain numbers, not expressions. | Off |
| Radius points | With Variable radius on: **Add a radius point** puts a radius at a position along each edge (0 is the start end, 1 the far end), between the two end radii. The radius follows them in order. | None |
| Radius runs | With Variable radius on: **Straight between the radii**, or **Smooth (no change at the ends)**, which eases in and out so the radius does not change abruptly where the fillet starts and ends. | Straight |
| Keep the far edge when the radius is too big | For one straight edge beside a flat step or wall. Past the **Largest smooth radius** shown above the box, the round stops at the far edge of the neighbouring face instead of running past it. Offered only where it applies; not with several edges. | Off |
| Two distances | Gives each face its own setback: **Distance on the first face** and **Distance on the second face**. The section is an ellipse (equal distances give the ordinary round). It works on straight edges between two flat faces; for other edges the box is greyed out with the reason, and a part that cannot be built is refused. Not combined with Variable radius or Full round. | Off |
| Profile | The cross-section of the round (see below). | Circular |
| Conic ratio (0 to 1) | Fullness of a conic round. Shown for Conic. | 0.5 |
| Shape (0.1 to 1) | Shape of a curvature-continuous round. Shown for Curvature continuous (G2). | 0.5 |
| Follow tangent edges | Also rounds the edges that continue the selected ones smoothly. | On |

**Profiles.**

- **Circular** is the usual round, a circular arc.
- **Conic** is flatter or fuller than a circle, controlled by the Conic ratio.
- **Chordal** is sized by the width of the chord rather than the radius.
- **Curvature continuous (G2)** blends into both faces without a visible change in curvature, controlled by Shape.

**Follow tangent edges.** With it on, selecting one edge of a rounded outline rounds the whole outline: edges that meet at a vertex and continue each other within 1 degree, and the other arcs of a ring split into arcs. The extra edges are lit before you run the command, and the whole run counts as one item in the edge list, shown with its edge count (for example `A|B (3 edges)`); clicking any edge of the run removes the whole run, and the Editor says "N more edge(s) added through the tangent edges". Face selections are not chained. The choice is remembered in your browser. Switching it in the Editor re-applies it to the feature's edge list.

**Two distances.** Use it when a round should reach further along one face than the other, for example along a thin wall and a thick one. Swapping the two distances moves the longer reach to the other face.

**Variable radius rules.** Edges that meet at a corner of a variable fillet need the same radius where they meet. Each end needs a radius above 0 (the editor keeps it at 0.01 or more; the kernel refuses a 0). The radius may change by at most 1 mm per mm of edge, radius points must be at least a thousandth of the edge apart, and only straight edges between flat faces take a varying radius.

**Corners.** Where three rounded edges meet at a convex corner, the kernel adds a spherical patch. If edges meeting at a corner have different radii they end in a mitre, and the feature shows a warning. The same ball comes out when the three edges are rounded in separate features, for plain fillets on an outside corner. Concave corners, two-edge corners split across features and fillets with options behave as before.

**Rounds wider than the face beside them.** A round or chamfer bigger than the wall beside its edge now builds when one of its two contacts stays on its face; the feature carries a warning (a *blendRanOffFace* note in the tree and the Diagnostics tab) listing the faces it ran off. If both contacts run off the face it is still refused with "the rounding runs off the faces beside it". Rounds or chamfers that are wider together than the face between them (the top and bottom edges of a plate, or two rounds meeting along one face) also build now: they meet in a sharp crease, and the warning in the tree names the narrowest wall. A larger round followed by a smaller one on the same rim works; the opposite order is still refused with its reason.

**An overhang.** Where one block overhangs another, the four edges at the corner get a rounded patch (Fillet) or a mitred one (Chamfer). It works for the two-lines pick, any subset of them, and **Select all connected**. A corner that cannot be joined up still returns the stepped body.

**Twisted extrudes.** A fillet rounds the edges of an extrude with a Twist set (the helical gear and screw shapes) up to about 30 degrees of twist, and a ring of four edges, such as the top of a twisted square, up to about 45 degrees. A chamfer on twisted faces, and rings at 60 degrees and more, are still refused with the reason; reduce the twist or round before twisting.

**Free-form (spline) rims.** The rim of a part drawn from a smooth closed spline can be rounded or chamfered too. Pick the rim (one pick takes the whole rim, with Follow tangent edges on or off) and round or chamfer the top rim, the bottom rim or both. Sizes from a fraction of a millimetre up to the thickness of the part build; a size that cannot fit is refused with the reason (the red alert icon beside the editor title says, for example, "Set the radius to 9.55 mm or less", and a **Use the largest size (9.55 mm)** button sets it for you), and with both rims at once the two legs must not meet in the wall. Where the outline has a tight tip the round shows a crease there rather than a smooth blend. Rims that mix a spline with a line or an arc (a D shape, a circle with a flat) work too: for a smooth corner where the rim meets a vertical edge, pick the rim and the vertical edges together in one feature. Rounding the rim and then the vertical edges in two separate features is refused. Not supported yet: a chamfer with two distances or an angle on a spline rim. An equal-distance chamfer that cannot follow a free-form edge is refused with "A chamfer can't follow this curved edge here", and the advice to chamfer all the top edges of an extruded smooth outline in one feature, or to use a fillet. A chamfer just under the radius of a tight tip can build a result the mesh check flags as open, and a few rounds on very tight outlines can take up to 40 seconds. (Before 0.8.18 a round on a closed free-form rim was refused at once, with the reason.)

**A fillet after a fillet.** A second fillet can end on the curved face of an earlier one. For example, an R10 on the vertical concave edges of a plate after an R5 round on its top builds; it used to be refused ("ends on a curved face such as an earlier fillet"). The new blend stops at the height of the plate top and does not continue up the R5 surface, so the shape differs slightly from doing the R10 first. Fillets that meet at a sharp corner, and inward corners on mixed free-form rings, are still refused with a reason.

**Full round.** Tick **Full round** in the Fillet editor to roll a ball tangent to three planar faces between the two sides, which removes the centre face. Not offered: the corner (vertex) chamfer type.

**Handle.** With an edge selected, a yellow dot appears beside it. Drag it outward for a new fillet, or inward for a chamfer, and release to make the feature. With an edge next to an existing fillet or chamfer, drag the dot to change its size in place. Hold Shift for fine movement, Ctrl for whole millimetres, or type a number while dragging (a minus sign makes a chamfer) and press Enter. Esc cancels. You can switch handles off in the workspace settings.

**Large bodies.** A fillet or chamfer that is refused on a body of more than 600 faces now says a size that builds, so **Use the largest size** is offered there too. For such a body the size is found by trying a few sizes (at most 6 builds, about 3 seconds), not worked out exactly, so it is a size that works and may be a little under the true largest. On smaller bodies the number is still calculated directly.

See [fillet](/docs/cad/kernel/format/features-edits.html#fillet) in the kernel book.

### Fillet the junction after a boss

After an Extrude or Revolve that adds material to a body, a prompt offers to fillet the edges where the new boss meets the body. Accept it to open the Fillet editor with those edges picked. If the boss outline has a sharp corner (for example a free-form curve closed by a straight line), a fillet round its foot is refused at once with "A fillet at the foot of a boss can't go round a sharp corner in the boss outline"; round the corners in the sketch first, or leave that edge sharp. The command **Select junction edges** (command search) picks them for any feature: it says so if the feature has none, or asks you to select a feature in the tree. While a feature panel is open, a **Section** chip over the view clips the part with a plane so you can see inside as you edit.

## Chamfer

A chamfer cuts a flat bevel along an edge. Select edges exactly as for Fillet and choose **Chamfer** (Shift+B).

| Option | What it does | Default |
|---|---|---|
| Chamfer type | Equal distance, Two distances, or Distance and angle. | Equal distance |
| Distance (Distance 1) | The leg of the bevel, in mm. Same default as a fillet radius. | About 5% of the smallest dimension |
| Distance 2 | The second leg. Shown for Two distances. | Same as Distance 1 |
| Angle | The angle between the bevel and the first face, in degrees. Shown for Distance and angle. | 45 |
| Follow tangent edges | As for Fillet. | On |

For Two distances and Distance and angle, Distance 1 is measured on the first face of each picked edge. If the legs end up on the wrong faces, swap the two values. See [chamfer](/docs/cad/kernel/format/features-edits.html#chamfer).

## Change a fillet into a chamfer, or back

Right-click a fillet in the history and choose **Change to chamfer** (or a chamfer and **Change to fillet**). The edges stay and the radius becomes an equal distance, so later features still find the new faces. Settings the other one has no place for, such as a varying radius or a second distance, are named in a message. If the change would not build, or something later would break, it is refused and the old feature stays. A vertex chamfer and a full round have no counterpart.

## Shell

Shell hollows the body to a wall thickness and removes the faces you selected, leaving an open box or a cup.

1. Switch to Face mode and select the faces to leave open.
2. Choose **Home > Modify > Shell** (Shift+S).

| Option | What it does | Default |
|---|---|---|
| Faces | The faces to open. Use selection refills it. | The selected faces |
| Wall thickness | Thickness of the walls in mm. | The larger of 1 mm and 2% of the smallest dimension, rounded to 0.1 |
| Grow outward | Builds the walls outward from the existing surface instead of inward. | Off |

Shell works on a block with rounded corners and keeps the rounds on the inner and outer walls; a round that the inward offset makes vanish is left as a clean mitre. A body can also be opened at the wall of a through hole: the hole's wall counts as one face. A shell can also be opened at a dome (a spherical cap shallower than a hemisphere), the cap being the face you leave open. A full hemisphere on a cylinder, where the dome meets the wall tangentially, is still refused. The side wall of a cone cannot be opened: that would leave the rest of the body as loose plates, and it is refused with "Opening this face would leave the rest of the body as loose plates". Leave a flat end face open instead, or open a cap that does not hold the body together. A cone end cap, and a cone with a point apex opened at its side, were not tried. The walls of cylinders and tori are still refused, and other curved faces say what is not supported. With **Press Pull** (see [Moving things](transforms.md)), an offset of a wall beside two rounds carries the rounds with it.

With the shell selected, an arrow on the inner wall changes the thickness when you drag it.

### Walls of different thickness

Under **Own wall thickness** a shell can give chosen faces a wall that differs from the **Wall thickness** above, which every other face keeps.

1. In the view, select the faces that should have a different wall (not the faces you leave open).
2. Press **Add the selected faces**. Each face gets a row labelled with its name, starting at the general thickness.
3. Type each row's thickness in mm. The **x** button on a row removes it.

Limits: the list is offered only for an inward shell (it is hidden when **Grow outward** is ticked), and it was tested on planar and cylindrical faces. A face you leave open has no wall, so it cannot be in the list ("a face that is left open has no wall, so it can't have its own thickness"), and a face listed twice is refused ("Give each face one thickness."). Other cases that do not work say "Own wall thicknesses don't work with this shell", with the advice to use one thickness for all faces. A wall that is too thick for the part is refused with "The wall is thicker than the thinnest part of the body"; the editor then offers **Use the largest size** for that wall: the advice reads "Set the own wall thickness to N mm or less", and the button writes N into the row of the wall that was refused. It looks at one own wall at a time, so with several rows too thick, fix one and press Preview again; it needs the kernel the app ships with, and a thickness that is too large for a reason other than the wall itself is not helped by it.

In the editor a row whose thickness is 0 or less, or empty, shows a sentence under it as you type ("The wall must be more than 0 mm: type a thickness, or remove this row with the cross."). If you build it anyway, it is refused with "the wall of the picked face must be greater than 0" and the advice "Enter a number above 0." An own-wall list that is not a list of face and thickness rows is refused naming the field and the row, instead of the shell being made with one thickness for every face.

A wall that is too thick for the part fails with "the wall is thicker than the part allows". The Editor offers **Use suggested thickness (N mm)**, the largest wall that works. Walls also fail where a tight inside curve is smaller than the wall: use a thinner wall, or round the curve first. See [shell](/docs/cad/kernel/format/features-edits.html#shell).

## Draft

Draft tilts faces by an angle about a neutral plane. Use it on the walls of a moulded or cast part so it can be pulled out of the tool.

1. Switch to Face mode and select the faces to tilt.
2. Choose **Features > Modify > Draft** (Shift+G).

| Option | What it does | Default |
|---|---|---|
| Faces | The faces to tilt. | The selected faces |
| Angle | Draft angle in degrees. | 3 |
| Flip | Leans the faces the other way, so a part gets wider at the top instead of narrower. Needs two or more side faces. | Off |
| Neutral plane | The plane that stays fixed, and whose normal is the pull direction. Pick sets it from a selected face. | The plane of the first sketch in the part |

Faces keep their names when drafted, so later features still find them. A face parallel to the neutral plane cannot be drafted. An angle that turns an edge over fails with the kernel's message "edge &lt;faces&gt; turns over", naming the two faces that meet at the edge: use a smaller angle. Faces that continue a drafted face smoothly are drafted with it. See [draft](/docs/cad/kernel/format/features-edits.html#draft).

To check the result, use **Draft analysis** on the Evaluate tab. See [Surfaces](surfaces.md#surface-analysis).

You can also taper an extrusion directly with its Draft angle option. See [Extrude, revolve, sweep and loft](solids.md).

## Rib and lip

Two more edits sit beside **Draft** in **Features > Modify**.

- **Rib** adds a thin wall from an open sketch line to the body. Draw a line or chain that reaches the body, then choose Rib. The Editor has Profile and Thickness (about 10% of the smallest dimension at first), and a **Rib** section with the side of the sketch plane the thickness goes to, a **Fillet on the free edge**, a **Draft angle** and, once the part has named bodies, **Extend to** (the bodies the rib grows to). A line that does not reach the body fails with "does not touch the body". See [rib](/docs/cad/kernel/format/features-solids.html#rib).
- **Lip / groove** adds a raised band along the rim of a flat face, or cuts a groove into it. Select the rim face (Face mode), then choose Lip / groove. It follows every edge of the picked faces. The Editor has Kind (Lip or Groove), Width and Height, both about 5% of the smallest dimension at first. See [lip](/docs/cad/kernel/format/features-edits.html#lip).
- **Split body** (**Features > Modify**) cuts the body at a plane into two bodies, named Base and Lid. With a planar face selected the plane is that face; otherwise it is the standard plane that cuts the smallest side of the body, through the middle. The Editor has Plane (Front, Top, Right, a reference plane, or Pick to take a planar face), Offset, Swap the sides, the two body names, and Keep (both halves, or only one).
- **Lip joint** (**Features > Modify**) does the same split and also gives the cut a tongue on one half and a groove on the other, for a shelled box and its lid. The Editor adds Tongue on (which half), Tongue height, Tongue width (a fraction of the wall, or millimetres), Centred in the wall (or a distance from the outer wall) and Clearance of the groove (0.2 mm at first), which makes the groove wider on each side and deeper by that much. The preview shows the two halves as you change the numbers. A tongue that does not fit the wall is refused with the reason (`inset + width + clearance` more than the wall), and a solid body, which has no wall, needs the width and the distance in millimetres.

![An L-shaped bracket with a diagonal rib and the Rib editor open in the left panel: the profile sketch, Thickness, Thickness side, Fillet on the free edge and Draft angle, with the rib previewed in the view.](../img/rib-editor.png)

The [two-part case](cases-and-moulds.md) page builds a box and its lid with these and checks the volumes.

## A bracket with a rib

This script builds a base plate with four holes, an upright block that carries a round boss with a bore, and a triangular rib that braces the block to the plate. It is the Script tab version of the Rib above, and it shows the things that most often go wrong.

```js
part('Clevis')
  .sketch('top', (s) => s.rrect(140, 90, 8)).extrude(12)                          // plate
  .holes.points(face('>Y'), [[-55, -30], [55, -30], [-55, 30], [55, 30]], { diameter: 10 })
  .sketch('front', (s) => s.rect(30, 79, [15, 45.5])).extrude(60, { mid: true })   // block
  .sketch('front', (s) => s.circle(25, [15, 85])).extrude(60, { mid: true })       // boss
  .sketch('front', (s) => s.line([-50, 12], [-5, 70])).rib(15)                     // rib: ONE open line
  .sketch('front', (s) => s.circle(15, [15, 85])).cut(through(), { direction: 'both' }); // bore
```

The part is one valid body of about 335,157 mm³. The numbers are written out so the example stands alone; to make them editable, declare them with `variables` as described in [Scripting](../automation/scripting.md).

![A base plate with four corner holes, an upright block topped by a round boss with a bore, and a triangular rib joining the block to the plate.](../img/rib-clevis.png)

![A section through the part from above: the cut face of the block and boss, with the thin rib joined to it on the left.](../img/rib-clevis-section.png)

How the rib works:

- **One open line.** The rib is drawn as a single line, from `[-50, 12]` to `[-5, 70]`. It is centred on the sketch plane and `15` is its total thickness. Both ends are extended until they meet the body, and the result is fused to it, so the line may stop short of the block or lie a little inside the plate.
- **Not a closed triangle.** A closed triangle in `rib` fails with `ribNeedsOpenSketch`. The opposite mistake is extruding a single open line: that fails with `noClosedProfile`. For a thin wall made from an open line, use `thin` on the extrude.
- **Feature order.** The rib may come before or after the bore: the web stops at the outer wall of the body and never fills a bore the line runs through, so both orders give the same part.
- **Cut direction.** The bore is sketched on the mid-plane of the block, so a cut through everything needs `direction: 'both'`. Without it the cut goes one way only and may miss.

The rib takes four optional settings, in the GUI and in the script call `.rib(thickness, { fillet, draft, side, target, flip })`:

| Setting | Meaning |
|---|---|
| `side` | `'both'` (the default) centres the thickness on the sketch plane; `'right'` puts all of it on the side the sketch normal points to, `'left'` against it. |
| `fillet` | Radius of a round on the two edges of the free edge. It must be less than half the thickness. |
| `draft` | Taper of the two side faces in degrees (0 to 45): the rib is `thickness` thick at the free edge and widens toward the body. It needs a sketch that is one straight line. |
| `target` | A body name or a list of names. The rib grows to those bodies only; the others are left alone. By default it grows to every body it reaches. |

For example `.sketch('front', (s) => s.line([-50, 12], [-5, 70])).rib(15, { fillet: 3, draft: 2 })` rounds the free edge of the clevis rib and tapers its sides. A rib on a part with named bodies can grow to one of them with `target: 'Bracket'`.

Two mistakes to avoid. Extruding one open line fails with `noClosedProfile`, and the error now says to use Rib for a web or Thin wall for a thin wall. And a through cut from a sketch on the middle of the part cuts one side only unless you give `direction: 'both'`; the script run warns about it.

## When a feature fails

A fillet, chamfer or shell the kernel refuses still opens its Editor as a draft, with a plain-words reason. Cancel removes the draft.

| Message | What to do |
|---|---|
| "the rounding runs off the faces beside it" | The radius is wider than the neighbouring faces. Use a smaller radius, keep Follow tangent edges on so the round runs on through corners, or round fewer edges at once. |
| "the radius is too large for these edges" | Use a smaller radius. |
| "the rounding could not be built" | Try a smaller radius, fewer edges at once, or a different order. |
| "this edge or corner shape cannot be rounded yet" | Try fewer edges, a chamfer instead, or leave the rounding to the end of the history. |
| "the wall is thicker than the part allows" | Use a thinner wall, or click Use suggested thickness. |
| "a face or edge it uses no longer exists" | An earlier edit renamed or removed what the feature was built on. Pick the edges or faces again, or undo. See [The feature tree and history](history.md). |

Rounding order matters. Large rounds first, small rounds and chamfers last, and rounds at the very end of the history are the least likely to break when you edit an earlier feature.

## Next

- [Holes and threads](holes.md)
- [Patterns, mirror and scale](patterns.md)
- [Bodies and combining](bodies.md)
- [The feature tree and history](history.md)
