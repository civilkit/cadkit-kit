// The twelve parts to pull. Each is a CadKit part file with its own history.
import type { PartJson } from '@kit/live-view';

const files = import.meta.glob('../parts/*.ckpart', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const thumbs = import.meta.glob('../parts/*.webp', { query: '?inline', import: 'default', eager: true }) as Record<string, string>;

export interface SamplePart { id: string; title: string; json: PartJson; thumb: string | null; color: string; material: 'plastic' | 'brushed' | 'matte' }
const LIST: Array<[string, string, string, SamplePart['material']]> = [
  ['corner-bracket', 'Corner bracket', '#c4612b', 'plastic'], ['bearing-plate', 'Bearing plate', '#4a78b5', 'plastic'], ['tray', 'Tray', '#2f8a6b', 'plastic'], ['bench-clevis', 'Clevis', '#7f8b9b', 'plastic'], ['bench-heat_sink', 'Heat sink', '#56657c', 'plastic'],
  ['vent-panel', 'Vent panel', '#4f7f8c', 'plastic'], ['grip-knob', 'Grip knob', '#a14d5e', 'plastic'],
  ['brepjs-nema_stepper', 'Stepper motor', '#5d6675', 'plastic'], ['brepjs-linear_bearing_block', 'Bearing block', '#a8823a', 'plastic'], ['brepjs-hobby_rc_servo', 'Servo', '#3a62a3', 'plastic'], ['bench-pull_handle', 'Door pull', '#8f6540', 'plastic'], ['spur-gear', 'Spur gear', '#a08227', 'plastic'],
];
export const PARTS: SamplePart[] = LIST.map(([id, title, color, material]) => ({ id, title, color, material, json: JSON.parse(files[`../parts/${id}.ckpart`]) as PartJson, thumb: thumbs[`../parts/${id}.webp`] ?? null }));
