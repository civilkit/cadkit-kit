# Verifying Sand3D / Python CAD Models (`tools/verify_pycad.mjs`)

Before handing off or publishing a parametric Sand3D (`.py`) part or articulated assembly, run the 5-gate verification CLI against the real B-rep kernel:

```bash
CK_WASM=<path/to/ck_wasm.wasm> node tools/verify_pycad.mjs path/to/model.py \
  --shots ./shots \
  --closeup 96,0,64,45:lower_shock \
  --closeup 124,0,76,55:knuckle
```

## The 5 Automated Gates

1. **Gate 1 — Translation & Zero-Skip:** Runs `importPyCad()` and fails if any Sand3D statement was skipped (`--allow-skipped` overrides).
2. **Gate 2 — Per-Component & Full-Assembly Kernel Regen + Validation:** Opens and regenerates every `insertPart` component individually (so a single broken feature never hides behind a generic `insertPartErrors` message), then regenerates and calls `validate()` on the full assembly.
3. **Gate 3 — Volume & Bounding-Box Sanity:** Confirms every component and the final assembly have positive solid volume and prints per-component `z=[min..max]` ranges so ground-contact and ground-clearance errors are caught immediately.
4. **Gate 4 — Swept Kinematic Motion & Contact Collision Check:** Calls `solvePoses(..., { contact: true })` across sampled frames of every Motion study, failing on any missing driver, unsolved frame, or inter-part collision (`contact !== null`).
5. **Gate 5 — Multi-Angle Visual Self-Inspection:** Uses `@kit/snapshot` (`snapshotOf`) to render `orthos.png` (Top / Front / Right / Iso engineering sheet), `iso_front.png`, `iso_back.png`, and any `--closeup` joint views.

## Mechanical Realism Checklist (for Visual Review of Gate 5 PNGs)

- **Ground contact & clearance:** Wheels/tyres/feet sit at `z = 0`; subframes and housings have realistic ground clearance above `z = 0`.
- **No floating hardware:** Every clevis, bracket, shock eyelet, bolt, and mount sits on solid material—never hovering over a weight-relief cutout or in mid-air.
- **Shared anchor coordinates:** Parent clevises and child eyelets/bosses are derived from the same shared coordinate tuple, and moving clearances are computed from explicit `Z_MIN = PARENT_Z_MAX + CLEARANCE` formulas.
- **Zero grazing booleans:** Avoid exact coplanar faces between stacked boolean solids; embed mating pads cleanly by 0.5–1 mm or keep an explicit air gap.
- **Untwisted lofts & correct blade orientation:** Check `orthos.png` and `iso_front.png` to confirm lofted shrouds have smooth seams and radial blades/spokes fan in the intended plane.
