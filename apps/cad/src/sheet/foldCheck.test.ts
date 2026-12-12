import { describe, expect, it } from 'vitest';
import { issueFaces, sortIssues, type FoldIssue } from './foldCheck';

const ROLES = { faces: [{ role: 'P0.front', face: 'B1.C0' }, { role: 'P0.back', face: 'B1.C1' }, { role: 'P1.front', face: 'B1.C4' }, { role: 'P1.tip', face: 'B1.C5' }, { role: 'P4.front', face: null }] };
const ISSUES: FoldIssue[] = [
  { feature: 'C1', code: 'hingeWebLayers', severity: 'hint' },
  { feature: 'C1', code: 'foldCollision', severity: 'error', panels: ['P0', 'P1'], fraction: 0.62 },
  { feature: 'C1', code: 'hingeWebThin', severity: 'warning' },
];

describe('fold check issues', () => {
  it('are listed worst first', () => {
    expect(sortIssues(ISSUES).map((i) => i.severity)).toEqual(['error', 'warning', 'hint']);
  });
  it('the faces of the named panels are their front and back plates', () => {
    expect(issueFaces(ISSUES[1], ROLES)).toEqual(['B1.C0', 'B1.C1', 'B1.C4']);
    expect(issueFaces(ISSUES[2], ROLES)).toEqual([]);
    expect(issueFaces({ code: 'x', severity: 'error', panels: ['P4'] }, ROLES)).toEqual([]);    // a panel not in the body has no face
  });
});
