import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { formatVerifyReport, verifyPyCadModel } from './verify';

describe('verifyPyCadModel against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('passes all gates on two_link_arm.py with zero failures and formats a clean PASS summary', async () => {
    const src = readFileSync(process.cwd() + '/packages/pycad/samples/two_link_arm.py', 'utf8');
    const { report } = await verifyPyCadModel(src, { fileName: 'two_link_arm.py', studySamples: 5, primaryStudyOnly: true });
    expect(report.ok).toBe(true);
    expect(report.failures).toEqual([]);
    expect(report.valid).toBe(true);
    expect(report.components).toHaveLength(3);
    expect(report.liveDrivers).toBe(2);
    expect(report.expectedDrivers).toBe(2);
    expect(report.studies).toHaveLength(1);
    expect(report.studies[0].okFrames).toBe(5);
    expect(formatVerifyReport(report)).toContain('PASS');
  });

  it('catches skipped Sand3D statements at Gate 1', async () => {
    const src = 'import sand3d as s3d\nb = s3d.box("B", 20, 20, 10)\ns3d.nonexistent_verb(b)\n';
    const { report } = await verifyPyCadModel(src, { fileName: 'skip.py' });
    expect(report.ok).toBe(false);
    expect(report.failures.some((f) => f.gate === 1 && f.code === 'skippedStatements')).toBe(true);
  });

  it('catches inter-part collisions during motion at Gate 4 (contact: true)', async () => {
    // A slider moving straight into a fixed wall on the same base
    const src = `import sand3d as s3d
base = s3d.box("Base", 80, 30, 10)
wall = s3d.at(s3d.box("Wall", 10, 30, 25), x=25, z=10)
stand = s3d.group("stand", base, wall)
j = s3d.local(stand, -20, 0, 10)
block = s3d.group("block", s3d.box("Block", 16, 16, 16))
block = s3d.at(block, on=j)
s3d.joint("slide", block, j, kind="prismatic", axis="+X", range=(0, 50))
s3d.assembly("clash", stand, block)
`;
    const { report } = await verifyPyCadModel(src, { fileName: 'clash.py', studySamples: 9, primaryStudyOnly: true });
    expect(report.ok).toBe(false);
    expect(report.failures.some((f) => f.gate === 4 && f.code === 'motionCollision')).toBe(true);
    expect(formatVerifyReport(report)).toContain('motionCollision');
  });
});
