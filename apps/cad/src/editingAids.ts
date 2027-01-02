// Whether the view offers its editing aids. One place, so that a tool which only reads the part (Measure) or one that owns the
// view (TriBall, Edit SubD) switches them off together.
export function editingAids(c: { handles: boolean; selectionStrip: boolean; livePull: boolean; otherTool: boolean; measuring: boolean; /** a feature card is open */ editing: boolean; /** the stress panel is open */ stress?: boolean }): { handles: boolean; strip: boolean; livePull: boolean } {
  const free = !c.otherTool && !c.measuring;
  return { handles: !c.otherTool && (c.editing || !c.measuring) && c.handles, strip: free && c.selectionStrip, livePull: free && !c.stress && c.livePull };
}
