import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { PanelCard, SegField, Button, ButtonRow, Facts, Warn, Note, CheckField, SelectField } from './PanelKit';

beforeEach(() => cleanup());

describe('PanelKit', () => {
  it('PanelCard: the header has the title, an icon Close, the tick only when it applies, and a footer', () => {
    const close = vi.fn(), ok = vi.fn();
    const a = render(<PanelCard id="p" title="Wire mesh" onClose={close} footer={<Button kind="primary">Make</Button>}><div>body</div></PanelCard>);
    expect(a.container.querySelector('.fedit-title')!.textContent).toBe('Wire mesh');
    expect(a.container.querySelector('.fedit-confirm')).toBeNull();
    fireEvent.click(a.container.querySelector('.fedit-cancel')!);
    expect(close).toHaveBeenCalled();
    expect(a.container.querySelector('.fedit-cancel svg')).not.toBeNull();   // an icon, not a ✕ character
    expect(a.container.querySelector('.fedit-footer .btn.primary')!.textContent).toBe('Make');
    cleanup();
    const b = render(<PanelCard title="T" onClose={close} onOk={ok} okDisabled="Pick a face first"><div /></PanelCard>);
    fireEvent.click(b.container.querySelector('.fedit-confirm')!);
    expect(ok).not.toHaveBeenCalled();
    expect(b.container.querySelector('.fedit-confirm')!.getAttribute('title')).toBe('Pick a face first');
  });

  it('SegField: one pressed choice, a disabled choice shows its reason and cannot be chosen', () => {
    const set = vi.fn();
    const a = render(<SegField name="mode" label="Mode" value="a" choices={['a', 'b', 'c']} text={(c) => c.toUpperCase()} disabled={(c) => (c === 'c' ? 'Not for meshes' : null)} onChange={set} />);
    const btns = a.container.querySelectorAll('button.fedit-seg-btn');
    expect(btns.length).toBe(3);
    expect(btns[0]!.classList.contains('on')).toBe(true);
    expect(btns[0]!.getAttribute('aria-checked')).toBe('true');
    expect((btns[2] as HTMLButtonElement).disabled).toBe(true);
    expect(btns[2]!.getAttribute('title')).toBe('Not for meshes');
    fireEvent.click(btns[1]!);
    expect(set).toHaveBeenCalledWith('b');
  });

  it('Button weights map to the core classes', () => {
    const a = render(<ButtonRow end><Button>A</Button><Button kind="primary">B</Button><Button kind="danger">C</Button><Button kind="ghost" block>D</Button></ButtonRow>);
    const cls = [...a.container.querySelectorAll('button')].map((b) => b.className);
    expect(cls).toEqual(['btn', 'btn primary', 'btn danger', 'btn ghost block']);
    expect(a.container.querySelector('.fedit-actions.end')).not.toBeNull();
  });

  it('Facts, Note, Warn, CheckField and SelectField draw the shared markup', () => {
    const chk = vi.fn(), sel = vi.fn();
    const a = render(<div>
      <Facts rows={[['Wires', 12, 'wires'], ['Length', '3.1 m']]} />
      <Note>one line</Note><Warn>act</Warn><Warn error>broken</Warn>
      <CheckField name="c" label="Square" value={false} onChange={chk} />
      <SelectField name="s" label="Body" value="a" options={[['a', 'A'], ['b', 'B', 'not a solid']]} onChange={sel} />
    </div>);
    expect(a.container.querySelector('dl.fedit-facts [data-fact="wires"]')!.textContent).toBe('12');
    expect(a.container.querySelector('.fedit-note')!.textContent).toBe('one line');
    expect(a.container.querySelector('.fedit-warn')!.getAttribute('role')).toBe('status');
    expect(a.container.querySelector('.fedit-err')!.getAttribute('role')).toBe('alert');
    fireEvent.click(a.container.querySelector('.fedit-fld.bool input')!);
    expect(chk).toHaveBeenCalledWith(true);
    const opt = a.container.querySelectorAll('option')[1] as HTMLOptionElement;
    expect(opt.disabled).toBe(true);
    expect(opt.title).toBe('not a solid');
  });
});
