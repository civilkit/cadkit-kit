import { render, cleanup } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDrawingStopsMeasure } from './useDrawingStopsMeasure';

function Host(p: { drawingOpen: boolean; measuring: boolean; toggle: (on?: boolean) => void }) {
  useDrawingStopsMeasure(p.drawingOpen, p.measuring, p.toggle);
  return null;
}

describe('Measure and the drawing tab', () => {
  afterEach(cleanup);
  it('switches Measure off when the drawing opens, and leaves it alone on the part', () => {
    const toggle = vi.fn();
    const v = render(<Host drawingOpen={false} measuring toggle={toggle} />);
    expect(toggle).not.toHaveBeenCalled();
    v.rerender(<Host drawingOpen measuring toggle={toggle} />);
    return new Promise((r) => setTimeout(r, 50)).then(() => expect(toggle).toHaveBeenCalledWith(false));
  });
});
