# Surface tools

The Surfaces tab (Features tab for solids) creates every surface feature the kernel can regenerate, edits them in the Editor
with ordered pickers, and shows surface analysis in the viewport. Code: `apps/cad/src/featureCreators.ts` (what a command
makes), `surfaceRules.ts` (pure editor rules), `FeatureOptions.tsx` (the forms), `packages/viewport/src/analysis*.ts` (analysis).
Tests: `surfaceRules.test.tsx`, `surfaceCreators.kernel.test.ts`, `surfaceSamples.kernel.test.ts`, `analysis.test.ts`.

## Commands

| Command | Key | Makes | Starts from |
|---|---|---|---|
| Loft (`add-loft`) | Shift+O | `loft {sketches:[a,b]}` solid | the two newest closed sketches no other feature uses |
| Lofted surface (`add-surface-loft`) | | `loft {surface:true}` | same, open or closed (all of one kind) |
| Sweep (`add-sweep`) | Shift+W | `sweep {sketch, path:{kind:'sketch',id}}` | newest unused closed sketch (profile), newest unused open sketch (path) |
| Sweep surface (`add-sweep-surface`) | | `sweepSurface {profile, path, frame:'tangent', tolerance}` | the selected curve or newest open sketch (path), the closed sketch before it (profile) |
| Blend surface (`add-blend-surface`) | | `blendSurface {faces, radius, tolerance}` | two picked faces |
| Planar / Extruded / Revolved surface | | existing | closed sketch / any curves / sketch with axis line |
| Fill surface (`add-fill`) | Shift+I | `fill {edges, continuity:'G0', merge:true}` | picked edges (edge mode), else the first open loop of the surface selected in the tree or owning a picked face |
| Extend surface (`add-extend`) | Shift+X | `extend {edges, distance, shape}` (`shape`: `same` by default, `linear` or `reflective` on free-form sheets; `soft` is built by the kernel but withheld in the editor until the owner decides what it should mean) | picked border edge, else the first open edge of the surface |
| Trim surface | | `trimSurface` | see mapping below |
| Knit | | `knit {surfaces, solid:false}` | see mapping below |
| Thicken, Delete face | | existing | surface of a picked face / picked faces |

Every command opens the Editor on the new feature (draft and confirm, live preview, one undo step). Each has an icon and a
ribbon tooltip with a sentence (`tip.<id>` in `locales/en.ts`, `Command.tip` in the ribbon, `hint` on `Tip`).

## Selection to feature

A surface face or edge is named `<feature>.…`, so a picked face or edge tells which surface body it belongs to
(`surfacesInSelection`). The target of Trim, Knit, Thicken, Fill and Extend is the surface selected in the tree, else the first
surface a picked face or edge belongs to, else the last surface feature.

- Trim: faces of two surfaces: the first is trimmed by the second (`toolSurface`). A surface face plus a solid face: the solid
  face's plane trims it. Otherwise another surface, else the last reference plane.
- Knit: the surfaces the picked faces belong to, else the tree one, else all.
- Edge lists (Fill, Extend, Fillet...) take border edges of sheets (one face) as well as inner edges (two faces); the kernel
  reference is `{faces:[...], at:[x,y,z]}`.

## Editors (`FeatureOptions.tsx`, rules in `surfaceRules.ts`)

- Loft: ordered profile list (drop-down per row, up / down / remove, add; at least two), guide curves (open sketches, `guides:[{sketch}]`),
  Make a surface, Add / Cut, start and end tension (`startNormal`, `endNormal`, 0 = free).
- Sweep: profile drop-down (closed sketches), path drop-down (open sketches), guide curves as `{kind:'sketchCurve', sketch, entity}`
  (the guide must be as long as the path: `sweepGuideShort`), twist (not with guides), Add / Cut.
- Fill: continuity G0 to G3, fairing (smooth net, thin plate, curvature, variation), merge; edges through the generic list with Use selection.
- Extend: distance. Knit: a check per surface body, Make a solid. Trim: surface, trimmed by (a plane picked on a face, or a surface), flip, mutual.

## Surface analysis

Display menu > Surface analysis, and Evaluate tab commands (`analysis-zebra` Alt+Z, `analysis-gaussian`, `analysis-mean`,
`analysis-draft` Alt+D, `analysis-comb` Alt+C). Viewer-only and per session, like the look; never saved in the part.

- Zebra stripes: a fragment-shader hook on the body material (reflection of the view vector, stripes along world Y); density slider.
- Gaussian and mean curvature: principal curvatures per vertex from the kernel's vertex normals (shape operator per triangle,
  area-weighted over the face), blue to white to red, scale = 95th percentile of the absolute value; the legend shows the range.
  A sphere of radius R reads 1/R in both. Sheet normals have no outside, so the sign of mean curvature on a sheet follows its normal.
- Draft: colour by the angle of each face to a pull direction (+-X, Y, Z): green draft at least the minimum, red less than that, blue
  faces the other mould half. The default pull is +Y (the app is Y up).
- Curvature comb: teeth along edges and sketch curves, length proportional to curvature, the longest 12 percent of the model size
  times the Comb size slider, plus a line through the tooth tips.
- Hidden-line and wireframe styles draw no faces, so only the comb shows there.
- Control net (Evaluate > Surface analysis > Control net, `analysis-net`): pick a face and the kernel's `freeformNet` gives the net the Freeform feature would rebuild it as (settings 3, 3, 2, 2 or the four fields in the card), with Keep as Freeform turning dragged moves into a Freeform feature (outer-ring points never move); where that is refused (periodic, rational, too fine) `surfaceNet` gives the face's own net, picture only. `surfaceNet` gives its exact net
  (a fitted one for a face that is not exactly one patch, with the fit deviation shown). The net is drawn as a cage; dragging a point
  (in the view plane, or along X, Y or Z) redraws the surface from the moved net with the kernel's `netCurvature` (17 x 17 samples
  while moving, 33 x 33 on release), coloured as the mean or Gaussian map with the scale of the net as it was before the drag.
  Preview only: the part is not changed, Esc cancels a drag and Put the points back restores the net. Code: `netEdit.ts`,
  `useNetEdit.ts`, `NetBar.tsx`, `packages/viewport/src/netmesh.ts`.

## Not done

- Surface sweep: the kernel answers `TODO(rebuild): surface sweep`; no command.
- No kernel support yet for surfaceOffset, cutWithSurface, projectCurve, splitLine (all answer `TODO(rebuild) ... needs ck-ops`), so no creators.
- Extend takes one border edge per feature: several adjacent edges answer `extendNotBoundary`. A free-form (spline) sheet that
  still has its four original sides extends in the shape chosen (Same as the surface, Straight, Mirrored); too long a distance
  answers `extendFolds` ("curls back", "turns over", "breaks down") and the refusal says to shorten it. A shape other than
  Same on a plane, cylinder or extrusion answers `notImplemented`.
- fill guide curves and strength, freeform control-net handles, editCurve and rebuildFace editors, curve-driven pattern: no UI yet.
  Freeform and editCurve need handle editing in the viewport.
- Analysis is on the displayed mesh (tessellation), not exact surfaces; continuity (G1/G2) between faces is shown by the Continuity check (Evaluate > Surface analysis), which asks the kernel; see docs/view-tools.md.

Screenshots: `docs/img/analysis-zebra.png`, `analysis-mean.png`, `analysis-draft.png`, `analysis-comb.png`, `editor-loft.png`.
