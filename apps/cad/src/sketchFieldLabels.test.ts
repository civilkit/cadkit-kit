import { describe, expect, it } from 'vitest';
import { t } from '@kit/i18n';
import './i18n';

describe('dimension value box labels', () => {
  it('every dimension type the tool can place has a short label (no raw key shown)', () => {
    for (const k of ['distance', 'hdist', 'vdist', 'pldist', 'radius', 'diameter', 'angle', 'raddiff', 'arclength']) {
      const key = 'app.sketch.field.' + k;
      expect(t(key), key).not.toBe(key);
    }
  });
});

describe('value box tooltips', () => {
  it('every short label a sketch tool shows (len, w, rad ...) has a long name for its tooltip', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { fieldTip } = await import('./SketchFields');
    const dir = join(__dirname, '../../../packages/sketch/src/tools');
    const labels = new Set<string>();
    // value boxes only (`{ id, label }`): a switch beside a box (`toggle: { id, on, label }`) has its own tips
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts') && !x.includes('.test.'))) {
      for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/id: '[^']+', label: '(app\.sketch\.field\.[A-Za-z]+)'/g)) labels.add(m[1]);
    }
    expect(labels.size).toBeGreaterThan(15);
    for (const label of labels) {
      const tip = fieldTip({ label });
      expect(tip, label).not.toBe(label + 'Tip');
      expect(tip.length, label).toBeGreaterThan(t(label).length);
    }
  });
});

describe('the polygon switch', () => {
  // the value boxes follow the pointer, so a mouse cannot reach the switch: it has to name its key
  it('names the key that works it', () => {
    expect(t('app.sketch.field.polyMode')).toContain('(M)');
  });
});
