/** Every sketch tool the editor offers, in toolbar order, with its group and shortcut. The app builds its tool
 *  strip, its command palette entries and its keys from this list, so a new tool appears everywhere at once. */
import {
  bridgeTool, centerlineTool, centerRectangleTool, centreArcTool, chamferTool, circleTool, circularPatternTool, constructionTool, coincidentTool, collinearTool,
  concentricTool, cvsplineTool, dimensionTool, ellipseTool, equalTool, extendTool, filletTool, fixTool, horizontalTool, lineTool, linearPatternTool,
  midpointTool, mirrorTool, offsetTool, parallelTool, perpendicularTool, pointTool, polygonTool, projectTool, convertEdgesTool, closeGapsTool, rectangleTool, roundedRectangleTool, slotTool, arcSlotTool, splineTool,
  symmetricTool, textTool, equationTool, moveTool, copyTool, rotateTool, scaleTool, tangentArcTool, tangentTool, threePointArcTool, trimTool, splitTool, breakTool, splineAddTool, verticalTool,
} from './tools/index';
import type { Tool } from './tools/types';

export type ToolGroup = 'draw' | 'dimension' | 'constrain' | 'edit';

export interface ToolEntry {
  id: string;
  group: ToolGroup;
  /** Shortcut key (lower case), if any. */
  key?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tool: Tool<any>;
}

const e = (group: ToolGroup, tool: { id: string }, key?: string): ToolEntry => ({ id: tool.id, group, ...(key ? { key } : {}), tool: tool as ToolEntry['tool'] });

let cache: ToolEntry[] | null = null;

/** Built on first use: the tool modules import the draft model that re-exports this file, so reading them while
 *  the package is still loading would see undefined tools. */
export function sketchTools(): ToolEntry[] {
  return (cache ??= build());
}

const build = (): ToolEntry[] => [
  e('draw', lineTool, 'l'), e('draw', rectangleTool, 'r'), e('draw', centerRectangleTool), e('draw', roundedRectangleTool), e('draw', circleTool, 'c'),
  e('draw', centreArcTool), e('draw', threePointArcTool, 'a'), e('draw', tangentArcTool), e('draw', ellipseTool),
  e('draw', polygonTool), e('draw', slotTool), e('draw', arcSlotTool), e('draw', pointTool), e('draw', textTool, 'q'), e('draw', centerlineTool), e('draw', splineTool), e('draw', splineAddTool),
  e('draw', cvsplineTool), e('draw', bridgeTool), e('draw', equationTool),
  e('dimension', dimensionTool, 'd'),
  e('constrain', horizontalTool, 'h'), e('constrain', verticalTool, 'v'), e('constrain', coincidentTool),
  e('constrain', equalTool), e('constrain', parallelTool), e('constrain', perpendicularTool), e('constrain', collinearTool),
  e('constrain', midpointTool), e('constrain', tangentTool), e('constrain', symmetricTool), e('constrain', fixTool),
  e('constrain', concentricTool),
  e('edit', filletTool), e('edit', chamferTool), e('edit', trimTool, 't'), e('edit', extendTool, 'e'), e('edit', splitTool), e('edit', breakTool), e('edit', closeGapsTool), e('edit', mirrorTool), e('edit', offsetTool, 'o'), e('edit', constructionTool, 'x'), e('edit', projectTool, 'p'), e('edit', convertEdgesTool), e('edit', linearPatternTool), e('edit', circularPatternTool),
  e('edit', moveTool), e('edit', copyTool), e('edit', rotateTool), e('edit', scaleTool),
];

export const toolById = (id: string): ToolEntry | undefined => sketchTools().find((t) => t.id === id);
