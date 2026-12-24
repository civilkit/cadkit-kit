import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { FeatureEditor, sectionsOf, enterConfirms } from './FeatureEditor';

afterEach(cleanup);

const EXTRUDE = { type: 'extrude', id: 'F2', name: 'Boss', op: 'add', sketch: 'F1', end: 'blind', depth: 5, flip: false };

describe('sectionsOf', () => {
  it('a helix shows only the two of pitch, revolutions and height that its Defined by choice uses', () => {
    const shown = (definedBy: string) => sectionsOf({ type: 'helix', sketch: 'F1', definedBy, pitch: 1, revolutions: 5, height: 10, startAngle: 0 } as never).flatMap((x) => x.fields.map((f) => f.path)).filter((p) => ['pitch', 'revolutions', 'height'].includes(p)).sort();
    expect(shown('pitchRevs')).toEqual(['pitch', 'revolutions']);
    expect(shown('heightRevs')).toEqual(['height', 'revolutions']);
    expect(shown('heightPitch')).toEqual(['height', 'pitch']);
  });
  it('groups an extrude into profile and operation', () => {
    const secs = sectionsOf(EXTRUDE);
    expect(secs.map((s) => s.id)).toEqual(['profile', 'operation']);
    expect(secs[0].fields.map((f) => f.path)).toEqual(['sketch']);
    expect(secs[1].fields.map((f) => f.path).sort()).toEqual(['depth', 'end', 'flip', 'op']);
    expect(secs[0].title).not.toContain('ui.editor');
  });

  it('a feature type with no grouping gets one section with every field', () => {
    const secs = sectionsOf({ type: 'nonsense', id: 'F9', alpha: 1, beta: 'x', on: true });
    expect(secs.length).toBe(1);
    expect(secs[0].fields.map((f) => f.path).sort()).toEqual(['alpha', 'beta', 'on']);
  });
});

describe('geometry reference fields', () => {
  it('a draft shows its neutral plane object as text, a plane feature its mode, offset and flip', () => {
    const draft = sectionsOf({ type: 'draft', id: 'F3', neutral: { kind: 'std', id: 'front' }, faces: ['F2.S.e1'], angle: 3 });
    const neutral = draft.flatMap((s) => s.fields).find((f) => f.path === 'neutral')!;
    expect(neutral.value).toBe('std front');
    const plane = sectionsOf({ type: 'plane', id: 'F4', mode: 'offset', base: { kind: 'std', id: 'top' }, offset: 10, flip: false });
    expect(plane[0].fields.map((f) => f.path)).toEqual(['mode', 'offset', 'flip']);
    // a sketch's plane is not an editable reference field
    expect(sectionsOf({ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' } }).flatMap((s) => s.fields).map((f) => f.path)).not.toContain('plane');
  });
  it('the plane mode dropdown offers plane modes only', () => {
    const { container } = render(<FeatureEditor feature={{ type: 'plane', id: 'F4', mode: 'offset', offset: 10 }} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    const opts = [...container.querySelectorAll('[data-path="mode"] option')].map((o) => (o as HTMLOptionElement).value);
    expect(opts).toContain('mid');
    expect(opts).not.toContain('delete');
  });
  it('a faceted knurl band offers its pattern as a dropdown', () => {
    const feature = { type: 'knurlBand', id: 'F3', axis: 'z', center: [0, 0], radius: 10, from: 0, to: 12, pattern: 'diamond', count: 24, depth: 0.5 };
    const { container } = render(<FeatureEditor feature={feature} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    const opts = [...container.querySelectorAll('[data-path="pattern"] option')].map((o) => (o as HTMLOptionElement).value);
    expect(opts).toEqual(['diamond', 'pyramid']);
  });
});

describe('FeatureEditor', () => {
  it('shows the feature title and section headings', () => {
    const { container } = render(
      <FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(container.querySelector('.fedit-title')!.textContent).toContain('Extrude');
    expect(container.querySelector('.fedit-title')!.textContent).toContain('Boss');
    const heads = [...container.querySelectorAll('.fedit-sec-head')].map((h) => h.textContent);
    expect(heads.length).toBe(2);
    expect(heads.join(' ')).toContain('Profile');
    expect(heads.join(' ')).toContain('Operation');
  });

  it('holds a draft in component state and reports changes through onDraft', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const { container } = render(
      <FeatureEditor feature={EXTRUDE} onDraft={(v) => drafts.push(v)} onConfirm={() => {}} onCancel={() => {}} />,
    );
    const input = container.querySelector('[data-path="depth"] input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '12' } });
    expect(drafts.at(-1)).toEqual({ depth: 12 });
    expect(input.value).toBe('12'); // the component state, not the original feature
  });

  it('confirm sends the whole draft once; cancel calls onCancel and confirms nothing more', () => {
    const confirms: Array<Record<string, unknown>> = [];
    let cancelled = 0;
    const { container } = render(
      <FeatureEditor
        feature={EXTRUDE}
        onDraft={() => {}}
        onConfirm={(v) => confirms.push(v)}
        onCancel={() => { cancelled += 1; }}
      />,
    );
    const input = container.querySelector('[data-path="depth"] input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(container.querySelector('.fedit-confirm')!);
    expect(confirms).toEqual([{ depth: 12 }]);
    fireEvent.click(container.querySelector('.fedit-cancel')!);
    expect(cancelled).toBe(1);
    expect(confirms.length).toBe(1);
  });

  it('Enter confirms and Escape cancels', () => {
    const confirms: unknown[] = [];
    let cancelled = 0;
    const { container } = render(
      <FeatureEditor
        feature={EXTRUDE}
        onDraft={() => {}}
        onConfirm={(v) => confirms.push(v)}
        onCancel={() => { cancelled += 1; }}
      />,
    );
    fireEvent.keyDown(container.querySelector('.fedit')!, { key: 'Enter' });
    expect(confirms.length).toBe(1);
    fireEvent.keyDown(container.querySelector('.fedit')!, { key: 'Escape' });
    expect(cancelled).toBe(1);
  });

  it('Enter on a select does not confirm, Ctrl+Enter does', () => {
    const confirms: unknown[] = [];
    const { container } = render(<FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={(v) => confirms.push(v)} onCancel={() => {}} />);
    const sel = container.querySelector('.fedit select');
    if (sel) {
      fireEvent.keyDown(sel, { key: 'Enter' });
      expect(confirms.length).toBe(0);
      fireEvent.keyDown(sel, { key: 'Enter', ctrlKey: true });
      expect(confirms.length).toBe(1);
    }
    expect(enterConfirms({ target: document.createElement('select') })).toBe(false);
    expect(enterConfirms({ target: document.createElement('input') })).toBe(true);
    expect(enterConfirms({ target: document.createElement('select'), metaKey: true })).toBe(true);
  });

  it('reference fields show a picking state while pickingPath names them', () => {
    const { container, rerender } = render(
      <FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} pickingPath={null} />,
    );
    const sketch = container.querySelector('[data-path="sketch"]')!;
    expect(sketch.className).not.toContain('picking');
    rerender(
      <FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} pickingPath="sketch" />,
    );
    expect(container.querySelector('[data-path="sketch"]')!.className).toContain('picking');
  });

  it('clicking a reference field pick control requests picking for that path', () => {
    const picks: string[] = [];
    const { container } = render(
      <FeatureEditor
        feature={EXTRUDE}
        onDraft={() => {}}
        onConfirm={() => {}}
        onCancel={() => {}}
        onPickRequest={(path) => picks.push(path)}
      />,
    );
    fireEvent.click(container.querySelector('[data-path="sketch"] .fedit-pick')!);
    expect(picks).toEqual(['sketch']);
  });

  it('a picked value arriving through props lands in the draft', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const feature = EXTRUDE;
    const { rerender } = render(
      <FeatureEditor feature={feature} onDraft={(v) => drafts.push(v)} onConfirm={() => {}} onCancel={() => {}} />,
    );
    rerender(
      <FeatureEditor
        feature={feature}
        onDraft={(v) => drafts.push(v)}
        onConfirm={() => {}}
        onCancel={() => {}}
        picked={{ path: 'sketch', value: 'F7' }}
      />,
    );
    expect(drafts.at(-1)).toEqual({ sketch: 'F7' });
  });

  it('a region picked in the view lands once: the Shapes checkboxes still work afterwards', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const shapes = [{ id: 's1', label: 'one' }, { id: 's2', label: 'two' }, { id: 's3', label: 'three' }];
    const props = { feature: EXTRUDE, shapes, onDraft: (v: Record<string, unknown>) => drafts.push(v), onConfirm: () => {}, onCancel: () => {} };
    const { container, rerender } = render(<FeatureEditor {...props} />);
    const pick = { path: 'regions', value: ['s1', 's2'] };
    rerender(<FeatureEditor {...props} picked={pick} />);
    expect(drafts.at(-1)).toEqual({ regions: ['s1', 's2'] });
    const box = (id: string) => container.querySelector(`[data-shape="${id}"] input`) as HTMLInputElement;
    expect(box('s3').checked).toBe(false);
    fireEvent.click(box('s3'));   // the pick prop is still set: it must not undo this
    expect(drafts.at(-1)).toEqual({ regions: null });
    expect(box('s3').checked).toBe(true);
    fireEvent.click(box('s1'));
    expect(drafts.at(-1)).toEqual({ regions: ['s2', 's3'] });
    expect(box('s1').checked).toBe(false);
    rerender(<FeatureEditor {...props} picked={{ path: 'regions', value: ['s3'] }} />);   // a new pick lands again
    expect(drafts.at(-1)).toEqual({ regions: ['s3'] });
  });

  it('a hole is unticked by default; ticking every box lists every shape (the hole is filled), unticking it again is the default', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const shapes = [{ id: 'outer', label: 'outer' }, { id: 'ring', label: 'ring', byDefault: false }, { id: 'hole', label: 'hole' }];
    const { container } = render(<FeatureEditor feature={EXTRUDE} shapes={shapes} onDraft={(v) => drafts.push(v)} onConfirm={() => {}} onCancel={() => {}} />);
    const box = (id: string) => container.querySelector(`[data-shape="${id}"] input`) as HTMLInputElement;
    expect([box('outer').checked, box('ring').checked, box('hole').checked]).toEqual([true, false, true]);
    fireEvent.click(box('ring'));
    expect(drafts.at(-1)).toEqual({ regions: ['outer', 'ring', 'hole'] });
    fireEvent.click(box('ring'));
    expect(drafts.at(-1)).toEqual({ regions: null });
    fireEvent.click(box('outer'));
    expect(drafts.at(-1)).toEqual({ regions: ['hole'] });
  });

  it('sections collapse and expand', () => {
    const { container } = render(
      <FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(container.querySelectorAll('.fedit-sec-fields').length).toBe(2);
    fireEvent.click(container.querySelectorAll('.fedit-sec-head')[0]);
    expect(container.querySelectorAll('.fedit-sec-fields').length).toBe(1);
    fireEvent.click(container.querySelectorAll('.fedit-sec-head')[0]);
    expect(container.querySelectorAll('.fedit-sec-fields').length).toBe(2);
  });

  it('renders an empty hint for a null feature', () => {
    const { container } = render(
      <FeatureEditor feature={null} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(container.querySelector('.fedit')!.className).toContain('empty');
  });
});

describe('edge and face list fields', () => {
  const FILLET = { type: 'fillet', id: 'F3', radius: 2, edges: [{ faces: ['A', 'B'], at: [0, 0, 0] }] };
  const EDGES = [{ faces: ['A', 'B'], at: [1, 2, 3] }, { faces: ['A', 'C'], at: [4, 5, 6] }];

  it('shows the edges and faces of a feature as editable reference fields with a Use selection button', () => {
    const { container } = render(<FeatureEditor feature={FILLET} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} onPickRequest={() => {}} />);
    const fld = container.querySelector('[data-path="edges"]')!;
    expect(fld.querySelector('.chip-text')!.textContent).toBe('Edge 1');
    expect(fld.querySelector('.fedit-pick')!.textContent).toBe('Use selection');
    const shell = render(<FeatureEditor feature={{ type: 'shell', id: 'F4', faces: ['F2.C1'], thickness: 1 }} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    // faces show as chips like edges (panel standard), the face id as the chip's tooltip
    expect(shell.container.querySelector('[data-path="faces"] .chip-text')!.textContent).toBe('Face 1');
    expect(shell.container.querySelector('[data-path="faces"] .chip')!.getAttribute('title') ?? shell.container.querySelector('[data-path="faces"] [title="F2.C1"]')?.getAttribute('title')).toBe('F2.C1');
  });

  it('the button asks for the selection; a picked list lands in the draft and is confirmed', () => {
    const asked: string[] = [];
    const drafts: Array<Record<string, unknown>> = [];
    const confirms: Array<Record<string, unknown>> = [];
    const props = { feature: FILLET, onDraft: (d: Record<string, unknown>) => drafts.push(d), onConfirm: (d: Record<string, unknown>) => confirms.push(d), onCancel: () => {}, onPickRequest: (p: string) => asked.push(p) };
    const { container, rerender } = render(<FeatureEditor {...props} />);
    fireEvent.click(container.querySelector('[data-path="edges"] .fedit-pick')!);
    expect(asked).toEqual(['edges']);
    rerender(<FeatureEditor {...props} pickingPath="edges" picked={{ path: 'edges', value: EDGES }} />);
    expect(drafts.at(-1)).toEqual({ edges: EDGES });
    expect([...container.querySelectorAll('[data-path="edges"] .chip-text')].map((c) => c.textContent)).toEqual(['Edge 1', 'Edge 2']);
    expect(container.querySelector('[data-path="edges"] .fedit-pick')!.textContent).toBe('Done');
    fireEvent.click(container.querySelector('.fedit-confirm')!);
    expect(confirms.at(-1)).toEqual({ edges: EDGES });
  });

  it('the edges show as chips with their count; a chip\'s x takes that one edge out', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const feature = { ...FILLET, edges: EDGES };
    const { container } = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} onPickRequest={() => {}} pickingPath="edges" />);
    const fld = container.querySelector('[data-path="edges"]')!;
    expect(fld.tagName).toBe('DIV');   // not a label: a tap on its text must not press the first chip's x
    expect(fld.querySelector('.fedit-count')!.textContent).toBe('2 edges');
    expect(fld.querySelector('.fedit-pick-note')).toBeTruthy();
    fireEvent.click(fld.querySelectorAll('.chip-x')[0]);
    expect(drafts.at(-1)).toEqual({ edges: [EDGES[1]] });
    expect(fld.querySelector('.fedit-count')!.textContent).toBe('1 edge');
    expect([...fld.querySelectorAll('.chip-text')].map((c) => c.textContent)).toEqual(['Edge 1']);
  });

  it('edge runs show as one chip with their edge count, and its x takes the whole run out', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const E3 = [...EDGES, { faces: ['A', 'D'], at: [7, 8, 9] }];
    const feature = { ...FILLET, edges: E3 };
    const { container } = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} onPickRequest={() => {}} pickingPath="edges" edgeRuns={() => [[0, 2], [1]]} />);
    const fld = container.querySelector('[data-path="edges"]')!;
    expect(fld.querySelector('.fedit-count')!.textContent).toBe('3 edges');   // the total that will be rounded
    expect([...fld.querySelectorAll('.chip-text')].map((c) => c.textContent)).toEqual(['Edge 1 (2 edges)', 'Edge 2']);   // never the face ids
    expect(fld.querySelector('.chip')!.getAttribute('title')).toBe('A|B');   // those are the tooltip
    cleanup();
    const named = render(<FeatureEditor feature={{ ...feature, edges: [{ faces: ['F2.C1', 'F2.S.e1'] }] }} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} onPickRequest={() => {}} pickingPath="edges" featureName={(id) => (id === 'F2' ? 'Extrude 1' : undefined)} />);
    expect(named.container.querySelector('.chip-text')!.textContent).toBe('Extrude 1 edge 1');
    fireEvent.click(fld.querySelectorAll('.chip-x')[0]);
    expect(drafts.at(-1)).toEqual({ edges: [E3[1]] });
  });

  it('the edge chips scroll in their own list; Clear empties the field; hovering a chip reports its reference', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const hov: unknown[] = [];
    const feature = { ...FILLET, edges: EDGES };
    const { container } = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} onPickRequest={() => {}} pickingPath="edges" onChipHover={(r) => hov.push(r)} />);
    const fld = container.querySelector('[data-path="edges"]')!;
    expect(fld.querySelector('ul.chips.fedit-chip-list')).toBeTruthy();
    expect(fld.querySelector('.chip.edge')).toBeTruthy();
    fireEvent.mouseEnter(fld.querySelectorAll('.chip')[1]);
    expect(hov.at(-1)).toEqual(EDGES[1]);
    fireEvent.click(fld.querySelector('.fedit-clear')!);
    expect(drafts.at(-1)).toEqual({ edges: [] });
    expect(fld.querySelector('.fedit-count')!.textContent).toBe('0 edges');
  });

  it('a list of faces shows a chip per face that lights it on hover and focus; a broken one is marked and lights nothing', () => {
    const lit: Array<[string, unknown]> = [];
    const feature = { type: 'shell', id: 'F3', faces: ['F2.top', 'F2.gone', 'F2.side'], thickness: 2 };
    const { container } = render(<FeatureEditor feature={feature} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} onRefHover={(path, item) => lit.push([path, item])} refBroken={(_p, item) => item === 'F2.gone'} />);
    const fld = container.querySelector('[data-path="faces"]')!;
    const chips = fld.querySelectorAll('.chip');
    expect(chips.length).toBe(3);
    fireEvent.mouseEnter(chips[2]);
    expect(lit.at(-1)).toEqual(['faces', 'F2.side']);
    fireEvent.mouseLeave(fld.querySelector('ul.chips')!);
    expect(lit.at(-1)).toEqual(['faces', null]);
    fireEvent.focus(chips[0].querySelector('.chip-x')!);
    expect(lit.at(-1)).toEqual(['faces', 'F2.top']);
    expect(chips[1].classList.contains('broken')).toBe(true);
    fireEvent.mouseEnter(chips[1]);
    expect(lit.at(-1)).toEqual(['faces', null]);   // a broken reference lights nothing
  });
  it('a single reference field (the sketch of an extrude) lights its target while the pointer or focus is on it', () => {
    const lit: Array<[string, unknown]> = [];
    const { container } = render(<FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} onRefHover={(path, item) => lit.push([path, item])} />);
    const fld = container.querySelector('[data-path="sketch"]')!;
    fireEvent.mouseEnter(fld);
    expect(lit.at(-1)).toEqual(['sketch', 'F1']);
    fireEvent.mouseLeave(fld);
    expect(lit.at(-1)).toEqual(['sketch', null]);
    fireEvent.focus(fld.querySelector('input')!);
    expect(lit.at(-1)).toEqual(['sketch', 'F1']);
  });

  it('picks arriving one after another each land in the draft', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const props = { feature: FILLET, onDraft: (d: Record<string, unknown>) => drafts.push(d), onConfirm: () => {}, onCancel: () => {}, onPickRequest: () => {}, pickingPath: 'edges' };
    const { container, rerender } = render(<FeatureEditor {...props} />);
    rerender(<FeatureEditor {...props} picked={{ path: 'edges', value: [FILLET.edges[0], EDGES[0]] }} />);
    rerender(<FeatureEditor {...props} picked={{ path: 'edges', value: [FILLET.edges[0], EDGES[0], EDGES[1]] }} />);
    expect(drafts.at(-1)).toEqual({ edges: [FILLET.edges[0], EDGES[0], EDGES[1]] });
    expect(container.querySelector('[data-path="edges"] .fedit-count')!.textContent).toBe('3 edges');
  });
});

describe('FeatureEditor: look', () => {
  it('uses dropdowns for operation and end condition, shows units, and does not paint an empty reference red', () => {
    const { container } = render(
      <FeatureEditor feature={{ type: 'extrude', id: 'F2', op: 'add', sketch: '', end: 'blind', depth: 5 }} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(container.querySelector('[data-path="op"] select')).toBeTruthy();
    expect(container.querySelector('[data-path="end"] select')).toBeTruthy();
    expect(container.querySelector('[data-path="depth"] .fedit-unit')!.textContent).toBe('mm');
    expect(container.querySelector('[data-path="sketch"]')!.className).not.toContain('missing');   // an empty reference is not an error: no red field
    expect(container.querySelector('.fedit-confirm')!.getAttribute('aria-label')).toBe('Confirm');
  });
  it('keeps an unknown current value selectable', () => {
    const { container } = render(
      <FeatureEditor feature={{ type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'upToFace', depth: 5 }} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect((container.querySelector('[data-path="end"] select') as HTMLSelectElement).value).toBe('upToFace');
  });
});

describe('FeatureEditor: a draft that breaks the model', () => {
  it('Confirm is greyed with the tooltip and does nothing, unless Shift is held', () => {
    const confirmed: unknown[] = [];
    const { container } = render(<FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={(n) => confirmed.push(n)} onCancel={() => {}} okBlocked="This change breaks the model (F14). Cancel or adjust." diag={<div class="diag">card</div>} hint="plain hint" />);
    const ok = container.querySelector('.fedit-confirm') as HTMLElement;
    expect(ok.getAttribute('aria-disabled')).toBe('true');
    expect(ok.getAttribute('title')).toBe('This change breaks the model (F14). Cancel or adjust.');
    fireEvent.click(ok);
    expect(confirmed.length).toBe(0);
    fireEvent.click(ok, { shiftKey: true });
    expect(confirmed.length).toBe(1);
    expect(container.querySelector('.diag')!.textContent).toBe('card');
    expect(container.querySelector('.fedit-hint')).toBeNull();
  });
});

describe('inject (the depth arrow in the viewport)', () => {
  it('a patch lands in the draft once per seq and is confirmed with it; mounting with an old seq does nothing', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const confirmed: Array<Record<string, unknown>> = [];
    const props = { feature: EXTRUDE, onDraft: (d: Record<string, unknown>) => { drafts.push(d); }, onConfirm: (d: Record<string, unknown>) => { confirmed.push(d); }, onCancel: () => {} };
    const { container, rerender } = render(<FeatureEditor {...props} inject={{ seq: 3, patch: { depth: 99 } }} />);
    expect(drafts).toEqual([]);
    rerender(<FeatureEditor {...props} inject={{ seq: 4, patch: { depth: 12.5, flip: true } }} />);
    expect(drafts.at(-1)).toEqual({ depth: 12.5, flip: true });
    expect((container.querySelector('[data-path="depth"] input') as HTMLInputElement).value).toBe('12.5');
    const n = drafts.length;
    rerender(<FeatureEditor {...props} inject={{ seq: 4, patch: { depth: 12.5, flip: true } }} />);
    expect(drafts.length).toBe(n);
    fireEvent.click(container.querySelector('.fedit-confirm')!);
    expect(confirmed.at(-1)).toEqual({ depth: 12.5, flip: true });
  });
});

describe('FeatureEditor automation hooks', () => {
  it('OK and Cancel have test ids and accessible names', () => {
    let ok = 0, no = 0;
    const { container } = render(<FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={() => { ok++; }} onCancel={() => { no++; }} />);
    const a = container.querySelector('[data-testid="feature-ok"]') as HTMLElement, b = container.querySelector('[data-testid="feature-cancel"]') as HTMLElement;
    expect([a.getAttribute('aria-label'), b.getAttribute('aria-label')]).toEqual(['Confirm', 'Cancel']);
    fireEvent.click(a); fireEvent.click(b);
    expect([ok, no]).toEqual([1, 1]);
  });
});

describe('numeric keypads', () => {
  it('Depth asks for the decimal keypad with a Done key, and has a formula key and a sign key', () => {
    const { container } = render(<FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    const i = container.querySelector('[data-path="depth"] input') as HTMLInputElement;
    expect(i.getAttribute('inputmode')).toBe('decimal');
    expect(i.getAttribute('enterkeyhint')).toBe('done');
    expect(container.querySelector('[data-path="depth"] .expr-kb')).toBeTruthy();
    expect(container.querySelector('[data-path="depth"] .expr-sign')).toBeTruthy();
  });
  it('a count asks for the digit pad', () => {
    const { container } = render(<FeatureEditor feature={{ type: 'cpattern', id: 'F5', seed: 'F2', count: 6, angle: 360 }} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    expect((container.querySelector('[data-path="count"] input') as HTMLInputElement).getAttribute('inputmode')).toBe('numeric');
    expect((container.querySelector('[data-path="angle"] input') as HTMLInputElement).getAttribute('inputmode')).toBe('decimal');
  });
});

describe('Project curve: the Wrap method', () => {
  const PC = { type: 'projectCurve', id: 'F5', sketch: 'F4', faces: ['F2.S.e1'], degree: 3, tolerance: 0.001, direction: 'both' };
  const paths = (f: Record<string, unknown>) => sectionsOf(f as never).flatMap((s) => s.fields.map((x) => x.path));
  it('a projection offers the Method (also on an older feature without one) and no wrap fields', () => {
    expect(paths(PC)).toContain('method');
    expect(paths(PC)).not.toContain('alongAxis');
    expect(paths({ ...PC, method: 'project' })).toContain('direction');
  });
  it('the wrap method shows its fields and leaves out what the kernel does not read', () => {
    const w = paths({ ...PC, method: 'wrap', alongAxis: 0, around: 0, rotation: 0, flip: false });
    expect(w).toEqual(expect.arrayContaining(['method', 'alongAxis', 'around', 'rotation', 'flip', 'degree', 'tolerance']));
    expect(w).not.toContain('direction');
  });
  it('choosing Wrap brings the wrap fields with their defaults; choosing Project takes them out again', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const { container } = render(<FeatureEditor feature={PC as never} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} />);
    const sel = [...container.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'wrap'))!;
    fireEvent.change(sel, { target: { value: 'wrap' } });
    expect(drafts.at(-1)).toMatchObject({ method: 'wrap', alongAxis: 0, around: 0, rotation: 0, flip: false });
    fireEvent.change(sel, { target: { value: 'project' } });
    expect(drafts.at(-1)).toMatchObject({ method: 'project', alongAxis: null, around: null, rotation: null, flip: null });
  });
});

describe('pipe wall (audit: the editor never offered it)', () => {
  const PIPE = { type: 'pipe', id: 'F3', op: 'add', path: { kind: 'sketch', id: 'F1' }, radius: 2 };
  it('a solid pipe still shows an empty Wall field; typing a wall writes it', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const { container } = render(<FeatureEditor feature={PIPE} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} />);
    const field = container.querySelector('[data-path="wall"] input') as HTMLInputElement;
    expect(field).not.toBeNull();
    expect(field.value).toBe('');
    fireEvent.change(field, { target: { value: '0.5' } });
    fireEvent.blur(field);
    expect(drafts.at(-1)).toMatchObject({ wall: 0.5 });
  });
  it('a pipe that has a wall shows it once', () => {
    const { container } = render(<FeatureEditor feature={{ ...PIPE, wall: 0.5 }} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    expect(container.querySelectorAll('[data-path="wall"]').length).toBe(1);
  });
});


describe('FeatureEditor problems in the title', () => {
  const feature = { id: 'F3', type: 'fillet', radius: 2 };
  const noop = { onDraft: () => {}, onConfirm: () => {}, onCancel: () => {} };
  it('shows the alert icon only while there is a problem, with the cause in the popover', () => {
    const ok = render(<FeatureEditor feature={feature} {...noop} />);
    expect(ok.container.querySelector('[data-testid="problem-badge"]')).toBeNull();
    cleanup();
    const bad = render(<FeatureEditor feature={feature} {...noop} problems={[{ id: 'a', cause: 'This fillet cannot be built.', action: 'Use a smaller radius.' }]} />);
    expect(bad.container.querySelector('.fedit-title.bad')).not.toBeNull();
    fireEvent.mouseEnter(bad.container.querySelector('.fedit-problem')!);
    expect(document.querySelector('[data-testid="problem-popover"]')!.textContent).toContain('This fillet cannot be built.');
  });
  it('a neutral hint is a note, not an alert', () => {
    const r = render(<FeatureEditor feature={feature} {...noop} hint="Click edges to add them." hintTone="neutral" />);
    expect(r.container.querySelector('.fedit-hint.neutral')).not.toBeNull();
    expect(r.container.querySelector('[role="alert"]')).toBeNull();
    expect(r.container.querySelector('[data-testid="problem-badge"]')).toBeNull();
  });
});

describe('a click on the greyed confirm button', () => {
  it('opens the problem popover instead of doing nothing', () => {
    const confirms: unknown[] = [];
    const r = render(<FeatureEditor feature={{ id: 'F3', type: 'fillet', radius: 2 }} onDraft={() => {}} onConfirm={(v) => confirms.push(v)} onCancel={() => {}} okBlocked="This can't be built yet." problems={[{ id: 'a', cause: 'The fillet is too wide.' }]} />);
    expect(document.querySelector('[data-testid="problem-popover"]')).toBeNull();
    fireEvent.click(r.container.querySelector('[data-testid="feature-ok"]')!);
    expect(confirms).toEqual([]);
    expect(document.querySelector('[data-testid="problem-popover"]')!.textContent).toContain('The fillet is too wide.');
  });
});

describe('Escape from anywhere while the editor is open', () => {
  const feature = { id: 'F3', type: 'fillet', radius: 2 };
  it('cancels when the focus is outside the card; a text box elsewhere and an open dialog keep their Escape', () => {
    let cancelled = 0;
    render(<FeatureEditor feature={feature} onDraft={() => {}} onConfirm={() => {}} onCancel={() => { cancelled++; }} />);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(cancelled).toBe(1);
    const box = document.createElement('input'); document.body.appendChild(box);
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(cancelled).toBe(1);   // a text box elsewhere keeps it
    box.remove();
    const dlg = document.createElement('div'); dlg.setAttribute('role', 'dialog'); document.body.appendChild(dlg);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(cancelled).toBe(1);   // an open dialog keeps it
    dlg.remove();
  });
  it('a key inside the card cancels once (the card handles it, not the page as well)', () => {
    let cancelled = 0;
    const r = render(<FeatureEditor feature={feature} onDraft={() => {}} onConfirm={() => {}} onCancel={() => { cancelled++; }} />);
    fireEvent.keyDown(r.container.querySelector('.fedit')!, { key: 'Escape' });
    expect(cancelled).toBe(1);
  });
});

describe('FeatureEditor on a phone (compact)', () => {
  const ids = (c: HTMLElement) => [...c.querySelectorAll('.fedit-sec')].map((s) => (s.querySelector('.fedit-sec-title') as HTMLElement).textContent);
  it('puts the values first and folds a profile that is already picked into one line after them', () => {
    const { container } = render(<FeatureEditor compact feature={EXTRUDE} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    const titles = ids(container as HTMLElement);
    expect(titles.indexOf('Operation')).toBeLessThan(titles.indexOf('Profile'));
    const profile = [...container.querySelectorAll('.fedit-sec')].find((s) => s.querySelector('.fedit-sec-title')?.textContent === 'Profile')!;
    expect(profile.classList.contains('closed')).toBe(true);
    expect(profile.querySelector('.fedit-sec-sum')?.textContent).toBeTruthy();
    fireEvent.click(profile.querySelector('.fedit-sec-head')!);
    expect(container.querySelector('.fedit-sec:not(.closed) .fedit-sec-title')).not.toBeNull();
  });
  it('without compact the order and the open sections are unchanged', () => {
    const { container } = render(<FeatureEditor feature={EXTRUDE} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    expect(ids(container as HTMLElement)[0]).toBe('Profile');
    expect(container.querySelector('.fedit-sec.closed')).toBeNull();
  });
});

describe('Helix editor follows the draft', () => {
  it('choosing "Height and revolutions" in the open editor shows the Height field (and hides Pitch) at once', () => {
    const helix = { type: 'helix', id: 'F2', sketch: 'F1', definedBy: 'pitchRevs', pitch: 2, revolutions: 5, height: 10, startAngle: 0, leftHand: false };
    const { container } = render(<FeatureEditor feature={helix} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    const labels = () => [...container.querySelectorAll('.fedit-fld-label')].map((l) => l.textContent);
    expect(labels()).toContain('Pitch');
    expect(labels()).not.toContain('Height');
    const sel = [...container.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'heightRevs'))!;
    fireEvent.change(sel, { target: { value: 'heightRevs' } });
    expect(labels()).toContain('Height');
    expect(labels()).not.toContain('Pitch');
  });
});

describe('a preview that fails', () => {
  const fillet = { id: 'F3', type: 'fillet', radius: 100, edges: [] };
  const problems = [{ id: 'F3:blendTooBig', cause: 'The radius is too big for this edge.', action: 'Set the radius to 22.26 mm or less.' }];
  it('says so in the panel, without opening the badge', () => {
    const r = render(<FeatureEditor feature={fillet} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} problems={problems} />);
    expect(r.getByTestId('fedit-inline-problem').textContent).toBe('The radius is too big for this edge. Set the radius to 22.26 mm or less.');
  });
  it('leaves it to a richer card or hint when the app gives one, and shows nothing when all is well', () => {
    const a = render(<FeatureEditor feature={fillet} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} problems={problems} hint="Preview failed" />);
    expect(a.queryByTestId('fedit-inline-problem')).toBeNull();
    const b = render(<FeatureEditor feature={fillet} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    expect(b.queryByTestId('fedit-inline-problem')).toBeNull();
  });
});

describe('FeatureEditor: references and section headers (panel standard)', () => {
  const noop = { onDraft: () => {}, onConfirm: () => {}, onCancel: () => {} };
  const ext = { id: 'F2', type: 'extrude', sketch: 'F1', op: 'add', end: 'blind', depth: 10 };
  it('a profile sketch shows its feature name with the id as the tooltip; with no name the id stays editable', () => {
    const a = render(<FeatureEditor feature={ext} {...noop} featureName={(id) => (id === 'F1' ? 'Base sketch' : undefined)} />);
    const box = a.container.querySelector('[data-path="sketch"] input') as HTMLInputElement;
    expect(box.value).toBe('Base sketch');
    expect(box.title).toBe('F1');
    expect(box.readOnly).toBe(true);
    cleanup();
    const b = render(<FeatureEditor feature={ext} {...noop} />);
    const raw = b.container.querySelector('[data-path="sketch"] input') as HTMLInputElement;
    expect(raw.value).toBe('F1');
    expect(raw.readOnly).toBe(false);
  });
  it('a section header folds with Enter or Space and does not confirm the feature', () => {
    try { localStorage.clear(); } catch { /* none */ }
    let confirmed = 0;
    const a = render(<FeatureEditor feature={ext} {...noop} onConfirm={() => { confirmed++; }} />);
    const head = a.container.querySelector('.fedit-sec-head') as HTMLElement;
    expect(head.getAttribute('role')).toBe('button');
    expect(head.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(head, { key: 'Enter' });
    expect(a.container.querySelector('.fedit-sec-head')!.getAttribute('aria-expanded')).toBe('false');
    expect(confirmed).toBe(0);
    fireEvent.keyDown(a.container.querySelector('.fedit-sec-head')!, { key: ' ' });
    expect(a.container.querySelector('.fedit-sec-head')!.getAttribute('aria-expanded')).toBe('true');
    try { localStorage.clear(); } catch { /* none */ }
  });
});

describe('FeatureEditor: face picks (panel standard)', () => {
  const noop = { onDraft: () => {}, onConfirm: () => {}, onCancel: () => {} };
  it('a Shell lists its open faces as named chips under "Faces to remove", and a chip x takes one out', () => {
    let last: Record<string, unknown> = {};
    const shell = { id: 'F3', type: 'shell', faces: ['F2.C1', 'F2.S.e1'], thickness: 2 };
    const a = render(<FeatureEditor feature={shell} {...noop} onDraft={(d) => { last = d; }} onPickRequest={() => {}} featureName={(id) => (id === 'F2' ? 'Plate' : undefined)} />);
    const fld = a.container.querySelector('[data-path="faces"]')!;
    expect(fld.querySelector('.fedit-fld-label')!.textContent).toBe('Faces to remove');
    expect(fld.querySelector('.fedit-count')!.textContent).toBe('2 faces');
    expect(fld.querySelector('input[type="text"]')).toBeNull();
    const chips = [...fld.querySelectorAll('.chip')].map((c) => c.textContent);
    expect(chips[0]).toContain('Plate face 1');
    fireEvent.click(fld.querySelector('.chip button[aria-label="Remove this face"]')!);
    expect(last.faces).toEqual(['F2.S.e1']);
  });
  it('a Draft puts its faces first and the neutral plane in its own Reference section', () => {
    const secs = sectionsOf({ type: 'draft', faces: ['F2.C1'], angle: 3, neutral: { kind: 'std', id: 'top' }, flip: false } as never);
    expect(secs.map((x) => x.id)).toEqual(['faces', 'reference', 'operation']);
  });
});

describe('FeatureEditor: generic panels (panel standard)', () => {
  const noop = { onDraft: () => {}, onConfirm: () => {}, onCancel: () => {} };
  it('never offers Suppressed as a field, and the header leaves out a name that only repeats the type', () => {
    const plain = render(<FeatureEditor feature={{ id: 'F5', type: 'boundingSolid', padding: 1 }} {...noop} />);
    const typeLabel = plain.container.querySelector('.fedit-title')!.textContent!;
    cleanup();
    const a = render(<FeatureEditor feature={{ id: 'F5', type: 'boundingSolid', name: typeLabel, padding: 1, suppressed: true }} {...noop} />);
    expect(a.container.querySelector('[data-path="suppressed"]')).toBeNull();
    expect(a.container.querySelector('.fedit-title')!.textContent).toBe(typeLabel);
    cleanup();
    const b = render(<FeatureEditor feature={{ id: 'F5', type: 'boundingSolid', name: 'Stock', padding: 1 }} {...noop} />);
    expect(b.container.querySelector('.fedit-title')!.textContent).toContain('— Stock');
  });
  it('a Wrap groups its fields: profile, face, operation, placement, options', () => {
    const secs = sectionsOf({ type: 'wrap', sketch: 'F1', face: 'F2.C1', op: 'add', depth: 1, method: 'auto', alongAxis: 0, around: 0, rotation: 0, taper: 0, flip: false } as never);
    expect(secs.map((x) => x.id)).toEqual(['profile', 'faces', 'operation', 'placement', 'options']);
  });
});

describe('FeatureEditor: patterns and helix (panel standard)', () => {
  const noop = { onDraft: () => {}, onConfirm: () => {}, onCancel: () => {} };
  it('features to repeat show as chips with their names, the id as the tooltip', () => {
    const a = render(<FeatureEditor feature={{ id: 'F6', type: 'lpattern', seeds: ['F4', 'F5'], count: 3, spacing: 10 }} {...noop} onPickRequest={() => {}} featureName={(id) => ({ F4: 'Hole', F5: 'Bolt hole' } as Record<string, string>)[id]} />);
    const fld = a.container.querySelector('[data-path="seeds"]')!;
    expect([...fld.querySelectorAll('.chip-text')].map((c) => c.textContent)).toEqual(['Hole', 'Bolt hole']);
    expect(fld.querySelector('.fedit-count')!.textContent).toBe('2 features');
    expect(fld.querySelector('input[type="text"]')).toBeNull();
  });
  it('an options form with `before` is drawn before that generic section', () => {
    const options = () => ({ hide: new Set<string>(), node: <div data-testid="axis-form" />, before: 'operation' });
    const a = render(<FeatureEditor feature={{ id: 'F6', type: 'cpattern', seeds: ['F4'], count: 4, angle: 360 }} {...noop} options={options} />);
    const order = [...a.container.querySelectorAll('[data-testid="axis-form"], .fedit-sec')].map((e) => e.getAttribute('data-testid') ?? 'sec');
    expect(order.indexOf('axis-form')).toBe(1);   // after Seeds, before Operation
    expect(a.container.querySelectorAll('[data-testid="axis-form"]').length).toBe(1);
  });
  it('a helix shows its pitch in mm and its start angle in degrees', () => {
    const a = render(<FeatureEditor feature={{ id: 'F7', type: 'helix', sketch: 'F1', definedBy: 'pitchRevs', pitch: 5, revolutions: 3, startAngle: 0 }} {...noop} />);
    expect(a.container.querySelector('[data-path="pitch"] .fedit-unit')?.textContent).toBe('mm');
    expect(a.container.querySelector('[data-path="startAngle"] .fedit-unit')?.textContent).toBe('°');
  });
});
