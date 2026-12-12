import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import type { Command } from '@kit/ui';
import { ToolGrid } from './ToolGrid';
import { PHONE_CATEGORIES } from './phoneTools';
import './i18n';

afterEach(cleanup);
const cmd = (id: string, label: string, over: Partial<Command> = {}): Command => ({ id, label, tab: 'Home', group: 'x', run: vi.fn(), ...over });

describe('tool grid', () => {
  it('shows a big button for each tool of the category, runs one and closes', () => {
    const extrude = cmd('add-extrude', 'Extrude'), hole = cmd('add-hole', 'Hole');
    const done = vi.fn();
    const r = render(<ToolGrid category={PHONE_CATEGORIES[1]} commands={[extrude, hole, cmd('add-fillet', 'Fillet')]} onDone={done} />);
    const cells = [...r.container.querySelectorAll('.tg-cell')].map((c) => c.getAttribute('data-cmd'));
    expect(cells).toEqual(['add-extrude', 'add-hole']);                       // Fillet is a Modify tool
    fireEvent.click(r.container.querySelector('[data-cmd="add-hole"]')!);
    expect(hole.run).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalled();
  });
  it('a greyed tool does not run; pressing it says why', () => {
    const off = cmd('add-extrude', 'Extrude', { enabled: () => false, why: () => 'Draw a sketch first' });
    const notify = vi.fn(), done = vi.fn();
    const r = render(<ToolGrid category={PHONE_CATEGORIES[1]} commands={[off]} onDone={done} notify={notify} />);
    fireEvent.click(r.container.querySelector('[data-cmd="add-extrude"]')!);
    expect(off.run).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('Draw a sketch first');
    expect(done).not.toHaveBeenCalled();
  });
  it('a tap on the scrim or Escape closes it', () => {
    const done = vi.fn();
    const r = render(<ToolGrid category={PHONE_CATEGORIES[1]} commands={[cmd('add-extrude', 'Extrude')]} onDone={done} />);
    fireEvent.pointerDown(r.container.querySelector('[data-testid="tool-scrim"]')!);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(done).toHaveBeenCalledTimes(2);
  });
});
