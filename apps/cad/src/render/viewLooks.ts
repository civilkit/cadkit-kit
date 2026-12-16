// The looks the viewport draws, resolved into what the renderers' GLB carries: the part appearance (Display > Appearance: colour,
// material preset, PBR values, opacity, clear coat) under each body's own look, and the face-level looks (document faceAppearance
// entries resolved to faces, overlaid by an imported file's own face colours).
import type { Appearance, ProceduralLook } from '@kit/viewport';
import { lookMaterial, materialParams } from '@kit/viewport';
import { readBodyFields, resolveFaceLooks, type BodyLookSpec } from '../bodies';

/** Apply the part appearance to the body rows, as the viewport's shared material does: a body's own colour, opacity, finish or PBR
 *  values win; the rest comes from the part's appearance. Clear coat is the body's, else the part appearance's. The procedural
 *  wood grain (when it is on) rides on the row as `wood`: the previews bake it into a texture (previewTextures.ts). */
export function applyPartAppearance<T extends { look: BodyLookSpec }>(rows: readonly T[], appearance: Appearance): Array<T & { wood?: ProceduralLook }> {
  const wood = appearance.look && appearance.look.kind === 'wood' && !appearance.look.off ? appearance.look : undefined;
  const pbr = appearance.pbr ?? {};
  const preset = materialParams(appearance.material);
  const baseColor = appearance.color;
  const baseOpacity = pbr.opacity ?? preset.opacity;
  const baseMetal = pbr.metalness ?? preset.metalness;
  const baseRough = pbr.roughness ?? preset.roughness;
  const baseCoat = pbr.clearcoat ?? 0;
  return rows.map((r) => {
    const lm = lookMaterial(r.look);
    const coat = r.look.clearcoat ?? baseCoat;
    const look: BodyLookSpec = {
      ...r.look,
      color: r.look.color ?? baseColor,
      opacity: r.look.opacity ?? baseOpacity,
      metallic: lm.metalness ?? baseMetal,
      roughness: lm.roughness ?? baseRough,
      ...(coat > 0 ? { clearcoat: coat } : {}),
    };
    return { ...r, look, ...(wood ? { wood } : {}) };
  });
}

/** The face-level looks the view draws: the document's faceAppearance entries (exact names and prefixes) resolved to the faces that
 *  exist, overlaid by an imported file's face colours (`extra`). */
export function viewFaceLooks(doc: unknown, rows: readonly { faces: string[] }[], extra?: Record<string, BodyLookSpec>): Record<string, BodyLookSpec> {
  const docFaces = resolveFaceLooks(readBodyFields(doc).faceAppearance, rows.flatMap((r) => r.faces));
  return extra ? { ...docFaces, ...extra } : docFaces;
}
