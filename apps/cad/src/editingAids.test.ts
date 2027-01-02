import { describe, expect, it } from 'vitest';
import { editingAids } from './editingAids';

const idle = { handles: true, selectionStrip: true, livePull: true, otherTool: false, measuring: false, editing: false };

describe('the aids that edit a part from the view (resize handles, size labels, the selection strip, face pulls)', () => {
  it('are on while picking at rest', () => {
    expect(editingAids(idle)).toEqual({ handles: true, strip: true, livePull: true });
  });
  it('all stay away while measuring: they lie over what is being measured', () => {
    expect(editingAids({ ...idle, measuring: true })).toEqual({ handles: false, strip: false, livePull: false });
  });
  it('leave an open card its handles, measuring or not: they are how its numbers are pulled', () => {
    expect(editingAids({ ...idle, measuring: true, editing: true })).toEqual({ handles: true, strip: false, livePull: false });
  });
  it('stay away while another tool owns the view', () => {
    expect(editingAids({ ...idle, otherTool: true })).toEqual({ handles: false, strip: false, livePull: false });
  });
  it('no face pull while a stress setup or result is on the part: its arrow drew over the marks', () => {
    expect(editingAids({ ...idle, stress: true })).toEqual({ handles: true, strip: true, livePull: false });
  });
  it('follow the settings', () => {
    expect(editingAids({ ...idle, handles: false, selectionStrip: false, livePull: false })).toEqual({ handles: false, strip: false, livePull: false });
  });
});
