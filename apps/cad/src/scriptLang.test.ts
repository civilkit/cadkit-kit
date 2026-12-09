import { describe, expect, it } from 'vitest';
import { detectScriptLang } from './scriptLang';

describe('detectScriptLang', () => {
  it('Sand3D programs', () => {
    expect(detectScriptLang('import sand3d as s3d\nb = s3d.box("B", 1, 2, 3)\n')).toBe('sand3d');
  });
  it('build123d programs, by either import form', () => {
    expect(detectScriptLang('from build123d import *\nwith BuildPart() as p:\n    Box(1, 2, 3)\n')).toBe('build123d');
    expect(detectScriptLang('import build123d as b\n')).toBe('build123d');
  });
  it('anything else is the app script', () => {
    expect(detectScriptLang('const p = box(10, 20, 30)\n')).toBe('ts');
    expect(detectScriptLang('')).toBe('ts');
  });
});
