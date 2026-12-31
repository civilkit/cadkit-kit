# Materials and appearance

This chapter covers how a part is made of a material, how it is coloured and finished on screen, the display styles and the Display menu, lighting and background, hiding things, and the Bodies list where each body gets its own colour, opacity and finish.

Two things are easy to confuse, so here is the rule up front:

- The **material** is part of the file. It sets the density used for mass, and it sets the colour and finish of the part unless you override them.
- A **colour or finish you pick in the Display menu** is a viewing choice kept in your browser, not in the part file. **Colours set in the Bodies list** are saved with the part.

## The material

The first row of the feature tree reads "Material: steel" (or whatever the part uses), with a colour chip. Click it, press Enter or F2 on it, or use the pencil that shows when you point at it. The Material editor opens in the left panel, with **OK** and **Cancel**. Enter applies and Escape cancels.

1. Type in the search box, or scroll the list. Materials are grouped as Steel, Aluminium, Copper alloys, Titanium, Cast iron, Plastics, Wood, Rubber, Glass, Concrete and Custom. Search matches a word of the name, the category, the standard, the grade or the region code (`s355`, `a992`, `en 10025`, `au`). Inside Steel the general steels come first, then the grades of the standards, grouped by region and standard.
2. Click a material. The editor shows a swatch, its density, a default colour and, where usual, Young's modulus, Poisson's ratio and yield strength, and the mass of the current part at that density ("was ..." shows the mass it has now). Steel grades from the standards also show ultimate strength, shear modulus, thermal expansion, the standard and grade, and the region, with a line saying whether the strengths were verified.
3. Press **OK** to apply it.

The values are textbook figures that are good for estimating mass. They are not for certifying a design.

### Woods and panels

The **Wood** category lists ten solid woods (birch, cedar, cherry, Douglas fir, eucalyptus, maple, oak, pine, teak and walnut) and seven panels (MDF, chipboard P5, OSB/3, and birch, eucalyptus, pine and spruce plywood). Each solid wood has its density at about 12% moisture and its stiffness along the grain from a named source (the species and a link are in the material's note), and its own colour. A part with a solid wood material shows growth rings and fine streaks in a darker tone of that colour, running along the longest side of the part; the panels have no grain. The panels are marked **unverified**: their figures are typical manufacturer values until each is checked against its product standard.

### Surface controls

The **Display** menu's appearance section has a **Surface** group under the material list. **Roughness**, **Metalness** and **Clear coat** change how the part catches the light: a rough surface spreads the reflection, a metallic one tints it with the part's colour, and a clear coat adds a thin glossy layer on top (a varnished wood, a painted panel). Each slider starts at what the chosen material gives, and a value you change is kept for the part, so choosing another material later does not undo it.

Tick **Wood grain** to draw growth rings on any part (a solid wood material has it already). **Ring spacing** is the distance between rings in millimetres, **Grain contrast** how dark they are (0 gives a plain surface), **Grain colour** the colour of the dark rings, and **Grain direction** the axis the grain runs along (by default the longest side of the part). Untick it to turn the grain off, even for a wood. **Reset surface** removes all of these changes. The settings are kept on this device, with the part's colour and material, and are not saved in the part file.

### Textures from Poly Haven

Under the Surface group, **Choose a texture...** opens a list of wood textures from the [Poly Haven](https://polyhaven.com) library (search by name; the thumbnail shows the look). Pick one and the part is drawn with it: the colour image and, when the texture has them, its roughness image and its normal map, projected onto the part from the three axes, so it works on any shape without texture coordinates. The texture in use sits in one **Texture** block: its picture and name, **Change**, and a cross (**Remove texture**) that goes back to the colour and the grain. Under it, **Texture size** sets how large one tile of the image is in millimetres (it starts at the real size of the sheet the texture was photographed from), and **Relief** sets how strongly the texture's normal map (its fine bumps and grooves, shown by the light) is drawn, from 0 (flat) to 1 (strong, the middle is the texture as photographed). The author is credited under the texture. Poly Haven textures are public domain (CC0), so they may be used in any work.

Textures come from the internet, so they depend on **Settings > General > Use online libraries**, which is **off** until you turn it on (or press **Allow online libraries** in the list). With it off the app contacts nothing; with it on it contacts `api.polyhaven.com`, `dl.polyhaven.org` and `cdn.polyhaven.com` and sends only which texture you are looking at, never your part. Each downloaded texture (about 1.5 MB at 1K) is kept in the browser, up to 120 MB with the oldest removed first, so a part that uses it still shows it offline; **Clear downloaded textures** in the same Settings section empties the cache. A part opened on a computer that has not downloaded its texture shows its plain colour until online libraries are on. A texture chosen for the whole part is remembered on this device with the part's other appearance settings, not in the part file. A texture on a body is saved with the part.

### Use your own picture

In the list that **Choose a texture...** opens, **Use my own picture...** takes a PNG, JPEG or WebP file of up to 12 MB and draws it the same way as a library texture. A picture more than 2048 pixels on its longest side, or over 1.5 MB, is made smaller to keep the part file small. Each tile starts at 400 mm: change it with **Texture size**.

Under your picture, **Normal map** and **Roughness map** each have **Add**; a map that is set shows as a small picture with a cross that takes it off again. A normal map (OpenGL convention, green pointing up) gives fine bumps and grooves at the strength **Relief** sets. A roughness map makes some areas glossier than others.

Your pictures are saved in the part file, so they need no online library and go wherever the part goes. A texture on a body is saved with that body's appearance. A texture chosen for the whole part is remembered only in this browser, like the part's other appearance settings, so on another computer the picture is in the file but has to be picked again.

A large surface can show the same knot or speck again and again in rows. Tick **Hide the repeat pattern** (for any texture, yours or a library one) and patches of the picture are shifted and blended so the grid is gone; the tile keeps its size and a grain keeps its direction. It suits irregular surfaces (wood, stone, concrete), not regular patterns such as bricks or tiles, whose joints would no longer line up. Photo preview bakes it into a larger texture, so the exact spots there differ from the 3D view.

The cross beside the name (**Remove texture**) stops drawing it and keeps the picture in the file. **Delete from file**, in the **…** menu at the end of that row, takes it out of the part.

## Steel grades from the standards

The Steel category holds fifteen grades from standards, with fy (yield), fu (ultimate), E, G, Poisson's ratio, density and, where known, thermal expansion:

| Region | Grades |
| --- | --- |
| Europe | EN 10025-2 S235, S275, S355; EN 10210 S355J2H (hot-finished); EN 10219 S355J2H (cold-formed) |
| United States | ASTM A36, A992, A572 Gr 50, A53 Gr B, A500 Gr B and Gr C (round and shaped each) |
| Australia | AS/NZS 3679.1 grade 300 and 350 |

Strengths are minimum values in MPa (US figures are the ksi values converted: 36 ksi is 250 MPa). For thickness-dependent grades the figure is the thinnest band (S355: 355 MPa up to 16 mm); the note under the values says how it falls with thickness. **The Australian yields (280 and 330 MPa) are conservative lower bounds**, not a per-thickness table: the mill catalogue shows 280 to 320 MPa for 300PLUS and 340 to 360 MPa for grade 350 depending on flange or web thickness, so design yield depends on thickness.

A grade wears an **unverified** badge when a value rests on one secondary source or the editions of the standard disagree: ASTM A53 Gr B, ASTM A500 Gr C round and the two Australian grades. For A500 Gr C round the older editions give 46 ksi (315 MPa), which is the stored yield; the 2021 revision is reported to give 50 ksi (345 MPa) for all shapes, which the editor shows as "Yield strength, other edition". Check the current edition of the standard before relying on either. US elastic constants (E 200 GPa, G 77.2 GPa) are the AISC 360 values and US thermal expansion is not given. Sources are listed in [Frame stock data and sources](../modelling/frame-stock-data.md#materials).

Files that name a material by name keep working: "Mild steel", "steel" and the other general entries are unchanged, and the new grades are looked up by their names (for example `ASTM A992`, `EN 10025-2 S355`) or ids.

**Custom material...** takes a name, a density and a colour. Custom materials are stored in your browser and listed under Custom with a remove button. A custom name cannot be the same as a built-in one. A file that names a custom material keeps the name when you open it on another computer, but there the material is unknown: Mass properties then asks for a density.

**Use material colour** (on by default) lets the material colour the part. Turn it off and bodies take the default colour.

Changing the material is one undo step. It does not appear as a row in the History log, but Ctrl+Z undoes it in order with your other edits. The material is saved in the file, so Save and autosave pick it up.

## What the material changes on screen

The part is drawn in the colour and finish of its material: steel as a light cool grey with a satin metal look, brass warm and metallic, plastics glossy, rubber and gasket material matte, glass translucent. A colour you pick in Display > Appearance wins over the material colour. Choosing the default grey does not count as an override.

In an assembly each component carries its own material, so each is drawn in its own colour and finish. To override one component, select a face of it, then open the Display menu: the Appearance heading names the component ("Appearance of &lt;name&gt;"), and the change applies to that component only.

## The Display menu

The **Display** button sits on the viewport (and on the View tab). It is the one place for everything about how the model looks. The panel is frosted glass over the viewport and holds, from the top:

| Section | Controls |
|---|---|
| Saved views | Your named views (see [Saved views](../getting-started/navigation.md#saved-views)). |
| Style | A row of five buttons: Shaded, Shaded with edges, Wireframe, Hidden lines and Ghost (an Opacity slider appears for Ghost), then Edge width (Thin, Medium, Bold) and a Silhouette outline switch. |
| Scene | Round swatches for the Background (Theme, Light, Dark, Gradient), four lighting presets, a Light strength slider (0.3 to 2), round swatches for the Sky (dawn, noon, dusk, night and a CATIA-style plum-to-magenta backdrop) and the body Shader (Standard, Metallic, Edge only, Piano black, Zebra), and a Reflections switch. |
| Appearance | A line saying what it applies to, then colour, finish and more. See below. |
| Analysis | Surface analysis modes (zebra stripes, curvature, draft). |
| Show | Switches for Edges, Sketches, Curves, Planes, Axes, Grid, Relations, Overall size, Threads and Design issues. While a sketch is open the sketch's own show switches appear here too. |

A **Show all** button appears when something is hidden. Layers you switch off in Show are only hidden from view; the model is not changed.

### What the Appearance section applies to

The first line of the Appearance section tells you:

- **Applies to: Whole part (default)** when nothing is selected. Colour and material set the part's default look, as before.
- **Applies to: 1 selected body** or **Applies to: N selected bodies** when you have selected bodies, whether by clicking in the model (a face or edge of a body selects its body) or in the Bodies tab. Colour, finish, opacity and roughness then change those bodies only. They write the same per-body appearance as the Bodies tab, so both always show the same thing and the change is saved with the part.
- When the selected bodies differ in a setting, that setting reads **Mixed** and no swatch is lit. Picking a value sets it on all of them. **Reset to part default** clears the per-body look.
- In an assembly, with a component selected, the line names the component and the section works as before.

![The Display panel in dark and light glass: style row, scene swatches and the Appearance section.](../img/display-menu.png)

The View ribbon tab no longer repeats these controls. It keeps **Views** (standard views, Fit, Projection, Up axis, Turntable), **Show** (Hide, Show all, Face history) and one **Display** button that opens this panel. The style, lighting, background, shader, sky and layer commands still exist with the same shortcuts (Alt+1 to Alt+5 for the styles) and in the command search.

### Display styles

| Style | Shortcut | What you see |
|---|---|---|
| Shaded | Alt+1 | Lit faces, no edge lines. |
| Shaded with edges | Alt+2 | Lit faces and edge lines (default). The Edges layer controls the lines. |
| Wireframe | Alt+3 | Edge lines only; hidden edges are drawn faint. You can still pick faces. |
| Hidden lines removed | Alt+4 | Flat white faces with black edges. |
| Ghost | Alt+5 | Translucent faces; set how transparent with the Opacity slider. |

Picking and hover highlights work in every style. While you edit a sketch, the body is faded to a quarter of its opacity and comes back when the sketch closes.

### Lighting and background

| Preset | Look |
|---|---|
| Studio (default) | Soft highlights and reflections on metal. The highlights stay fixed to the screen as you turn the part. |
| Flat | Even light, no reflections. |
| High contrast | One strong light, little fill. |
| Technical | Every face matte white with black edges and soft light, close to a drawing. Per-component colours are not shown. |

Light strength scales every light. With Reflections off, metals lose their metal look, and the Flat and Technical presets never have it. The default background is the gradient, which follows the light or dark theme.

Under the presets, **Choose an environment...** replaces the built-in studio light with a real-world light environment (an HDRI) from the [Poly Haven](https://polyhaven.com) library, so metal and varnish reflect a room, a street or a sky instead of the studio softboxes. The list has thumbnails and a search, and **Studio (built in)** goes back to the default. Only the reflections and the image based light change, not the background. An environment has the same rules as a texture: it needs **Settings > General > Use online libraries** (off until you turn it on), only the 1K version (about 1.5 MB) is downloaded, it is kept in the same browser cache with the same 120 MB limit, and the author is credited under the choice. The Flat preset and the Reflections switch still turn the reflections off. The choice is kept on this device with the other display settings.

**Studio render.** The Background menu also holds **Studio render (shadow and AO when still)**, off by default. It gives the shaded view a light neutral backdrop, a soft contact shadow under the part, smoothed shading on curved faces and, once the view has stopped moving for a moment, ambient occlusion in the creases. While it is on the edge lines and the sketch, curve, plane and axis markings are hidden; **Studio: faint edges** and **Studio: normal edges** bring the edge lines back (the default is **Studio: no edges**), and a sketch you are editing is always drawn. It works only with the Shaded and Shaded with edges styles, and is paused in a section view and in the analysis views. If the frames get slow it turns itself off until the page is reloaded. It changes the picture only, not the part, the drawings or the exports.

### Shaders and sky

The **View** tab has a **Shader** menu and a **Sky** menu in the Appearance group. Both only change how the part is shown; nothing is saved in the part.

| Shader | Shows |
|---|---|
| Standard | Puts back the look you had before you picked a shader (your colour, style and lighting). |
| Metallic | Polished metal under High contrast light. |
| Edge only | The edges alone, no faces (the Wireframe style). |
| Piano black | Glossy black lacquer, a good way to judge reflections. |
| Zebra | Zebra stripes, the same as Evaluate > Surface analysis > Zebra stripes. |

**Sky** paints the background as a sky for dawn, noon, dusk or night. Pick the same one again to turn it off. Standard also clears the sky. The sky changes the backdrop only; the lighting stays the preset you chose.

### Edges and silhouette

Edge lines are drawn at a fixed pixel width (Thin by default) in a colour darker than the faces. The **Silhouette outline** (on by default) also outlines the rim of curved faces where no edge line lies. It is switched off in a section view, in Wireframe and Ghost, and for translucent bodies.

## Hide and show

Press **H** to hide the body of the selected faces, or the selected sketch, plane or curve. Press **Alt+H**, or the **Show all** button, to show everything again. A hidden body cannot be picked. Hiding is for the session only and is not saved.

The eye on a row in the feature tree hides exactly what that feature made, in the view only. The row dims and shows a closed eye; click it again to restore. Nothing is rebuilt. Suppress is a separate button on the row and does rebuild the model.

## The Bodies list

A part can hold several bodies. The **Bodies** tab of the left panel lists them, one row per body, ordered by the feature that made it. Each row shows an eye, a colour swatch, the name and the volume.

| Control | What it does |
|---|---|
| Eye (or Space on a focused row) | Hides or shows the body. |
| Row click | Selects the body. Shift or Ctrl adds to the selection. Clicking a face in the model selects its body row. |
| Double-click or F2 | Renames the body. |
| Isolate button | Hides every other body. Press it again to show all. |
| Show all / Hide others | Show everything, or keep only the selected bodies. |
| Copy, Delete, Join, Cut, Intersect | Edit the bodies themselves. See [Bodies and combining](../modelling/bodies.md). |

Below the list, the selected body has an **Appearance** group:

| Control | What it does |
|---|---|
| Colour | The body's colour. |
| Opacity | 5 to 100 percent. A body below 100 percent is drawn in a separate transparent pass. |
| Finish | Part material (no override), Matte, Plastic, Chrome, Glass or Brushed metal. |
| Metallic, Roughness | Fine control over the finish. |
| Clear coat | 0 to 100 percent: a thin glossy layer on top of this body only (a varnished or painted body next to a bare one). |
| Choose a texture... | A [Poly Haven](https://polyhaven.com) texture on this body only, with its size, relief and the author's credit, the same as the part's texture under [Textures from Poly Haven](#textures-from-poly-haven). It needs **Use online libraries** like any other texture. |
| Glass, Chrome, Reset | Presets, and a button that removes the override (the clear coat and the texture too). |

A body with a texture or a clear coat is drawn on its own, so a texture shows only on a body that is not see-through (a body below 100 percent opacity keeps its plain colour), and while a section view or a surface analysis (zebra, curvature, draft) is on, such a body is drawn with the colour and finish only. Textures and clear coats are set per body, not per face. Appearance set here is saved with the part and is not an undo step. Very clear bodies (below about a third opaque) are skipped by a click when something lies behind them, so you can pick what you see through the glass.

![The Bodies tab with several bodies listed and one body selected after choosing the Glass preset, with its Appearance group visible.](../img/bodies-glass.png)

## Photo preview

**View > Render > Photo preview** (also in the command search) draws a ray-traced picture of the current view over the 3D view. It uses WebGPU, the same studio light as the 3D view and Neutral tone mapping, so metal, colours and the background look like the viewport.

The bar at the top of the view shows the sample count and a spinner while it traces, a green check when the picture is ready, the quality, **Save PNG** and **Close**. While it is on, the **Rendering properties** panel opens as the **Render** tab on the left:

| Setting | Choices |
|---|---|
| Look | **Studio** (the light studio: the part as the viewport draws it) or **Dark studio** (a dark navy-to-slate backdrop with a soft pool of light around the part, a large soft key light and a cool fill). Dark studio changes only the backdrop and the lighting: every part keeps its own colour, finish and texture. It hides the Environment choice. |
| Quality | **Fast** (8 samples), **Standard** (16 samples, the default), **High** (32 samples). |
| Resolution | **Display (screen pixels)**: traces at the screen's own pixels so text stays sharp (up to 9 megapixels); **Fast**: long side at most 2400 px. Changing it restarts the preview. |
| Exposure | -2.0 to +2.0 EV. |
| Environment light | 20% to 200%. |
| Backdrop blur | How soft the studio backdrop is; the built-in Studio look is at least 40% (Dark studio has no minimum). |
| Ground | **Soft shadow** (the default: a floor that only shows the part's shadow), **None**, **White floor**, **Dark gloss floor** (reflects the part), or **Floor of the environment**, which lays the lower half of the environment picture flat so the part stands in the scene (choosing it sets **Backdrop blur** to 0, so the floor can be seen; with the built-in studio it stays at 40%). |
| Depth of field | Off by default; **Background blur** 1% to 20% of the picture's height. |
| Environment | With the Studio look: **Studio (built in)**, the scene environment set in the Display panel, or your own file. |
| Load HDRI | An `.hdr` or `.exr` panorama from your computer lights the picture and shows as its backdrop (sharp: **Backdrop blur** goes to 0). It is read in the browser, sent nowhere, not saved in the part and forgotten when the page is reloaded. |

While the preview is up a click on the picture only aims it (it sets the focus of **Depth of field**) and selects nothing. With nothing clicked, what is in the middle of the view is in focus; **Background blur** sets how soft the far background gets.

A click on a part also opens its look in the panel (the same controls as the **Bodies** tab: colour, opacity, finish, metallic, roughness, clear coat, texture). **Done** closes it. When other parts have the same shape (the same volume and face areas, wherever they stand; a mirrored copy counts), **All identical parts (×n)** gives them all this look and keeps them together while it is ticked.

Changing a setting keeps the last picture on screen: a quick 2-sample frame is drawn while you adjust, then the full picture once the setting has been still for a moment. A change to the model or to what the view shows (hidden parts and bodies, the exploded view, the pose, a texture) hides the overlay and renders the full picture when it has stopped changing. Moving or resizing the view turns the preview off; press **Photo preview** again for the new view. **Save PNG** writes the picture as it is shown. Surface bodies and the shown reference meshes (an imported STL, OBJ, GLB, 3MF or SketchUp mesh, with their colours, opacity and finish) are included as the view draws them. The procedural **Wood grain** look of Display > Appearance is followed too: the preview bakes the grain (ring spacing, contrast, grain colour and direction) into a wood texture for its renderer; a surface texture on a body still replaces the grain, as in the view.

### Video

**Video**, at the end of the Render tab, renders a ray-traced film of the model, one full picture a frame, and saves it:

- **Turntable**: the model turns once while the camera, lights and backdrop stay put. Set the **Length**.
- **Motion study**: the study chosen in the Motion tab, from start to end (greyed out until the model has one).

Choose the frames a second (12 or 24), the size (long side 1280 or 1920 px) and the file type. The bar and the panel show the frame being rendered, and **Cancel** stops it. Expect a few seconds a frame, so a short clip takes minutes; keep the tab in front. Closing Photo preview cancels the video.

## Render an image

**Export > Render image…** (also in the command search: type *render*) makes a picture of the part that looks more like a photo than the 3D view: light bounces between the bodies, metal reflects a soft studio around it, and the part casts a soft shadow on a floor. It is drawn from the direction you are looking at the part now, framed to fit, and saved as a PNG.

The **Look** setting chooses the light and backdrop: **Studio** (the soft light grey studio) or **Dark studio** (a dark navy-to-slate backdrop with a soft pool of light around the part, a large soft key light and a cool fill, and a soft shadow under the part). Every part keeps its own colour, finish and texture in both looks.

Where the browser offers WebGPU, the dialog renders on the graphics card with the same engine and look as Photo preview. Where it does not, or when the GPU renderer cannot start, it falls back to the processor renderer ([Jolteon](https://github.com/wrong-nebula/jolteon), MIT licence, built to WebAssembly, in a pool of workers) and says that it has.

The dialog has these settings:

| Setting | Choices |
|---|---|
| Quality | On the GPU: **Draft** (8 samples per pixel), **Standard** (16, the default) or **High** (32). On the processor: **Preview** (a quick look in seconds, not a final render: no floor or soft shadows, and metal looks flat; it ignores **Floor shadow**), **Realtime** (a fast studio look: soft edges, no floor shadow; the default), **Draft** (4 samples), **Standard** (12), **High** (32). More samples give less grain and take longer. |
| Look | On the GPU: **Studio** or **Dark studio** (the dark navy-to-slate backdrop with soft lights and a soft shadow under the part; every part keeps its own colour, finish and texture). The processor render always uses Studio. |
| Size | 1024, 1600 or 2048 pixels on the long side. |
| Shape | **4:3** (the part framed to fill the picture from the view's direction), or **Same as the view** (the shape and the exact camera of the 3D view on your screen). |
| Background | **Studio** (a soft light grey) or **Transparent** (a PNG with a see-through background, for putting the part on a page or slide). |
| Floor shadow | A floor under the part that shows only the part's shadow. |

Click **Render**. On the processor path the first render downloads the renderer (about 1 MB) and the browser keeps it, so later renders start straight away; the dialog says so until then (the GPU path downloads nothing). The dialog shows the progress (the sample count on the GPU, the time so far and an estimate on the processor); **Cancel** stops it. When it is done the picture is shown; **Save PNG** saves it, **Change settings** goes back to the settings.

What it uses: the visible bodies, each with its colour, finish, clear coat, texture and procedural Wood grain (a body with no colour of its own is the default light grey satin metal of the 3D view), its per-face looks, surface bodies (sheets), the shown reference meshes with their colours, opacity and finish, and the camera direction of the view. Hidden bodies and hidden reference meshes are left out, and sketches, edges and dimensions are not drawn. A see-through Glass finish is exported to the renderer as a physical glass surface (glTF transmission), so glass refracts and reflects instead of only blending.

How long it takes: on the GPU path the still is traced on the graphics card, usually in a few seconds (it depends on the graphics card, the part and the samples). On the processor path the picture is made in the background (the app stays usable); the path-traced qualities split the picture into tiles across a pool of workers, and the dialog shows a range for the chosen settings, scaled to the picture's pixels. Measured on an Apple M1 laptop with the coupling-sample sample at 1600 × 1200 on the processor:

| Quality | About |
|---|---|
| Preview | 1 to 2 seconds |
| Realtime | 3 to 6 seconds |
| Draft | 7 to 13 seconds |
| Standard | 17 to 30 seconds |
| High | 32 to 55 seconds |

A faster or slower computer changes this, and a bigger picture takes longer in proportion to its pixels. Preview uses a quicker kind of rendering (no path tracing), so it is for checking the view and the colours before a real render.

Limits:

- The GPU path needs WebGPU, and the processor path runs on the processor only (no graphics card), so the processor path is slower than the WebGPU Photo preview.
- The longest side is at most 2048 pixels, because the whole picture is held in the browser's memory (about 95 bytes a pixel); the GPU path traces it directly. A part with more than about 300,000 triangles gets a warning: it may be slow or run out of memory.
- The look is the renderer's own: it is lit by its studio light, not by the Display menu's lighting, background, shaders or sky, so it does not match the 3D view exactly. Plain opacity and glass transmission may still look a little different in a viewer.
- The processor renderer has no orthographic camera: an orthographic view is rendered in perspective (the dialog says so). The GPU path keeps an orthographic view as the 3D view draws it. A view from below the floor is raised to just above it when the floor is on.
- The part is framed to fill about two thirds of a 4:3 picture, seen from the direction of your view; the zoom of the view is not kept. **Same as the view** keeps the view's own framing and zoom.
- The processor renderer is [Jolteon](https://github.com/wrong-nebula/jolteon) (MIT licence), built to WebAssembly; the GPU path is the Photo preview's WebGPU path tracer.

## Limits

- Appearance changes, hiding and the Display menu are not undo steps.
- Per-face colours cannot be set in the Bodies list; scripts can set them (see [Scripting](../automation/scripting.md)).
- Colour and finish are not written to STEP, STL or DXF exports. See [Exporting](../files/export.md).
- A section view cuts opaque bodies only. Translucent bodies are not cut, and two translucent bodies that overlap are blended by the distance of their centres.
- Zebra and curvature analysis colour opaque bodies only.
- The 3D view has cast shadows and ambient occlusion only with **Studio render** on.
- Each browser keeps its own Display choices and custom materials.

## Next

- [Assemblies and mates](assemblies.md): materials of components.
- [Measure and inspect](../analysis/measure.md): mass from the density of the material.
- [Bodies and combining](../modelling/bodies.md)
- [Saving and opening](../files/files.md)
