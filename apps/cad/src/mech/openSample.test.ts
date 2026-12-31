import { describe, expect, it, vi } from 'vitest';
import { openSuspensionSample } from './openSample';

const entry = { id: 'suspension-double-wishbone', title: 'Double wishbone', url: 'samples/x.ckpart' };
const deps = (list: unknown[]) => {
  const calls: string[] = [];
  return { calls, d: {
    list: async () => list as (typeof entry)[],
    read: async (url: string) => { calls.push('read ' + url); return 'doc'; },
    load: async (text: string) => { calls.push('load ' + text); },
    note: vi.fn(() => { calls.push('note'); }),
    showPanel: () => { calls.push('panel'); },
  } };
};

describe('the one-click suspension sample', () => {
  it('loads the sample and then shows the suspension panel again, since loading switches away from it', async () => {
    const { d, calls } = deps([entry]);
    await openSuspensionSample(d);
    expect(calls).toEqual(['read samples/x.ckpart', 'load doc', 'note', 'panel']);
  });
  it('does nothing when the build ships no such sample', async () => {
    const { d, calls } = deps([]);
    await openSuspensionSample(d);
    expect(calls).toEqual([]);
  });
});
