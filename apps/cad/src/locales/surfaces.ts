// Strings of the Surfaces tab editors added or reworded in the panel audit (Dec 2026). Spread last in en.ts, so a key here wins.
export const surfaceStrings: Record<string, string> = {
  'opt.fill.singleOnlyG0': 'A single face is flat or ruled, so it meets curved neighbours at G0 only. Choose N-sided for a tangent (G1) patch.',
  'opt.fill.reached': 'Reached {reached}, not {asked}: at a corner the patch cannot be tangent to both faces (up to {angle}° off).',
  'opt.surface.depth': 'Depth', 'opt.surface.angle': 'Angle', 'opt.surface.flip': 'Flip direction',
  'opt.section.offsetSurface': 'Offset', 'opt.offsetSurface.surface': 'Surface', 'opt.offsetSurface.distance': 'Distance',
  'opt.offsetSurface.flip': 'Other side', 'opt.offsetSurface.keep': 'Keep the source surface',
  'opt.section.match': 'Match', 'opt.match.continuity': 'Continuity', 'opt.match.scope': 'Rows that move', 'opt.match.tangentMode': 'Tangent mode',
  'opt.match.help': 'The target sheet is reshaped near its edge to meet the reference face; the reference never moves. Rows that move: how many rows of control points next to the edge may change (blank: the fewest the continuity needs). More rows spread the change further into the sheet.',
  'opt.match.reached': 'Reached {reached} (gap {gap} mm, angle {angle}°).',
  'opt.match.short': 'Reached {reached}, not {asked} (gap {gap} mm, angle {angle}°). Allow more rows to move.',
  'opt.thicken.side': 'Side',
  'opt.section.extent': 'Extent',
};
