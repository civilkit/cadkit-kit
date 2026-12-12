import { describe, expect, it } from 'vitest';
import { PyError, type Expr, type Stmt } from './ast';
import { looksLikePyCad, parse } from './parser';

const stmts = (src: string): Stmt[] => parse(src).body;
const first = (src: string): Stmt => stmts(src)[0];
/** The right-hand side of `x = <expr>`. */
const rhs = (expr: string): Expr => {
  const s = first(`x = ${expr}\n`);
  if (s.k !== 'assign') throw new Error('not an assignment');
  return s.value;
};
const err = (src: string): PyError => {
  try { parse(src); } catch (e) { if (e instanceof PyError) return e; throw e; }
  throw new Error('expected a PyError');
};

describe('parse: a small program', () => {
  const src = `import sand3d as s3d
import math

WIDTH = 40.0
HEIGHT = 12
LABEL = "plate"

def plate(w, h=HEIGHT):
    body = s3d.box(LABEL, w, w / 2, h)
    return body

for i in range(3):
    part = plate(WIDTH + i * 2)
    name = f"part_{i}"
`;
  it('reads the statements in order', () => {
    const body = stmts(src);
    expect(body.map((s) => s.k)).toEqual(['import', 'import', 'assign', 'assign', 'assign', 'def', 'for']);
    expect(body[0]).toMatchObject({ k: 'import', names: ['s3d'] });
    expect(body[1]).toMatchObject({ k: 'import', names: ['math'] });
  });

  it('keeps defaults, nested blocks and lines', () => {
    const body = stmts(src);
    const def = body[5];
    if (def.k !== 'def') throw new Error('def');
    expect(def.name).toBe('plate');
    expect(def.params.map((p) => p.name)).toEqual(['w', 'h']);
    expect(def.params[0].default).toBeUndefined();
    expect(def.params[1].default).toMatchObject({ k: 'name', id: 'HEIGHT' });
    expect(def.body.map((s) => s.k)).toEqual(['assign', 'return']);
    expect(def.line).toBe(8);
    expect(def.body[0].line).toBe(9);
    expect(body[6].line).toBe(12);
  });

  it('parses the f-string field into an expression', () => {
    const loop = stmts(src)[6];
    if (loop.k !== 'for') throw new Error('for');
    const last = loop.body[1];
    if (last.k !== 'assign') throw new Error('assign');
    expect(last.value).toMatchObject({ k: 'fstr' });
    const parts = (last.value as { parts: Array<string | Expr> }).parts;
    expect(parts[0]).toBe('part_');
    expect(parts[1]).toMatchObject({ k: 'name', id: 'i' });
  });
});

describe('parse: expressions and precedence', () => {
  it('multiplication binds tighter than addition', () => {
    const e = rhs('1 + 2 * 3');
    expect(e).toMatchObject({ k: 'bin', op: '+', l: { k: 'num', v: 1 }, r: { k: 'bin', op: '*' } });
  });

  it('- 2 ** 2 is -(2 ** 2) and ** is right associative', () => {
    expect(rhs('-2 ** 2')).toMatchObject({ k: 'unary', op: '-', e: { k: 'bin', op: '**', l: { v: 2 }, r: { v: 2 } } });
    const e = rhs('2 ** 3 ** 2');
    expect(e).toMatchObject({ k: 'bin', op: '**', l: { v: 2 }, r: { k: 'bin', op: '**', l: { v: 3 }, r: { v: 2 } } });
    expect(rhs('2 ** -1')).toMatchObject({ k: 'bin', op: '**', r: { k: 'unary', op: '-' } });
  });

  it('subtraction and division are left associative', () => {
    expect(rhs('10 - 4 - 3')).toMatchObject({ op: '-', l: { op: '-', l: { v: 10 }, r: { v: 4 } }, r: { v: 3 } });
    expect(rhs('a / b // c % d')).toMatchObject({ op: '%', l: { op: '//', l: { op: '/' } } });
  });

  it('comparison chains, not in, is not', () => {
    expect(rhs('0 < x <= 5')).toMatchObject({ k: 'cmp', ops: ['<', '<='], items: [{ v: 0 }, { id: 'x' }, { v: 5 }] });
    expect(rhs('a not in b')).toMatchObject({ k: 'cmp', ops: ['not in'] });
    expect(rhs('a is not None')).toMatchObject({ k: 'cmp', ops: ['is not'], items: [{ id: 'a' }, { k: 'const', v: null }] });
  });

  it('not, and, or nest the right way round', () => {
    expect(rhs('a or b and not c')).toMatchObject({ k: 'bool', op: 'or', items: [{ id: 'a' }, { k: 'bool', op: 'and', items: [{ id: 'b' }, { k: 'unary', op: 'not', e: { id: 'c' } }] }] });
  });

  it('the conditional expression and lambda', () => {
    expect(rhs('1 if a else 2')).toMatchObject({ k: 'ifexp', test: { id: 'a' }, body: { v: 1 }, orelse: { v: 2 } });
    expect(rhs('lambda p, q: p + q')).toMatchObject({ k: 'lambda', params: ['p', 'q'], body: { k: 'bin', op: '+' } });
    expect(rhs('lambda: 3')).toMatchObject({ k: 'lambda', params: [] });
  });

  it('True, False and None are constants', () => {
    expect(rhs('True')).toMatchObject({ k: 'const', v: true });
    expect(rhs('False')).toMatchObject({ k: 'const', v: false });
    expect(rhs('None')).toMatchObject({ k: 'const', v: null });
  });
});

describe('parse: numbers and strings', () => {
  it('reads ints, floats, exponents, underscores and hex', () => {
    expect(rhs('1_000')).toMatchObject({ v: 1000, raw: '1_000' });
    expect(rhs('.5')).toMatchObject({ v: 0.5 });
    expect(rhs('1e-3')).toMatchObject({ v: 0.001 });
    expect(rhs('2.5E2')).toMatchObject({ v: 250 });
    expect(rhs('0x1F')).toMatchObject({ v: 31 });
    expect(rhs('3.')).toMatchObject({ v: 3 });
  });

  it('joins neighbouring strings, handles escapes, raw strings and triple quotes', () => {
    expect(rhs('"ab" \'cd\'')).toMatchObject({ k: 'str', v: 'abcd' });
    expect(rhs('"a\\tb"')).toMatchObject({ v: 'a\tb' });
    expect(rhs('r"a\\tb"')).toMatchObject({ v: 'a\\tb' });
    const doc = first('"""A docstring\nover two lines"""\nx = 1\n');
    expect(doc).toMatchObject({ k: 'expr', e: { k: 'str', v: 'A docstring\nover two lines' } });
    expect(stmts('"""A docstring\nover two lines"""\nx = 1\n')[1].line).toBe(3);
  });

  it('f-strings: fields, format specs, doubled braces', () => {
    const e = rhs('f"{{x}}={x:.2f} and {a + 1!r}"');
    if (e.k !== 'fstr') throw new Error('fstr');
    expect(e.parts[0]).toBe('{x}=');
    expect(e.parts[1]).toMatchObject({ k: 'name', id: 'x' });
    expect(e.parts[2]).toBe(' and ');
    expect(e.parts[3]).toMatchObject({ k: 'bin', op: '+' });
  });
});

describe('parse: calls, collections, slices', () => {
  it('keyword arguments and star arguments', () => {
    const e = rhs('f(1, *rest, key=2, other=x + 1)');
    expect(e).toMatchObject({ k: 'call', fn: { id: 'f' }, args: [{ v: 1 }, { k: 'star', e: { id: 'rest' } }] });
    expect((e as { kwargs: Array<{ name: string }> }).kwargs.map((k) => k.name)).toEqual(['key', 'other']);
  });

  it('attribute calls and chained postfix', () => {
    expect(rhs('s3d.box("b", 1, 2, 3).face("top")')).toMatchObject({ k: 'call', fn: { k: 'attr', name: 'face', e: { k: 'call', fn: { k: 'attr', name: 'box' } } } });
  });

  it('lists, tuples, dicts, trailing commas and star in displays', () => {
    expect(rhs('[1, 2, 3,]')).toMatchObject({ k: 'list', items: [{ v: 1 }, { v: 2 }, { v: 3 }] });
    expect(rhs('(1, 2)')).toMatchObject({ k: 'tuple', items: [{ v: 1 }, { v: 2 }] });
    expect(rhs('()')).toMatchObject({ k: 'tuple', items: [] });
    expect(rhs('(5,)')).toMatchObject({ k: 'tuple', items: [{ v: 5 }] });
    expect(rhs('[*a, 0]')).toMatchObject({ k: 'list', items: [{ k: 'star' }, { v: 0 }] });
    expect(rhs('{"a": 1, "b": 2}')).toMatchObject({ k: 'dict', entries: [[{ v: 'a' }, { v: 1 }], [{ v: 'b' }, { v: 2 }]] });
    expect(rhs('(7)')).toMatchObject({ k: 'num', v: 7 });
  });

  it('indexing and slices', () => {
    expect(rhs('a[1]')).toMatchObject({ k: 'index', idx: { v: 1 } });
    expect(rhs('a[1:]')).toMatchObject({ k: 'index', idx: { k: 'slice', lo: { v: 1 } } });
    const s = rhs('a[:2]') as { idx: { lo?: unknown; hi?: unknown } };
    expect(s.idx.lo).toBeUndefined();
    expect(s.idx.hi).toMatchObject({ v: 2 });
    expect(rhs('a[::2]')).toMatchObject({ idx: { k: 'slice', step: { v: 2 } } });
    expect(rhs('a[1, 2]')).toMatchObject({ idx: { k: 'tuple' } });
  });
});

describe('parse: comprehensions', () => {
  it('two generators and conditions', () => {
    const e = rhs('[(i, j) for i in range(3) for j in range(i) if i != j if j > 0]');
    if (e.k !== 'comp') throw new Error('comp');
    expect(e.elt).toMatchObject({ k: 'tuple' });
    expect(e.gens).toHaveLength(2);
    expect(e.gens[0].target).toMatchObject({ id: 'i' });
    expect(e.gens[1].ifs).toHaveLength(2);
    expect(e.gens[1].ifs[0]).toMatchObject({ k: 'cmp', ops: ['!='] });
  });

  it('tuple targets and an `in` test in the condition', () => {
    const e = rhs('[a * b for a, b in pairs if a in allowed]');
    if (e.k !== 'comp') throw new Error('comp');
    expect(e.gens[0].target).toMatchObject({ k: 'tuple', items: [{ id: 'a' }, { id: 'b' }] });
    expect(e.gens[0].ifs[0]).toMatchObject({ k: 'cmp', ops: ['in'] });
  });

  it('a generator expression as the only call argument', () => {
    const e = rhs('sum(w * 2 for w in widths)');
    expect(e).toMatchObject({ k: 'call', args: [{ k: 'comp', elt: { k: 'bin' }, gens: [{ iter: { id: 'widths' } }] }] });
  });
});

describe('parse: statements', () => {
  it('tuple unpacking, chained and augmented assignment, annotation dropped', () => {
    expect(first('a, b = 1, 2\n')).toMatchObject({ k: 'assign', targets: [{ k: 'tuple', items: [{ id: 'a' }, { id: 'b' }] }], value: { k: 'tuple' } });
    expect(first('a = b = 3\n')).toMatchObject({ k: 'assign', targets: [{ id: 'a' }, { id: 'b' }], value: { v: 3 } });
    expect(first('a += 2\n')).toMatchObject({ k: 'augassign', op: '+', target: { id: 'a' }, value: { v: 2 } });
    expect(first('n **= 2\n')).toMatchObject({ k: 'augassign', op: '**' });
    expect(first('size: float = 3\n')).toMatchObject({ k: 'assign', targets: [{ id: 'size' }], value: { v: 3 } });
  });

  it('for with tuple target, for/else, while, break and continue', () => {
    const f = first('for i, (a, b) in enumerate(items):\n    if a:\n        continue\n    break\nelse:\n    pass\n');
    if (f.k !== 'for') throw new Error('for');
    expect(f.target).toMatchObject({ k: 'tuple', items: [{ id: 'i' }, { k: 'tuple' }] });
    expect(f.body.map((s) => s.k)).toEqual(['if', 'break']);
    expect(f.orelse.map((s) => s.k)).toEqual(['pass']);
    expect(first('while n > 0:\n    n -= 1\n')).toMatchObject({ k: 'while', body: [{ k: 'augassign' }] });
  });

  it('if / elif / else nests the elif in orelse', () => {
    const s = first('if a:\n    x = 1\nelif b:\n    x = 2\nelse:\n    x = 3\n');
    if (s.k !== 'if') throw new Error('if');
    expect(s.orelse).toHaveLength(1);
    const e = s.orelse[0];
    if (e.k !== 'if') throw new Error('elif');
    expect(e.test).toMatchObject({ id: 'b' });
    expect(e.orelse[0]).toMatchObject({ k: 'assign', value: { v: 3 } });
  });

  it('a one-line block and semicolons', () => {
    expect(first('if a: x = 1\n')).toMatchObject({ k: 'if', body: [{ k: 'assign' }] });
    expect(stmts('a = 1; b = 2\n').map((s) => s.k)).toEqual(['assign', 'assign']);
  });

  it('def with *args, annotations, return annotation, global and assert accepted', () => {
    const d = first('def f(a: float, *rest, k: int = 2) -> float:\n    global g\n    assert a > 0, "positive"\n    return a\n');
    if (d.k !== 'def') throw new Error('def');
    expect(d.params).toMatchObject([{ name: 'a' }, { name: 'rest', star: true }, { name: 'k', default: { v: 2 } }]);
    expect(d.body.map((s) => s.k)).toEqual(['pass', 'pass', 'return']);
  });

  it('import forms bind the right names', () => {
    expect(first('import a.b as c\n')).toMatchObject({ names: ['c'] });
    expect(first('import a.b\n')).toMatchObject({ names: ['a'] });
    expect(first('from sand3d import Frame, ring as r\n')).toMatchObject({ names: ['Frame', 'r'] });
    expect(first('import math, sand3d as s3d\n')).toMatchObject({ names: ['math', 's3d'] });
  });
});

describe('parse: layout', () => {
  it('dedents two levels at once', () => {
    const body = stmts('def f():\n    for i in x:\n        y = i\nz = 1\n');
    expect(body.map((s) => s.k)).toEqual(['def', 'assign']);
    const d = body[0];
    if (d.k !== 'def') throw new Error('def');
    expect(d.body).toHaveLength(1);
    expect(d.body[0].k).toBe('for');
  });

  it('blank lines and comments between and inside blocks do not matter', () => {
    const src = '# header\n\ndef f():\n    # inside\n\n    a = 1   # trailing\n\n# a comment at column 0 inside the block\n    b = 2\n\nc = 3\n';
    const body = stmts(src);
    expect(body.map((s) => s.k)).toEqual(['def', 'assign']);
    const d = body[0];
    if (d.k !== 'def') throw new Error('def');
    expect(d.body).toHaveLength(2);
    expect(body[1].line).toBe(11);
  });

  it('continuation inside brackets and after a backslash', () => {
    const e = first('x = f(1,\n      2,\n  3)\ny = 1 + \\\n    2\n');
    expect(e).toMatchObject({ k: 'assign', value: { k: 'call', args: [{ v: 1 }, { v: 2 }, { v: 3 }] } });
    const body = stmts('x = [\n  1,\n  2,\n]\ny = 1 + \\\n    2\n');
    expect(body).toHaveLength(2);
    expect(body[1].line).toBe(5);
  });

  it('a file without a final newline, CRLF line ends and a byte order mark', () => {
    expect(stmts('x = 1').map((s) => s.k)).toEqual(['assign']);
    expect(stmts('x = 1\r\ny = 2\r\n')).toHaveLength(2);
    expect(stmts('\uFEFFx = 1\n')).toHaveLength(1);
    expect(stmts('')).toEqual([]);
  });
});

describe('parse: errors are plain words with the line', () => {
  it('class and try', () => {
    const c = err('x = 1\n\nclass A:\n    pass\n');
    expect(c.line).toBe(3);
    expect(c.message).toContain("'class'");
    expect(c.message).toContain('does not read');
    expect(err('try:\n    x = 1\nexcept E:\n    pass\n')).toMatchObject({ line: 1 });
  });

  it('decorators, yield, ** keyword parameters; a ** argument in a call is read', () => {
    expect(err('@cache\ndef f(): pass\n').message).toContain('decorator');
    expect(err('def f():\n    yield 1\n').line).toBe(2);
    expect(err('def f(**kw):\n    pass\n').message).toContain('keyword arguments');
    const c = first('f(1, **opts)\n') as unknown as { e: { kwargs: Array<{ name: string }> } };
    expect(c.e.kwargs.map((k) => k.name)).toEqual(['**']);
  });
});

describe('parse: with, raise, bitwise operators, ..., sets, dictionary comprehensions, imports', () => {
  it('a with block holds its items and its body', () => {
    const w = first('with s3d.facets(12, smooth=True), open(f) as g:\n    x = 1\n    y = 2\n');
    expect(w).toMatchObject({ k: 'with', items: [{ e: { k: 'call' } }, { e: { k: 'call' }, as: { k: 'name', id: 'g' } }], line: 1 });
    expect((w as Extract<Stmt, { k: 'with' }>).body).toHaveLength(2);
    expect(first('with (a as b, c):\n    pass\n')).toMatchObject({ k: 'with', items: [{ as: { id: 'b' } }, { e: { id: 'c' } }] });
  });
  it('raise, with or without a value', () => {
    expect(first('raise ValueError("x")\n')).toMatchObject({ k: 'raise', e: { k: 'call' } });
    expect(first('raise\n')).toMatchObject({ k: 'raise' });
    expect(first('raise E from err\n')).toMatchObject({ k: 'raise', e: { k: 'name', id: 'E' } });
  });
  it('bitwise operators with Python precedence, and ~', () => {
    expect(rhs('a | b & c')).toMatchObject({ k: 'bin', op: '|', r: { k: 'bin', op: '&' } });
    expect(rhs('a << 2 | 1')).toMatchObject({ k: 'bin', op: '|', l: { k: 'bin', op: '<<' } });
    expect(rhs('a | (b < 6)')).toMatchObject({ k: 'bin', op: '|', r: { k: 'cmp' } });
    expect(rhs('~a')).toMatchObject({ k: 'unary', op: '~' });
    expect(first('m |= x\n')).toMatchObject({ k: 'augassign', op: '|' });
  });
  it('... and numpy-style indexing', () => {
    expect(rhs('a[..., None]')).toMatchObject({ k: 'index', idx: { k: 'tuple', items: [{ k: 'ellipsis' }, { k: 'const', v: null }] } });
    expect(first('def f():\n    ...\n')).toMatchObject({ k: 'def', body: [{ k: 'expr', e: { k: 'ellipsis' } }] });
  });
  it('sets, set and dictionary comprehensions', () => {
    expect(rhs('{1, 2}')).toMatchObject({ k: 'set', items: [{ k: 'num' }, { k: 'num' }] });
    expect(rhs('{x for x in y}')).toMatchObject({ k: 'set', items: [{ k: 'star', e: { k: 'comp' } }] });
    expect(rhs('{k: v for k, v in y}')).toMatchObject({ k: 'dictcomp', key: { k: 'name', id: 'k' }, gens: [{ target: { k: 'tuple' } }] });
  });
  it('a lambda with default values', () => {
    expect(rhs('lambda x, s=2: x * s')).toMatchObject({ k: 'lambda', params: ['x', 's'], defaults: [undefined, { k: 'num', v: 2 }] });
  });
  it('imports say which module each name is', () => {
    expect(first('import numpy as np, random\n')).toMatchObject({ k: 'import', names: ['np', 'random'], mods: [{ name: 'np', mod: 'numpy' }, { name: 'random', mod: 'random' }] });
    expect(first('from math import sin as s, pi\n')).toMatchObject({ mods: [{ name: 's', mod: 'math', attr: 'sin' }, { name: 'pi', mod: 'math', attr: 'pi' }] });
  });

  it('layout and syntax mistakes carry the line and no stack text', () => {
    const a = err('def f():\nx = 1\n');
    expect(a.line).toBe(2);
    expect(a.message).toMatch(/indented/);
    const b = err('if a:\n        x = 1\n    y = 2\n');
    expect(b.line).toBe(3);
    expect(b.message).toMatch(/indentation/);
    expect(err('x = (1,\n').message).toMatch(/bracket/);
    expect(err('x = "open\n').message).toMatch(/string/);
    expect(err('x = 1 +\n').line).toBe(1);
    for (const m of [a, b, err('x = (1,\n'), err('x = $\n')]) expect(m.message).not.toMatch(/\bat\s+\S+:\d+|Error:|\.ts\b/);
  });
});

describe('looksLikePyCad', () => {
  it('true for a top-level sand3d import', () => {
    expect(looksLikePyCad('import sand3d as s3d\nx = 1\n')).toBe(true);
    expect(looksLikePyCad('# a part\nimport sand3d\n')).toBe(true);
    expect(looksLikePyCad('import math\nfrom sand3d import box\n')).toBe(true);
    expect(looksLikePyCad('import math, sand3d as s3d\n')).toBe(true);
  });

  it('false for other Python files and for mentions that are not imports', () => {
    expect(looksLikePyCad('import math\nprint(math.pi)\n')).toBe(false);
    expect(looksLikePyCad('# uses sand3d later\nx = 1\n')).toBe(false);
    expect(looksLikePyCad('x = "import sand3d"\n')).toBe(false);
    expect(looksLikePyCad('def f():\n    import sand3d\n')).toBe(false);
    expect(looksLikePyCad('import sand3dx\n')).toBe(false);
    expect(looksLikePyCad('')).toBe(false);
  });

  it('never throws on odd input', () => {
    expect(looksLikePyCad('\u0000\u0001 binary \ufffd')).toBe(false);
    expect(looksLikePyCad('x'.repeat(100000))).toBe(false);
  });
});
