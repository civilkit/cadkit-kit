import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { CmdHint, PhoneEditBar } from './PhoneEdit';
import './i18n';

afterEach(cleanup);

/** The editor's own buttons, as the real one has them. */
const editor = () => {
  const ok = vi.fn(), cancel = vi.fn();
  render(<><button data-testid="feature-ok" onClick={ok} /><button data-testid="feature-cancel" onClick={cancel} /></>);
  return { ok, cancel };
};

describe('phone edit chrome', () => {
  it('OK and Cancel press the editor\'s own buttons', () => {
    const e = editor();
    render(<PhoneEditBar />);
    fireEvent.click(screen.getByText('OK'));
    expect(e.ok).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Cancel'));
    expect(e.cancel).toHaveBeenCalledTimes(1);
  });
  it('the hint names the command and what to do now, and its cross cancels', () => {
    const e = editor();
    const r = render(<CmdHint name="Fillet" picking />);
    expect(r.container.textContent).toContain('Fillet');
    expect(r.container.textContent).toContain('Tap the model');
    fireEvent.click(r.container.querySelector('[data-act="hint-cancel"]')!);
    expect(e.cancel).toHaveBeenCalledTimes(1);
    r.rerender(<CmdHint name="Fillet" picking={false} />);
    expect(r.container.textContent).toContain('Set the values');
  });
});

describe('the number pad above the OK / Cancel bar', () => {
  const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');
  const tokens = readFileSync(join(process.cwd(), 'apps/cad/src/tokens.css'), 'utf8');
  it('lifts the sheet it is in above the bar and the bottom nav, or Done lands on OK', () => {
    const z = (name: string): number => Number(new RegExp(`--${name}:\\s*(\\d+)`).exec(tokens)![1]);
    expect(css).toMatch(/\.sheet:has\(\.numpad\)[^{]*\{\s*z-index:\s*calc\(var\(--z-tool-tray\) \+ 1\)/);
    expect(z('z-tool-tray') + 1).toBeGreaterThan(z('z-nav'));   // the bar and the nav are at --z-nav
    expect(css).toMatch(/\.phone-edit-bar\s*\{[^}]*z-index:\s*var\(--z-nav\)/);
  });
});
