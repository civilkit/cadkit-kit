// The fold check issues of the open editor's preview, published for its form (like panels.ts): the controller sets them from every successful preview
// (`PreviewResult.foldIssues`), the Check the fold editor lists them. `null` is no result: nothing has been previewed yet, or the plate does not build.
// A click on an issue that names panels calls the handler the app sets, which selects their faces.
import { useEffect, useState } from 'preact/hooks';
import type { FoldIssue } from './foldCheck';

let issues: FoldIssue[] | null = null;
let onSelect: ((issue: FoldIssue) => void) | null = null;
const subs = new Set<(i: FoldIssue[] | null) => void>();

export function setFoldIssues(next: FoldIssue[] | null): void { issues = next; for (const f of subs) f(next); }
export const currentFoldIssues = (): FoldIssue[] | null => issues;
export function useFoldIssues(): FoldIssue[] | null {
  const [s, set] = useState(issues);
  useEffect(() => { subs.add(set); set(issues); return () => { subs.delete(set); }; }, []);
  return s;
}
export const setIssueSelect = (fn: ((issue: FoldIssue) => void) | null): void => { onSelect = fn; };
export const selectIssue = (issue: FoldIssue): void => { onSelect?.(issue); };
