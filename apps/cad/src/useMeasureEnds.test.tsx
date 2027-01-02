import { render, cleanup } from '@testing-library/preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMeasureEnds, type MeasureContext } from './useMeasureEnds';

const idle: MeasureContext = { drawingOpen: false, panelShown: true, editingId: null, sketching: false, documentId: 'd1' };

function Host(p: { measuring: boolean; now: MeasureContext; toggle: (on?: boolean) => void }) {
  useMeasureEnds(p.measuring, p.toggle, p.now);
  return null;
}
/** Measure on at rest, then the context changes; returns what the tool was told. */
function after(change: Partial<MeasureContext>, from: Partial<MeasureContext> = {}) {
  const toggle = vi.fn(), start = { ...idle, ...from };
  const v = render(<Host measuring now={start} toggle={toggle} />);
  act(() => { v.rerender(<Host measuring now={{ ...start, ...change }} toggle={toggle} />); });
  return toggle;
}
const escape = (target: EventTarget = window) => act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });

describe('what ends Measure', () => {
  afterEach(() => { cleanup(); document.body.innerHTML = ''; });
  it('stays on while nothing changes, or its panel opens', () => {
    expect(after({})).not.toHaveBeenCalled();
    expect(after({ panelShown: true }, { panelShown: false })).not.toHaveBeenCalled();
  });
  it('the drawing tab, a closed panel, a feature, a sketch or another document', () => {
    const changes: Partial<MeasureContext>[] = [{ drawingOpen: true }, { panelShown: false }, { editingId: 'F2' }, { sketching: true }, { documentId: 'd2' }];
    for (const change of changes) expect(after(change), JSON.stringify(change)).toHaveBeenCalledWith(false);
  });
  it('Escape', () => {
    const toggle = vi.fn();
    render(<Host measuring now={idle} toggle={toggle} />);
    escape();
    expect(toggle).toHaveBeenCalledWith(false);
  });
  it('Escape that the selection handling has already claimed (seen in the app)', () => {
    const toggle = vi.fn(), claim = (e: Event): void => e.preventDefault();
    addEventListener('keydown', claim, true);
    render(<Host measuring now={idle} toggle={toggle} />);
    escape();
    removeEventListener('keydown', claim, true);
    expect(toggle).toHaveBeenCalledWith(false);
  });
  it('Escape that another handler stops on its way to the window', () => {
    const toggle = vi.fn(), stop = (e: Event): void => e.stopPropagation();
    document.body.addEventListener('keydown', stop);
    render(<Host measuring now={idle} toggle={toggle} />);
    escape(document.body);
    document.body.removeEventListener('keydown', stop);
    expect(toggle).toHaveBeenCalledWith(false);
  });
  it('not an Escape that is closing an open menu (right-click menu, view menu)', () => {
    const toggle = vi.fn();
    render(<Host measuring now={idle} toggle={toggle} />);
    const menu = document.body.appendChild(document.createElement('div'));
    menu.setAttribute('role', 'menu');
    escape(menu);
    escape();
    expect(toggle).not.toHaveBeenCalled();
    menu.remove();
    escape();
    expect(toggle).toHaveBeenCalledWith(false);
  });
  it('ends with the Bodies tab list on screen: that listbox is always there and is not a menu to close', () => {
    const toggle = vi.fn();
    render(<Host measuring now={idle} toggle={toggle} />);
    const list = document.body.appendChild(document.createElement('ul'));
    list.className = 'body-list';
    list.setAttribute('role', 'listbox');
    escape();
    expect(toggle).toHaveBeenCalledWith(false);
  });
  it('not an Escape meant for a dialog or a field, and nothing when Measure is off', () => {
    const toggle = vi.fn();
    const v = render(<Host measuring now={idle} toggle={toggle} />);
    const input = document.body.appendChild(document.createElement('input'));
    escape(input);
    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('role', 'dialog');
    escape();
    dialog.remove();
    v.rerender(<Host measuring={false} now={idle} toggle={toggle} />);
    escape();
    expect(toggle).not.toHaveBeenCalled();
  });
});
