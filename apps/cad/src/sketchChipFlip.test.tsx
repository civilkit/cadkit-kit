// The one-click radius <-> diameter switch on a round dimension's chip (the right-click menu's change, without the menu).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import './i18n';
import { SketchAnnotations } from './SketchAnnotations';

afterEach(cleanup);
const chip = (type: string, text: string) => ({ id: 'c1', text, kind: 'dimension' as const, type, x: 50, y: 50 });

describe('the radius / diameter switch on a dimension chip', () => {
  it('a radius chip offers Diameter, a diameter chip offers Radius; a click flips that dimension only (no edit, no select)', () => {
    const onFlip = vi.fn(), onEdit = vi.fn(), onSelect = vi.fn();
    const r = render(<SketchAnnotations items={[chip('radius', 'R5')]} hot={null} onEdit={onEdit} onHover={() => {}} onSelect={onSelect} onFlip={onFlip} />);
    const b = r.container.querySelector('.annot-flip') as HTMLButtonElement;
    expect(b.textContent).toBe('Ø');
    expect(b.title).toMatch(/diameter/i);
    fireEvent.click(b);
    expect(onFlip).toHaveBeenCalledWith('c1');
    expect(onSelect).not.toHaveBeenCalled();
    cleanup();
    const d = render(<SketchAnnotations items={[chip('diameter', 'Ø10')]} hot={null} onEdit={() => {}} onHover={() => {}} onFlip={onFlip} />);
    expect((d.container.querySelector('.annot-flip') as HTMLButtonElement).textContent).toBe('R');
  });
  it('Enter and Space on the focused switch flip it (the sketch keys do not eat them)', () => {
    const onFlip = vi.fn();
    const r = render(<SketchAnnotations items={[chip('radius', 'R5')]} hot={null} onEdit={() => {}} onHover={() => {}} onFlip={onFlip} />);
    const b = r.container.querySelector('.annot-flip') as HTMLButtonElement;
    fireEvent.keyDown(b, { key: 'Enter' });
    fireEvent.keyDown(b, { key: ' ' });
    expect(onFlip).toHaveBeenCalledTimes(2);
  });
  it('other dimensions (a distance) have no switch', () => {
    const r = render(<SketchAnnotations items={[chip('distance', '12')]} hot={null} onEdit={() => {}} onHover={() => {}} onFlip={() => {}} />);
    expect(r.container.querySelector('.annot-flip')).toBeNull();
  });
});
