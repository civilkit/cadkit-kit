// @kit/agent-tools: transport-independent tool definitions over an AgentSession (a kernel Session plus the script runner).
import type { AgentSession } from './agent-session';
import { ToolError } from './errors';
import { capJson } from './output';
import { budgetJson, type ResultStore } from './budget';
import { validate } from './schema';
import { createTools, type ToolDef } from './tools';

export { AgentSession, type AgentSessionOptions, type ScriptRunReport } from './agent-session';
export { createTools, summarize, loadSnapshotFn, type ToolDef, type ToolOutput } from './tools';
export { sheetInfo, sheetTools } from './sheetTools';
export { readbackTools, readbackHost } from './readbackTools';
export { motionTools, stopWords } from './motionTools';
export type { SheetEntry, SheetRule, FlatPattern } from './agent-session';
export { sheetHint, isSheetType } from './sheetHints';
export { ToolError } from './errors';
export { defaultRegistry, type Registry, type MethodDoc, type Recipe } from './registry';
export { validate, type Schema } from './schema';
export { capJson, MAX_OUTPUT_CHARS } from './output';
export { budgetJson, fetchResult, clampBudget, ResultStore, DEFAULT_BUDGET_CHARS, MIN_BUDGET_CHARS, MAX_BUDGET_CHARS, type Budgeted, type FetchInput } from './budget';
export { meshToGlb } from './exporters';

/** The MCP shape of a tool result. */
export interface CallResult {
  content: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }>;
  isError?: boolean;
  /** The same answer as data (MCP `structuredContent`), next to the text: a program reads this and never parses the text. Always an object. */
  structuredContent?: Record<string, unknown>;
}

/** A reply's JSON text as the object `structuredContent` must be (a list or a bare value goes under `value`); undefined when the text is not JSON. */
export function structuredOf(text: string): Record<string, unknown> | undefined {
  try { const v = JSON.parse(text) as unknown; return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : { value: v }; } catch { return undefined; }
}

/** Validate `args`, run the tool, shape the result. Never throws: failures come back as `isError` results with a code and a hint. */
/** `budget`: a result over `max` characters is summarised and kept behind a handle in `store` instead of being cut (the daemon passes it; without it the old cap applies). */
export async function callTool(a: AgentSession, tools: ToolDef[], name: string, args: unknown, budget?: { max: number; store: ResultStore }): Promise<CallResult> {
  const fail = (code: string, message: string, hint?: string, details?: unknown): CallResult => {
    const body = { ok: false, error: { code, message, ...(hint ? { hint } : {}), ...(details !== undefined ? { details } : {}) } };
    return { isError: true, content: [{ type: 'text', text: JSON.stringify(body, null, 1) }], structuredContent: body };
  };
  const tool = tools.find((t) => t.name === name);
  if (!tool) return fail('unknown_tool', `no tool named ${name}`, `tools: ${tools.map((t) => t.name).join(', ')}`);
  const input = args === undefined || args === null ? {} : args;
  const problems = validate(tool.inputSchema, input);
  if (problems.length) return fail('bad_input', problems.join('; '), `see the input schema of ${name}`, problems);
  try {
    const out = await tool.handler(input as Record<string, unknown>, a);
    const { text } = budget ? budgetJson(out.data, { max: budget.max, store: budget.store }) : capJson(out.data);
    const content: CallResult['content'] = [];
    if (out.summary) content.push({ type: 'text', text: out.summary });
    content.push({ type: 'text', text });
    for (const im of out.images ?? []) content.push({ type: 'image', data: im.data, mimeType: im.mimeType });
    const structured = structuredOf(text);
    return { content, ...(structured ? { structuredContent: structured } : {}) };
  } catch (e) {
    if (e instanceof ToolError) return fail(e.code, e.message, e.hint, e.details);
    return fail('internal_error', String((e as Error)?.message ?? e), 'the kernel or the tool failed unexpectedly; retry, or restore a checkpoint');
  }
}
