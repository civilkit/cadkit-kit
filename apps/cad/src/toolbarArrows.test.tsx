import { describe, expect, it, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { toolbarArrows } from './toolbarArrows';

describe('toolbar arrow keys', () => {
  afterEach(cleanup);
  const bar = () => render(
    <div role="toolbar" onKeyDown={toolbarArrows}>
      <button type="button">Auto</button><button type="button" disabled>Face</button><button type="button">Edge</button>
      <div><button type="button">Filter</button><div role="group"><button type="button">Inside</button></div></div>
    </div>,
  );
  const named = (n: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === n)!;
  it('Right / Left move along the enabled buttons and wrap; Home / End jump', () => {
    bar();
    named('Auto').focus();
    fireEvent.keyDown(named('Auto'), { key: 'ArrowRight' });
    expect(document.activeElement?.textContent).toBe('Edge');   // the disabled Face is skipped
    fireEvent.keyDown(named('Edge'), { key: 'ArrowRight' });
    expect(document.activeElement?.textContent).toBe('Filter');
    fireEvent.keyDown(named('Filter'), { key: 'ArrowRight' });
    expect(document.activeElement?.textContent).toBe('Auto');
    fireEvent.keyDown(named('Auto'), { key: 'ArrowLeft' });
    expect(document.activeElement?.textContent).toBe('Filter');
    fireEvent.keyDown(named('Filter'), { key: 'Home' });
    expect(document.activeElement?.textContent).toBe('Auto');
    fireEvent.keyDown(named('Auto'), { key: 'End' });
    expect(document.activeElement?.textContent).toBe('Filter');
  });
  it('leaves keys inside a popup of the bar alone', () => {
    bar();
    named('Inside').focus();
    fireEvent.keyDown(named('Inside'), { key: 'ArrowRight' });
    expect(document.activeElement?.textContent).toBe('Inside');
  });
});
