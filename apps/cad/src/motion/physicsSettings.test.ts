import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { materialPhysics } from '../materials';
import { readPhysicsSettings, resolvePartPhysics, withPhysicsSettings } from './physicsSettings';

describe('material physics presets & .ckpart persistence', () => {
  it('derives density, friction, and restitution from the material catalogue', () => {
    expect(materialPhysics('steel')).toEqual({ density: 7850, friction: 0.42, restitution: 0.50 });
    expect(materialPhysics('al-6061')).toEqual({ density: 2700, friction: 0.45, restitution: 0.48 });
    expect(materialPhysics('rubber')).toEqual({ density: 1100, friction: 0.85, restitution: 0.75 });
    expect(materialPhysics('oak')).toEqual({ density: 750, friction: 0.45, restitution: 0.35 });
    expect(materialPhysics('unknown-material')).toEqual({ density: 2700, friction: 0.50, restitution: 0.35 });
  });

  it('round-trips physics settings through doc.motion without disturbing studies or drivers', () => {
    const base = {
      version: 1 as const,
      drivers: [{ mate: 'M1', min: 0, max: 90, value: 15 }],
      studies: [{ id: 's1', name: 'Study 1', duration: 2, loop: 'once', clearance: 0, tracks: [] }],
    };
    const next = withPhysicsSettings(base, {
      gravity: true,
      ground: false,
      parts: {
        F2: { fixed: false, density: 360, friction: 0.7, restitution: 0.76 },
      },
    });
    const reloaded = JSON.parse(JSON.stringify(next));
    expect(reloaded.drivers).toEqual(base.drivers);
    expect(reloaded.studies).toEqual(base.studies);
    expect(readPhysicsSettings(reloaded)).toEqual({
      gravity: true,
      ground: false,
      parts: {
        F2: { fixed: false, density: 360, friction: 0.7, restitution: 0.76 },
      },
    });
  });

  it('loads explicit saved physics overrides from assembly-tennis-balls.ckpart (no name heuristics)', () => {
    const raw = JSON.parse(
      readFileSync(resolve(process.cwd(), 'apps/cad/public/samples/assembly-tennis-balls.ckpart'), 'utf8'),
    );
    const saved = readPhysicsSettings(raw.motion);
    const court = resolvePartPhysics('steel', raw.material, saved.parts?.F1, true);
    const press = resolvePartPhysics('rubber', raw.material, saved.parts?.F2, false);
    const pless = resolvePartPhysics('rubber', raw.material, saved.parts?.F3, false);

    expect(court.fixed).toBe(true);
    expect(court.restitution).toBe(1.0);
    expect(press).toEqual({ fixed: false, density: 360, friction: 0.7, restitution: 0.76 });
    expect(pless).toEqual({ fixed: false, density: 360, friction: 0.7, restitution: 0.62 });
  });
});
