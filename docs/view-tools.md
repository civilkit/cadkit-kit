# View and surface tools

Four ideas from a surface-modelling alpha walkthrough, adopted one stage at a time. Each stage is one commit on its own and can be dropped without the others.

| Stage | Idea | State |
| --- | --- | --- |
| 1 | Pie (marking) menus | done, on by default |
| 2 | Continuity bar and G1/G2 overlay | done |
| 3 | Per-surface history badges | done, off by default |
| 4 | Live quality overlays while dragging, Shader menu | done (cage-drag check by unit test only, see limits) |

## Stage 1: pie menus

### What it is

A radial command menu that opens at the pointer. You hold a key, flick the pointer towards a slice and release: no travel to the ribbon. Three pies are shipped, built only from commands the ribbon already has (nothing new in the kernel):

| Key | Pie | Slices, clockwise from the top |
| --- | --- | --- |
| `A` | Curves | New sketch, Helix, Project curve, Edit curve, Offset curve, Composite curve, Pipe, Sketch on a plane |
| `D` | Surfaces | Planar surface, Extrude surface, Revolve surface, Surface loft, Sweep surface, Blend surface, Fill, Extend |
| `W` | Edit | Fillet, Trim surface, Knit, Thicken, Offset surface, Freeform, Delete face, Split face |

### How it looks

A ring of eight icon-only wedges with a small gap between them, around a round hub. The wedges carry only the command's icon and a faint slice number; the wording is in the hub. Before you point at anything the hub shows the pie's name and "Flick to choose". On the highlighted wedge the hub cross-fades (under 0.1 s, the hub never changes size) to that command's full name, its slice number and, when the command has one, its shortcut in a small chip. The ring is frosted glass: one blurred disc (blur and saturation of whatever is behind it) cut to the wedge shapes by a mask, translucent fills from the theme's panel colour, a 1 pixel rim that is light at the top left and dark at the bottom right, and a soft shadow. The highlighted wedge fills with the theme's accent colour and glows. It follows the light and dark themes. Where the browser cannot blur the backdrop, or the system asks for reduced transparency, the fills become nearly opaque and the layout is the same; reduced motion turns the cross-fade off. While you flick only fills, opacity and transforms change, nothing is laid out again.

Each wedge is a real button with the full command name as its accessible label; the hub is a polite live region, so a screen reader hears the name of the highlighted slice.

A slice that cannot run on the current selection is dimmed and does not run; the hub shows its name and says why (the same reason the ribbon tooltip gives).

### Turning it on

Pie menus are **on by default**: `A`, `D` and `W` open a pie in the model view. They never fire while you type in a field, the Script or Python editor, or a dialog box, and not while a sketch is open (the sketch tools keep their letters). Anyone who saved the setting earlier keeps their choice. To turn them off, open Settings, the **Navigation** tab, and untick **Pie menus**; the note under the switch lists the keys in force. With the switch off the pie keys do nothing and the pie commands show as unavailable in the command search.

### Using it

1. Move the pointer over the model and press and hold `A`, `D` or `W`.
2. Flick towards a slice. It lights up and the hub shows its name.
3. Release the key to run it. Release over the middle, or press `Esc`, to do nothing.

Tap instead of holding and the pie stays open: click a slice, press `1` to `8`, or move with the arrow keys and press `Enter`. `Esc`, a click outside the ring or a right click closes it.

The pie opens at the pointer and is kept fully on screen near an edge. Mouse and keyboard both work; the ring needs no precision (a flick of 28 pixels or more picks the slice in that direction, each slice is 45 degrees wide).

### Keys and rebinding

The three pies are ordinary entries of the keyboard shortcut sheet (press `?`): **Pie menu: Curves**, **Pie menu: Surfaces**, **Pie menu: Edit**. Click a key there to rebind it, pick another key set, or export it with the rest of your keys. `A`, `D` and `W` were chosen because they are unused in the model view in every key set (CadKit, SolidWorks-style, Fusion 360-style, FreeCAD-style); a test checks that none of the presets takes them. A key combination with modifiers also works (for example `Alt+A`); the pie then opens on that key and the key release is read the same way.

### Known limits

- Not available while a sketch is open: the sketch tools own the plain letters there. Leave the sketch (or press `Esc`) first.
- The slices are fixed per pie in this version (not user-editable). The pie list is `PIES` in `apps/cad/src/pieMenu.ts`.
- A pie is not offered on a touch screen without a keyboard; use the ribbon or the command search.
- Names in the hub are the commands' own English names (they follow the app language once the commands are translated); long names wrap to at most four lines in the hub.
- The glass effect uses backdrop blur; it was checked in headless Chrome only, not in Safari or Firefox (the prefixed properties are in place).
- Help topic: the `?` button next to **Pie menus** in the settings opens the card; the guide section is "Pie menus" in "Moving around the model".

### Screenshots

See `docs/img/view-tools-stage1-*.png` (captured from the running app by `tools/ux/view_tools_shots.mjs`).

## Stage 2: continuity bar and G1/G2 edge colouring

### What it is

The surface-analysis tools of the Evaluate tab read the displayed mesh, so they could say nothing exact about how two faces meet. This stage asks the kernel's existing `continuity` request instead (no kernel change: the request was already in the wasm and only lacked a kit-side caller) and shows the answer two ways:

- a **quality bar** at the bottom of the view with one green-to-red meter per level: **Gap** (G0, mm), **Tangent angle** (G1, degrees) and **Curvature difference** (G2, per cent), each with the worst value along the edge, the tolerance tick in the middle and a marker. A badge gives the highest level the worst edge meets within the tolerances (G0, G1 or G2); it is green when the edge passes the level you need, amber for a warning and red for a fail.
- the **edge itself coloured** along its length in the viewport (thick line, green where the faces meet as required, through yellow at the tolerance, to red at twice the tolerance or worse), so you see where along the edge the fit gets worse.

### Turning it on and using it

1. **Evaluate** tab, **Surface analysis** group: open the list on the split button and choose **Continuity (G1/G2)**. The button stays pressed while it is on; the command is also in the command search.
2. Pick what to check:
   - one edge (Edge pick mode, key `E`), or
   - two faces that touch (Face pick mode, key `Q`; the edge they share is checked), or
   - one face (all of its edges), or
   - tick **Whole body** in the bar: every judged edge is coloured, no pick needed.
3. Read the bar and the colours. **Needed** (G0 to G3, default G2) sets how far the edge is judged: levels above it are ignored and do not turn the edge red. Example: a fillet against a plane is G1 (gap and angle green) and its curvature row is red, because a cylinder curves where a plane does not; set **Needed** to G1 and the same edge is green.
4. Change a feature: the bar and colours follow the model. The **×** button, or pressing the command again, closes it and removes the colours.

Tolerances are the kernel's defaults: 0.01 mm, 0.1 degree, 5 per cent curvature (10 per cent for G3 rate). Sharp corners (faces not tangent anywhere) are not judged: the bar says so. The tolerances are not editable in this version.

### Where the numbers come from

`Controller.continuity(faces, { required, whole })` sends `{ type: 'continuity', refs: [{ kind: 'face', id }], required, whole }` through the session's own transport (`apps/cad/src/continuity.ts`, same route as the Inspect measurements) and reads the per-edge worst sample, the per-level maxima and the 49 samples along the edge. The kit then keeps the edges the selection means (an edge by its key, two faces by the edges both own). The colouring is a `LineSegments2` layer in the viewport package (`continuityLines.ts`, `Viewport.setContinuity`).

### Known limits

- Edges only: a face pair that does not share an edge (a gap between two faces) shows "No edge to measure".
- An edge name carries the viewer's own sequence number; when two edges join the same pair of faces the first is used unless the key matches exactly.
- Not shown while a sketch is open.
- G3 is requested only by choosing **Needed** G3 and has no meter row until the kernel returns a rate for the edge.
- The tolerance values are not editable (the kernel accepts them; a field can be added).
- The text of the help entry is in the guide: Surfaces, "Continuity between faces (G1, G2)".

### Screenshots

`docs/img/view-tools-stage2-hint.png` (bar with nothing picked), `-whole-body.png` (every judged edge of a bracket coloured), `-edge.png` (one fillet seam picked, red: curvature differs) and `-edge-needed-g1.png` (the same edge judged to G1 only: green). Captured from the running app with `tools/ux/view_tools_shots.mjs --stage 2`.

## Stage 3: per-surface history dots

### What it is

A small numbered dot on each face that more than its own feature acted on. A click or right click opens a read-only list of the features that made or used the face, in feature-tree order; each entry opens that feature in its existing editor.

### Turning it on and using it

1. View ribbon tab, Show group: switch on **Face history dots**. It is off by default and not saved in the part.
2. Click a dot (or right-click it, or Tab to it and press Enter). The list opens next to it.
3. Click an entry to open that feature in its editor. Esc or a click elsewhere closes the list.
4. Without the dots: select one face and use **History of this face** (right-click menu, Select tab).

There is no default key; bind one in Settings, Keyboard, if you want it.

### How it works

`apps/cad/src/faceHistory.ts` is pure logic. A face name says who made it (`F4.S.e1` belongs to F4, via `nameOwner`); every feature whose settings contain the face name, or an edge name `A|B#n` that touches it, or (for a surface body) the surface feature id, is listed as a user. `anchorsOf` puts the dot on the triangle nearest the face's area centroid. The dots are DOM buttons repositioned from `Viewport.onFrame` straight onto the elements (no re-render while the camera moves) and hidden when the face points away from the camera.

### Known limits

- Only faces that exist in the current mesh get a dot; a face a later feature consumed is not listed.
- Features that reach a face only through geometry (a cut that happens to cross it) are not detected; only features that name it are.
- Dots do not occlude: a dot on a face hidden behind another part of the body but facing the camera is still drawn.
- At most 80 dots, busiest first.
- Read only: reorder or remove features in the tree.

### Screenshots

See `docs/img/view-tools-stage3-*.png`.

## Stage 4: live quality overlays and the Shader menu

### What it is

1. **Overlays stay live while you drag.** Zebra stripes, curvature maps (Gaussian, Mean), draft colours and the comb (Evaluate > Surface analysis) were already redrawn on every preview step of a handle drag, because each step rebuilds the shown body. What was missing: dragging a SubD cage point or field shows a separate preview mesh whose material is a copy with no analysis, so the overlay vanished during the drag. It now carries the zebra, and the colour maps and draft colours are computed from the preview's own triangles on each step. The comb belongs to the finished body's edges, so it is hidden during a cage drag and returns on release.
2. **Cheaper curvature maps.** The curvature computation (`vertexCurvatures`) was the cost of a Gaussian or Mean map on every step. It now works on typed arrays with a numeric weld, and while a drag is on and the map is expensive, a step reuses the map from a moment ago (at most about a quarter of the main thread goes to it). The map is exact again the moment you let go.
3. **Shader menu and Sky menu** (View tab, Appearance group; right click the slot or use its corner arrow). Shader: Standard, Metallic, Edge only, Piano black, Zebra. Sky: dawn, noon, dusk, night. They only set viewer looks that already exist (finish, display style, lighting preset, zebra, a backdrop gradient). Standard puts back the look you had before the first shader, including a colour you chose; the sky is independent and toggles off when picked again. Nothing is saved in the part.

### Using it

- Evaluate > Surface analysis > Zebra stripes (Alt+Z), then drag a size handle or a SubD cage point: the stripes follow.
- View tab > Shader slot > pick a shader. View tab > Sky slot > pick a time of day; pick it again to switch it off.
- No default keys. The commands are `shader-*` and `sky-*` in the command search and can be bound in Settings > Keyboard.

### Frame cost

Measured with `tools/ux/view_tools_bench.mjs` in headless Chrome with software GL on `speedboat-dash` (49,708 triangles), mean of 8 rebuilds, in milliseconds on the main thread. It times what each drag step does: rebuild the shown body, then draw. Treat the differences, not the absolute values, as the result (a laptop GPU draws faster; runs vary by about 20 ms).

| Mode | Rebuild before this stage | Rebuild after | Draw |
| --- | --- | --- | --- |
| Off | 17 | 15 | 0.4 |
| Zebra | 20 | 15 | 0.4 |
| Gaussian | 223 | 83 to 90 | 0.4 |
| Mean | 206 | 106 | 0.3 |
| Draft | 27 | 21 to 35 | 0.3 |
| Comb | 24 | 20 to 32 | 0.6 |

Zebra costs nothing on the CPU (it is a shader). The curvature maps are the only expensive mode; the numbers above are the unthrottled case, and during a drag the reuse rule keeps them to about a quarter of that. Software GL cannot say what the zebra costs the GPU: the draw column is not representative, so judge that on your hardware. I did not measure an interactive drag end to end (no automated way to drive a handle drag in the harness); the throttle is covered by unit tests only.

### Known limits

- The SubD cage-drag overlay is verified by unit tests (`analysisPreview.test.ts`), not by a screenshot of a live cage drag.
- During a drag on a large model a curvature map may be a few hundred milliseconds old; it is exact on release.
- The comb is hidden during a SubD cage drag.
- Edge only is the Wireframe style; Sky changes the backdrop only, not the lighting; there is no continuous time-of-day slider, only four times.
- `window.__ckBench` exists for the measurement script (like the existing turntable hook).

### Screenshots

`docs/img/view-tools-stage4-shader-menu.png`, `-shader-metallic.png`, `-shader-piano.png`, `-shader-edges.png`, `-shader-zebra.png`, `-sky-dusk.png`, `-sky-night.png`.

## Step A: saved views and the remembered view

> Superseded for the controls: named views now live in the view menu on the right rail (see "View controls: cube, rail, menu, Display panel, left column" below). The remembered camera and the saved data are unchanged. The screenshots in this section show the earlier pill.

### What it is

1. **Saved views.** Named views you define: a row of chips under the view cube and the first section of the Display panel. `+` saves the current view and opens its name for editing; a click switches (the camera glides for about 0.2 s, at once with reduced motion); a right click, F2 or the menu key on a chip opens Rename, Update to the current view, Delete. The first nine have **Alt+Shift+1** to **Alt+Shift+9** (free in every key set: Alt+1..5 are the display styles, Ctrl+1..7 the standard views, Ctrl+Alt+1..9 the tabs; Shift with Ctrl would read as a symbol on a US layout). They are ordinary rebindable entries of the keymap (`view-saved-1..9`); `view-save-current` has no key.
2. **What a view stores** (and what it does not):
   - Stored: camera (position, target, zoom, perspective or orthographic), up axis, display style, lighting preset and strength, background, body shader and sky time, which bodies are hidden, and **which layers are on** (edges, sketches, curves, planes, axes, grid, relations, overall size, threads, tangent edges, design issues).
   - A view saved before layers were stored has none: applying it leaves the layers as they are, and a layer a view does not mention is left alone.
   - Not stored: colours, finishes, materials or opacity (they belong to the part and to each body, `docs/bodies-appearance.md`), and section views.
   - Applying a view sets the same layer state the rail badge, the Layers flyout and the Display panel's Layers tab read, so they stay in step. Previous view (Shift+Z) after applying a view puts the camera and the layers back. Update view re-captures the layers. While a body shader is on, the view stores the style and lighting the user had, not the shader's.
3. **Where they live:** in the document's `view.saved` (a list of views with an id and a name), next to `view.hiddenBodies`: viewer state, no feature, no undo step, exports unchanged, written with `Controller.setDocExtra` and merged so hiding bodies never drops the list (and the other way round). Checked first: the unknown key passes kernel and part-model validation, a feature edit and a save and load again with the real kernel (`apps/cad/src/savedViews.kernel.test.ts`), so no kernel or part-model change is needed and there is no localStorage fallback.
4. **Refresh persistence.** The current, unnamed view is remembered in this browser, per part name (`cad.viewstate.<name>`), about 0.6 s after the camera, style, scene, shader, sky, edges or hidden bodies change, and on page hide. It is never written into the document, so orbiting does not mark it modified. It is applied when the part is opened or a tab is switched to without a camera of its own, and the first fit-to-view is skipped when there is one; with none, the part is framed as before. Tabs still keep their own camera in memory as before.

### Using it

1. Orbit, choose a style or scene, hide bodies. Press **+** under the cube (or run **Save current view**), type a name, Enter.
2. Click the chip, or press Alt+Shift and its number, to come back. The chip stays lit while the camera is still where the view put it.
3. **Update to the current view** overwrites a view with what you see now.

### Known limits

- At most 24 views, 40 characters per name; only the first nine have keys.
- Hidden bodies are stored by body key (docs/bodies-appearance.md), so a view whose body was consumed by a later feature hides nothing for it.
- The remembered view is per browser and per part name: two different parts with the same name share it, and it does not travel with the file (the saved views do).
- Tested in headless Chrome only.

### Screenshots

`docs/img/view-tools-stageA-chips-empty.png`, `-chips-two.png`, `-chips-switched.png`, `-chips-menu.png`, `-display-views.png`, `-after-reload.png`.


## Step B: one Display panel and the liquid-glass controls

> Superseded for the layout: the Display panel now has five tabs and the cluster is a floating cube with a rail (see the next section). "Applies to", the per-body appearance and the verification below still describe the current behaviour. The screenshots in this section show the earlier panel.

### What changed
- **Display is the single home** for Views, Style, Scene (background, lighting preset, light strength, sky, shader) and Appearance. Style is a segmented control (radiogroup, five icon segments); background, sky and shader are round swatches (radiogroups with names as labels); sliders have thin tracks.
- **View tab slimmed**: Views (Iso menu, Fit, Projection, Up axis, Turntable), Show (Hide, Show all, Face history), one **Display** button, Workspace. Nothing was removed: every moved command keeps its id, key (Alt+1..5, Alt+Z, ...) and its command-search entry; `view-turntable` is now placed on the tab and has an icon (this also fixes two failures that existed on the base).
- **Applies to** line at the top of Appearance. Nothing selected: the part default, as before. Bodies selected (from the model or the Bodies tab): colour, finish, opacity, roughness go to those bodies only, saved as per-body appearance keyed by the body key (docs/bodies-appearance.md), identical to the Bodies tab. Differing values read "Mixed"; "Reset to part default" clears the per-body look. An assembly component keeps its own path and name.
- **Liquid glass**: the pie, the view-cube cluster (one glass ring, flat buttons), its overflow menu (grows from its button, 140 ms scale and fade), the Display button and panel (same grow), and the saved-view chips (one glass pill, flat chips) share the tokens `--g-a0/--g-a1/--g-hub/--g-blur/--g-rim/--g-shadow/--g-hot` in app.css. The pie's old `--pie-*` variables are gone. Text-heavy panels use a stronger fill (0.84/0.74) as the scrim. Only the accent tints the active item. Hover and press change colour only (no relayout). Fallbacks: no `backdrop-filter` or `prefers-reduced-transparency` gives near-opaque fills; `prefers-reduced-motion` removes the grow animation. Focus rings are visible on every glass control.

### Using it
1. Click Display (viewport or View tab). 2. Pick a style segment, a background or sky swatch, a shader. 3. Select one or more bodies (click in the model, or Ctrl-click rows in Bodies): the Appearance line names them; pick a colour. 4. Select nothing again to set the part default.

### Verified with several bodies (speedboat dash, 36 bodies, headless Chrome, real app)
Nothing selected reads "Whole part (default)". One body selected: the line says 1 body and a colour changed exactly that body's row in the Bodies tab (1 of 36). Two bodies: both changed, the other 34 unchanged. Two bodies with different colours: "Mixed" shown and no swatch lit. The Bodies tab rows update from the panel's writes.

### Not verified
Selecting bodies by clicking in the 3D model (only the Bodies tab was driven; the model-click path uses the same selection store and `appearanceTarget`, covered by unit tests); assemblies with components; browsers other than headless Chrome (Safari's `mask-composite` and `backdrop-filter` rendering of the cluster ring); the light theme with bright models beyond the screenshots; touch devices; screen readers (roles and labels are in place and unit tested, not heard).

### Screenshots (`docs/img/`)
`view-tools-stageB-nav-glass-light.png`, `-nav-glass-dark.png`, `-nav-menu-light.png`, `-nav-menu-dark.png`, `-display-part.png`, `-display-one.png`, `-display-multi.png`, `-display-dark.png`, `-view-tab.png`, `-chips-glass.png`.

## Step C: a solid spring from the Helix editor

### What it does
When a new Helix is placed, its editor has **Add a wire along the helix** (off by default: nothing changes for existing use). On: Wire profile (Circle, or Polygon = an editable hexagon), Wire diameter (default about 40 percent of the pitch, capped by the helix radius; warnings when the diameter is at least the pitch or above the radius), At (Start or End, default End), Result (Solid spring or Profile sketch only) and Body (New body default, or Join). On Done the kit emits the helix and the wire ops as ONE undo step (`Controller.commitFoldedWithExtra`: the add is taken back and re-made with the wire in one batch; a refusal puts the plain helix back and keeps the editor open with the message).

Code: `helixWire.ts` (pure: end point and tangent, kernel helix data rebuilt from the feature and its circle, default diameter, warnings, the ops), `HelixWirePanel.tsx`, wiring in `main.tsx` (`helixWireFor`, `onConfirm`, the editor `extra`), strings in `locales/helixWire.ts`.

### Which ops, and why (what the kernel allows)
- **Round + Solid spring**: ONE `pipe` along `{kind:"curve", id:<helix>}` (radius = diameter / 2, op `newBody` or `add`). The kernel's pipe is an exact round tube (volume pi r^2 L), accepts any helix (tilted sketch planes included) and follows every later edit of the helix (pitch, turns, height, hand). No profile sketch is made. This differs from the brief (profile sketch plus sweep) on purpose: see the next point.
- **Polygon, or Profile sketch only**: a `plane` (mode `frame`) through the chosen helix end with its normal along the helix tangent, a profile sketch on it centred on the end point (circle with a diameter dimension, or six points and lines), and for a solid a `sweep` with `path {kind:"curve", id:<helix>}`. Measured on the real kernel: the sweep accepts a profile that is square to the helix at its start to a tolerance of 5e-5 on the cosine (about 0.6 degrees) or lies in a plane through the axis. The kernel's `normalCurve` reference plane builds its normal from a spline through the helix sample points, which is NOT within that tolerance (the sweep was refused at both ends), so the plane is placed from exact numbers instead: the kit rebuilds the helix (`o`, `a`, `x`, `y`, `k`) from the feature and the circle's sketch frame, using the field meanings pinned in `ck-ops/src/helix.rs`, and writes a `frame` plane. A profile at the helix END sweeps too: the kernel starts from the path end nearest the profile.
- **Following edits**: the pipe follows everything. For the placed profile: the sweep follows changes of turns, height and hand (the start of the helix does not move); the plane and the sketch are numbers, so after a change of PITCH the placed plane is no longer square to the helix and the kernel refuses the sweep with `sweepProfileNotNormal` (tested). The editor says so in a note; the way out is to delete the plane, profile and sweep and add the wire again. A sketch on the helix's own sketch plane that moves also leaves the placed plane behind.
- **Sweep path picker**: the Sweep editor's path drop-down and the Sweep command already list helix features and write `{kind:"curve"}` on this branch (`procSurfaceRules.sweepPathChoices`, `featureCreators.sweepOps`, covered by `procSurfaceRules.test.tsx`); no change was needed.

### Blocked / for kernel agent (nothing here was changed in the kernel)
1. A reference plane "normal to a curve at its end or start" whose normal is the EXACT tangent for a helix (today `normalCurve` uses a spline through the samples; for a helix feature it should use the helix's own tangent `r(-x sin t + y cos t) + a k`, so a sweep along the helix accepts a profile drawn on it, and the plane follows later edits of the helix).
2. `@ck/session`'s view of `result.curves` keeps only `{id, pts}` and drops the `helix:{o,a,x,y,k,r,angle}` field. With it exposed, the kit would not need to rebuild the helix from the feature and sketch frame.
3. Optionally: let `sweep` along a helix take a profile square to the helix with the same tolerance as a spline path (`SPLINE_NORMAL_COS`), so a placed profile survives a small change of pitch.

### Verified
Real kernel (`helixWire.kernel.test.ts`): right and left hand, start and end: the pipe and the hexagon sweep are valid and their volumes are within 1 percent of pi r^2 L and the hexagon area times L; editing pitch, turns and then hand moves the pipe spring with it (volume within 1 percent of the new length); a helix on a tilted reference plane and on a slanted face of a block builds; a pitch change on a placed profile is refused with `sweepProfileNotNormal`. Real app (headless Chrome, the NEMA bracket sample with a tilted plane): the option, the two warnings, Done builds the spring beside the bracket (feature count 14 to 15) and one Undo returns to 13 (helix and wire gone together).

### Not verified
Helix wound on a real tilted FACE of a sample through the app's face picking (the kernel test uses a slanted face of a wedge; the app run uses a tilted reference plane); the polygon and Profile-sketch-only paths were not driven through the app UI (they are covered by kernel and unit tests); a helix with expression fields gets no wire (the editor says so); the hexagon is fixed at six sides.

### Screenshots (`docs/img/`)
`view-tools-stageC-editor-wire-off-then-on.png`, `-editor-warning.png`, `-result.png`, `-after-undo.png`.

## View controls: cube, rail, menu, Display panel, left column

The view controls follow one visual language: **one glass surface per group, flat controls on it, one selected look (tint plus an accent ring), instant tooltips with the shortcut**. Glass follows the colour behind it: light frost over a light backdrop, dark frost over a dark one (the viewport writes `data-frost` from the background colour; `app.css`, the `--g-*` tokens).

- **Cube**: floats over the model with no surface behind it; glyphs take the colour of the backdrop and carry a halo. Six arrows turn by the same step (default 45 degrees; 15, 30, 45 or 90 in the view menu).
- **Rail** (right edge, one slim glass capsule): the view menu button (captioned with the current view), Home, Fit, one Layers button (a flyout of the five most used layers with a count badge), Display. It never scrolls.
- **View menu**: standard views, previous view (Shift+Z), named views (save, rename, update, delete in place), perspective, display style, section view, navigation settings.
- **Display panel**: five tabs (Layers, Style, Scene, Appearance, Analysis), one row pattern, remembers its tab. A click or tap on empty viewport space (or on the model) closes it, as it does the view menu and the Layers flyout; a drag (orbit, pan) does not, and neither does a click on the controls themselves; Esc closes too. Bodies left see-through by their own opacity are listed on the Style tab with a Make opaque button. It opens under the rail; when the window is too short for the tab to fit there it moves up beside the cube instead, so it does not scroll or run off the screen.
- **Left column**: one floating glass container (docked: the same rows on the theme colours). One row height (30 px), one selected look, no left bar. The tab strip is icon-only except the active tab and every tab has an instant tooltip (with its key where it has one); the Chat tab carries a small status dot while another tab is open (grey ring: not set up, amber: waiting or connecting, green: connected, red: a problem). The part header stays in view and says how many features are rolled back; the rollback marker is labelled **Rollback**. Groups collapse and remember it per browser: **Origin** (planes and origin; closed until you select one of them), **Features**, and in Bodies **Solids** and **Surfaces** when both kinds are present. Row actions (select in viewport, edit, roll back, hide, suppress, remove; in Bodies hide and show only this) replace the value on hover and focus and have instant tooltips above the row. Scrollbars are thin and show only while the pointer is over the column.
- **Chat tab**: see `docs/agent-chat.md` ("The Chat tab while no agent is linked").
- **Narrow screens (under 600 px wide)**: the Display panel becomes a bottom sheet standing on the bottom bar (full width, a grab handle, the five tabs at the top, the Layers grid in three columns, closed by its X, Esc or its rail button), the cube shrinks to 80 percent, the rail stays, and the safe-area insets are honoured (`env(safe-area-inset-*)`). The left column is a bottom sheet on a phone (the app's own sheet); opening Display closes it and the other way round. Short windows fold the layers into the Layers flyout.

### Verified (headless Chrome against a local build of this branch)
Dark and light backdrop screenshots of the rail, cube, view menu, left column (Features, Bodies, Variables, Chat) and Display panel; a window 700 px high with each of the five Display tabs measured (see Not verified for what the numbers mean); a 390 px wide phone viewport with the Display sheet. Unit tests cover the groups, the tab dot, the placement rule, the narrow-screen rules and the Chat states.

### Not verified
Safari and Firefox rendering of the glass; a real phone (the 390 px run is headless Chrome with touch emulation, not a device) and real safe-area insets (they read as 0 in the run); touch drag of the sheet's handle (the handle is drawn; closing is by X, Esc or the rail button); a screen reader pass; the docked variant of the left column and the Outliner, Catalog and Editor tabs were not screenshotted; the Variables and Script panels got the new surface and tokens but not a new layout.

### Screenshots (`docs/img/`)
`view-tools-stageD-rail-cube-dark.png`, `-rail-cube-light.png`, `-view-menu-dark.png`, `-view-menu-light.png`, `-left-features-dark.png`, `-left-features-light.png`, `-left-bodies-*.png`, `-left-variables-*.png`, `-left-chat-*.png`, `-display-layers-*-700.png`, `-display-appearance-*-700.png`, `-phone-390.png`, `-phone-390-display.png`. Taken by `tools/ux/view_tools_shots.mjs --stage 8`.

## Instant tooltips on the view controls

The icon-only and swatch-only controls over the viewport used the browser's native `title`, which appears after about a second. They now use the same instant `Tip` as the ribbon (`packages/ui/src/Tip.tsx`): it shows on pointer-enter and keyboard focus with no delay, hides on leave, blur and Escape, is drawn on the page body (so the panel's overflow and the glass cannot clip or cover it), takes no pointer events, and has no animation (so nothing to reduce). The native `title` is removed from the same elements, so two tips never show; `aria-label` stays.

Controls: the rail buttons; Display panel Style segments, Background, Sky and Shader swatches, lighting presets, and both colour swatch rows; the saved-view chips (name plus the Alt+Shift+number key) and the + chip; the view-nav cluster (the four turn arrows, both rolls, Home and the options button). Menu items with visible text keep no tip. Tests: `DisplayMenu.test.tsx`, `ViewNav.test.tsx`, `ViewChips.test.tsx`.

Not verified: the look of a tip beside the real glass panel in a browser (positioning is the shared `placeTip`, covered by its own tests); touch long-press on these controls (shared Tip behaviour).

## Plane lists show the plane under the pointer

### What it is
Wherever a feature editor picks a plane from a list (the Base plane of a reference plane, a second plane for a midplane, the plane of a trim, split, edit curve, offset curve or freeform edit, the To object / From object and pattern "To" references, a connector's anchor, the plane of a detached sketch), the list is a small listbox instead of the browser's own dropdown, so the option under the pointer or the keyboard can be shown in the view. The plane lights up as a translucent orange sheet with an outline, and the sheet goes away when the pointer leaves, the list closes, or an option is chosen.

### Using it
- Move the pointer over an option, or open the list and use the arrow keys (Home and End jump, Enter or Space choose, Escape closes without cancelling the editor). Faces, connectors, bodies and "None" show nothing.
- The sheet is drawn whatever the Display panel says: it appears with the Planes layer off and for a Plane feature that is hidden, because it is a temporary preview and not the layer.
- The standard planes use the same sheets as the empty-part start; a Plane feature uses the sheet drawn for the selected plane, from the plane's own frame (so offset, angled and midplanes are shown where they are), sized from the model.
- A generated plane name ("Plane -(X)*(Y) from Right") is shown with the feature id as the main text and the generated name in smaller text; a plane you named shows your name with the id behind it. Only the drawn text changes, not what is stored.

### How it is built
`packages/ui/src/ListSelect.tsx` (button plus popup, `role=listbox` / `option`, one open at a time, keeps a hidden native select with the same value contract), `apps/cad/src/planePicker.ts` (labels, value to plane), `Viewport.setHoverPlane` and `planeSheet` in `packages/viewport`.

### Known limits
- A plane given by a picked face is not previewed (it has no sheet of its own). Plane choices outside the feature editors (the catalog panel's plane list, the Start here card) are unchanged.
