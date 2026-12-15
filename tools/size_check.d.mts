export function sourceFiles(root?: string): string[];
export function loadBudget(root?: string): { maxLines: number; budget: Record<string, number> };
export function check(root?: string, files?: string[] | null): { violations: string[]; notes: string[] };
