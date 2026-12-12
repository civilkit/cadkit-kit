// The fold check of a printed-hinge plate: the issues the kernel's session reports (`foldIssues` of a preview or regen) and the faces they name. No DOM.

export type IssueSeverity = 'error' | 'warning' | 'hint';
/** One finding of a `foldCheck` feature (kernel session's `FoldIssue`): `feature` is the id of the check. */
export interface FoldIssue { feature?: string; code: string; severity: IssueSeverity | string; detail?: string; hint?: string; panels?: string[]; fraction?: number }

const SEVERITIES = ['error', 'warning', 'hint'];

/** The body faces of the panels an issue names (`P1`, `P4`): their front and back plates, from the sheet's roles. Empty when the issue names no panel. */
export function issueFaces(issue: FoldIssue, roles: unknown): string[] {
  const faces = (roles as { faces?: Array<{ role?: string; face?: string | null }> } | undefined)?.faces ?? [];
  const out: string[] = [];
  for (const p of issue.panels ?? []) {
    for (const f of faces) if (f.face && new RegExp('^' + p.replace(/[^\w]/g, '') + '\\.(front|back)$').test(f.role ?? '') && !out.includes(f.face)) out.push(f.face);
  }
  return out;
}

/** The worst severity first, then the kernel's order. */
export const sortIssues = (issues: FoldIssue[]): FoldIssue[] => [...issues].sort((a, b) => SEVERITIES.indexOf(String(a.severity)) - SEVERITIES.indexOf(String(b.severity)));
