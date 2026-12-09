import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { GroupHead, groupClosed, rememberGroup, useGroup } from './Group';
import { FeatureTree } from './FeatureTree';

beforeEach(() => { localStorage.clear(); });
afterEach(cleanup);

function Demo(p: { dflt?: boolean }) { const [closed, toggle] = useGroup('demo', p.dflt); return <GroupHead id="demo" title="Demo" count={3} closed={closed} onToggle={toggle} />; }

describe('collapsible group', () => {
  it('starts as the default, toggles with a click or Enter, and remembers the choice', () => {
    const a = render(<Demo dflt />);
    const head = () => a.container.querySelector('.lc-group') as HTMLElement;
    expect(head().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head());
    expect(head().getAttribute('aria-expanded')).toBe('true');
    expect(groupClosed('demo', true)).toBe(false);
    a.unmount();
    const b = render(<Demo dflt />);   // a later session: the choice is back
    expect((b.container.querySelector('.lc-group') as HTMLElement).getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(b.container.querySelector('.lc-group')!, { key: 'Enter' });
    expect((b.container.querySelector('.lc-group') as HTMLElement).getAttribute('aria-expanded')).toBe('false');
    expect(b.container.querySelector('.lc-group-count')!.textContent).toBe('3');
  });
  it('does not store a choice that equals the default', () => {
    rememberGroup('x', true, true);
    expect(localStorage.getItem('cad.left.groups')).toBe('{}');
  });
});

const base = { status: [], selectedId: null, onSelect: () => {}, onMove: () => {}, onRemove: () => {}, onToggleSuppress: () => {} };
const refs = [{ id: 'material', label: 'Material', icon: 'ref-material' }, { id: 'front', label: 'Front', icon: 'feature-plane', choosable: true }, { id: 'origin', label: 'Origin', icon: 'ref-origin', choosable: true }];

describe('FeatureTree groups', () => {
  it('keeps the planes and the origin in a group that starts closed; the material row stays on top', () => {
    const { container } = render(<FeatureTree {...base} partName="P" rows={[{ id: 'F1', type: 'sketch' }]} refs={refs} />);
    expect(container.querySelector('[data-ref="material"]')).toBeTruthy();
    expect(container.querySelector('[data-ref="front"]')).toBeNull();
    const head = container.querySelector('[data-group="origin"]') as HTMLElement;
    expect(head.querySelector('.lc-group-count')!.textContent).toBe('2');
    fireEvent.click(head);
    expect(container.querySelector('[data-ref="front"]')).toBeTruthy();
  });
  it('opens the origin group by itself while one of its rows is selected', () => {
    const { container } = render(<FeatureTree {...base} partName="P" rows={[]} refs={refs} selectedRef="front" />);
    expect(container.querySelector('[data-ref="front"]')).toBeTruthy();
  });
  it('closes the feature list, and remembers it', () => {
    const { container } = render(<FeatureTree {...base} partName="P" rows={[{ id: 'F1', type: 'sketch' }, { id: 'F2', type: 'extrude' }]} />);
    expect(container.querySelectorAll('.row').length).toBe(2);
    fireEvent.click(container.querySelector('[data-group="features"]')!);
    expect(container.querySelectorAll('.row').length).toBe(0);
    expect(groupClosed('features')).toBe(true);
  });
  it('says in the header how many features are rolled back, and labels the marker Rollback', () => {
    const { container } = render(<FeatureTree {...base} partName="P" rollback={1} onRollback={() => {}} rows={[{ id: 'F1', type: 'sketch' }, { id: 'F2', type: 'extrude' }, { id: 'F3', type: 'extrude' }]} />);
    expect(container.querySelector('.tree-count')!.textContent).toBe('3 features · 2 rolled back');
    expect(container.querySelector('.rb-label')!.textContent).toBe('Rollback');
  });
});
