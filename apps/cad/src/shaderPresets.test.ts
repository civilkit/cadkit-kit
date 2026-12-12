import { describe, expect, it } from 'vitest';
import { createLookStore } from './look';
import { createAnalysisStore } from './analysisState';
import { createShaderStore } from './shaderPresets';

const setup = () => ({ look: createLookStore(), an: createAnalysisStore(), sh: createShaderStore() });

describe('shader presets', () => {
  it('metallic sets a metal finish and Standard puts the first look back', () => {
    const { look, an, sh } = setup();
    look.setAppearance('p', { color: '#d0463b' });
    sh.apply('metallic', look, an, 'p');
    expect(look.look.value.appearances.p.material).toBe('brushed');
    expect(look.look.value.light).toBe('contrast');
    sh.apply('piano', look, an, 'p');
    expect(look.look.value.appearances.p.color).toBe('#0a0b0d');
    sh.apply('standard', look, an, 'p');
    expect(look.look.value.appearances.p.color).toBe('#d0463b');
    expect(look.look.value.light).toBe('studio');
    expect(sh.body.value).toBe('standard');
  });
  it('Standard without a saved look drops the appearance that a shader made', () => {
    const { look, an, sh } = setup();
    sh.apply('piano', look, an, 'p');
    sh.apply('standard', look, an, 'p');
    expect(look.look.value.appearances.p).toBeUndefined();
  });
  it('edge only switches the style, zebra turns the zebra on and Standard turns it off', () => {
    const { look, an, sh } = setup();
    sh.apply('edges', look, an, 'p');
    expect(look.look.value.style).toBe('wireframe');
    sh.apply('zebra', look, an, 'p');
    expect(an.opts.value.mode).toBe('zebra');
    sh.apply('standard', look, an, 'p');
    expect(an.opts.value.mode).toBe('off');
    expect(look.look.value.style).toBe('shadedEdges');
  });
  it('a sky is chosen by time of day, toggles off when picked again, and Standard clears it', () => {
    const { sh, look, an } = setup();
    sh.toggleSky('dusk');
    expect(sh.sky.value).toBe(18); expect(sh.skyId()).toBe('dusk');
    sh.toggleSky('night'); expect(sh.skyId()).toBe('night');
    sh.toggleSky('night'); expect(sh.sky.value).toBeNull();
    sh.toggleSky('catia'); expect(sh.skyId()).toBe('catia'); expect(sh.sky.value).toBe(100);
    sh.toggleSky('catia'); expect(sh.sky.value).toBeNull();
    sh.toggleSky('noon'); sh.apply('standard', look, an, 'p');
    expect(sh.sky.value).toBeNull();
  });
  it('does not touch the analysis mode a user had when a non-zebra shader is picked', () => {
    const { look, an, sh } = setup();
    an.set({ mode: 'gaussian' });
    sh.apply('metallic', look, an, 'p');
    expect(an.opts.value.mode).toBe('gaussian');
  });
});
