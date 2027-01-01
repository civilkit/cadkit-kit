# CadKit

Parametric CAD in the browser, with a verifiable kernel and a scriptable, agent-friendly interface.

![CadKit editing a mounting plate: feature tree on the left, an open sketch with its toolbar and a context menu](docs/img/hero.png)

![Short clip: handles on a feature, a plane context menu, and an open sketch with its toolbar](docs/img/demo.gif)

CadKit is a parametric CAD application by CivilKit. It runs in a web browser (and installs as a PWA, or as a
native desktop app for macOS, Windows, and Linux). A part is a feature tree saved as a `.ckpart` file; the CadKit kernel, a Rust/WebAssembly B-rep
kernel kept in a separate repository, rebuilds it on every edit. Everything the app does can also be driven
from scripts or by an AI agent.

- Live app: <https://civilkit.io/cad/>
- User guide: <https://civilkit.io/docs/cad/>
- What's new: <https://civilkit.io/cad/whats-new/>
- Kernel repository: <https://github.com/civilkit/cadkit-kernel>

## What it does

- **Modelling:** sketch (lines, arcs, circles, splines, text, equation curves, 3D sketches) with constraints and
  dimensions; extrude, revolve, sweep and loft; fillet, chamfer, shell and draft; ribs; split body and lip
  joint for two-part cases and moulds; holes and threads; linear and circular patterns in any direction or about
  any axis, path patterns, mirror and scale; surfacing; sheet metal; frames and cut lists.
- **History:** an editable feature tree with rollback, undo and redo, equations and variables, configurations,
  broken-reference survival (sketches, planes and axes hold their last known position when an upstream
  reference disappears so downstream features stay intact and can be reattached), and several documents in tabs.
- **Assemblies:** parts placed with face mates or single-mate **Mate connectors** (named coordinate frames with Fastened, Revolute, Slider, Cylindrical, and Planar joints), degrees-of-freedom reporting, bill of materials, exploded views, motion studies, and drawings (PDF, SVG, DXF).
- **Checking:** measure, inspect, geometry checks and design checks against rules you choose, including an
  undercut check for two-part injection moulds.
- **Library, wizards and plugins:** sample parts, catalog parts, parametric wizards for gears, propellers, turbo
  impellers, bearings, screws, washers, nuts, standoffs, heat-set inserts, springs, corner holes and knurls,
  Add fastener to hole, sandboxed plugins (including SolidCraft WASM plugin zips) with direct 3D viewport
  picking, arbitrary-axis cylinders/cones, PBR materials/presets, and plugin-declared hinge/slide motion sliders,
  and a searchable **Community Package Hub** (`ck-hub` v1 JSON registry format) with SPDX license badges, SHA-256
  verification, custom registry URLs with offline cache fallback, and one-click library/plugin install.
- **Import:** STEP (AP214/AP242 with body colours, names, and assembly placements), SolidWorks parts (`.sldprt`), SketchUp (`.skp`), STL, OBJ, GLB and 3MF (as reference
  meshes), FreeCAD (`.FCStd`), SolidCraft files, and DXF and SVG as sketch geometry. What each import keeps and loses is listed in the guide.
- **Export:** STEP (AP214/AP242 with body colours and names), STL, OBJ, 3MF (including a Print Plate layout dialog with printer bed presets, auto-lay-flat, 2D bin-packing, and one-click Send to Slicer in the desktop app), glTF binary (`.glb`), USDZ (Apple AR / Quick Look), standalone offline HTML 3D viewer (`.html`), URDF robotics bundles (`.zip` with `.urdf` and metre-scaled STL meshes), DXF, and drawings as PDF, SVG or DXF.
- **Scripting and agents:** a script language (the Script tab, including opt-in implicit boolean fusion via `autoFuse(true)` / `fuseIntersecting()`), a local MCP server so an AI assistant can build
  and inspect parts (including read-only measure, clearance, interference, thickness, draft and manufacturing
  checks), and an optional agent link that lets an MCP assistant read, take pictures of and (if you
  allow it) change the part you have open. A chat panel in the app runs Claude Code on your own
  login through the local service, so you can ask for a change in words (see the guide, "Chat").

Limits and known gaps are in the guide ("Limits and known gaps"). The app is in English only.

## Use it

- **In the browser:** open <https://civilkit.io/cad/>. Nothing to install; the kernel runs in your browser, so
  parts stay on your computer. The Install button in the browser installs it as an offline app.
- **Desktop app (macOS, Windows, Linux):** native Tauri builds (`.dmg` for Apple silicon and Intel Macs, `.msi`/`.exe` for Windows, and `.AppImage`/`.deb` for Linux) with the embedded native Rust kernel and `.ckpart` file associations, from the Releases page of this repository. Builds are unsigned, so the first start may need one confirmation step; see [The desktop app](https://civilkit.io/docs/cad/getting-started/desktop).
- **From an AI assistant:** see [Agents and the MCP server](https://civilkit.io/docs/cad/automation/mcp).
  Design notes are in `docs/agent-bridge.md` and `docs/agent-workflow.md`.
- **Headless CLI & Docker:** run `cadkit regen`, `cadkit check`, `cadkit export` (STEP, STL, OBJ, 3MF, GLB, URDF, USDZ, HTML), and `cadkit mcp` in CI pipelines or containers; see `docs/cli-docker.md` and `Dockerfile`.

## Layout

| path | what |
|---|---|
| `apps/cad` | the application (Preact, Vite): editor, panels, file handling, library browser |
| `packages/viewport` | the 3D viewport |
| `packages/sketch` | the 2D sketch editor |
| `packages/live-pull` | pulling a face: which number in the history moves it, and the frames of the drag (`docs/live-pull.md`) |
| `packages/script`, `packages/skill`, `packages/agent-tools`, `packages/agent-link`, `packages/mcp`, `packages/cli` | scripting, headless CLI and agent access |
| `packages/io`, `packages/fcstd`, `packages/f3d`, `packages/solidcraft`, `packages/snapshot`, `packages/viewdata` | importers, renders and view data |
| `packages/platform`, `packages/store`, `packages/ui`, `packages/i18n` | platform layer, state, components, strings |
| `desktop/` | the native desktop app shell for macOS, Windows, and Linux (Tauri) |
| `guide/` | the user guide (mdBook sources) |
| `docs/` | design notes per feature |
| `tools/`, `e2e/`, `scripts/` | build, release and check scripts; end-to-end tests |

## Build and run

The kit expects the kernel checkout as a sibling folder named `kernel`:

```
parent/
  kernel/    the CadKit kernel repository
  kit/       this repository
```

Set `CK_REBUILD` to use another location.

```
npm install
npm run typecheck
npm test                       # unit tests
CK_WASM=<ck_wasm.wasm> npm run test:kernel   # tests that run the real kernel
npm run dev                    # development server
npm run build:pages            # static site into dist-pages
```

The kernel wasm is built in the kernel repository
(`cargo build -p ck-wasm --target wasm32-unknown-unknown --profile fast`) and copied to
`apps/cad/public/kernel/ck_wasm.wasm`, or passed with `WASM_SRC` to `build:pages`. Environment switches are
named `CK_*`. Node 22 is required.

## Files

Parts are saved as `.ckpart`: one JSON document (format name `ck-part`), optionally gzip-compressed
(`.ckpart.gz`). It stores the feature list, not the faces, so a part stays editable after reopening. Files
saved by earlier versions still open. See "File formats at a glance" in the guide.

## Licence

MIT OR Apache-2.0 (`LICENSE-MIT`, `LICENSE-APACHE`). Third-party material and its licences are in
`THIRD_PARTY.md`.
