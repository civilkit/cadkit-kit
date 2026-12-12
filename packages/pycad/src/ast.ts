// The syntax tree of the Python subset that Python CAD programs use. The parser (parser.ts) builds it; the program is never run as Python:
// interpret.ts walks this tree and builds a part. Every node carries the 1-based source line for the report.
export interface Pos { line: number }

export type Expr = Pos & (
  | { k: 'num'; v: number; raw: string }
  | { k: 'const'; v: boolean | null }                                                    // True, False, None
  | { k: 'ellipsis' }                                                                      // ... (numpy indexing, a placeholder body)
  | { k: 'str'; v: string }
  | { k: 'fstr'; parts: Array<string | Expr> }
  | { k: 'name'; id: string }
  | { k: 'list'; items: Expr[] }
  | { k: 'tuple'; items: Expr[] }
  | { k: 'dict'; entries: Array<[Expr, Expr]> }
  | { k: 'set'; items: Expr[] }
  | { k: 'dictcomp'; key: Expr; value: Expr; gens: Array<{ target: Expr; iter: Expr; ifs: Expr[] }> }
  | { k: 'unary'; op: '-' | '+' | 'not' | '~'; e: Expr }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '//' | '%' | '**' | '|' | '&' | '^' | '<<' | '>>' | '@'; l: Expr; r: Expr }
  | { k: 'cmp'; ops: Array<'<' | '>' | '<=' | '>=' | '==' | '!=' | 'in' | 'not in' | 'is' | 'is not'>; items: Expr[] }
  | { k: 'bool'; op: 'and' | 'or'; items: Expr[] }
  | { k: 'ifexp'; test: Expr; body: Expr; orelse: Expr }
  | { k: 'call'; fn: Expr; args: Expr[]; kwargs: Array<{ name: string; value: Expr }> }   // a `*x` argument is an Expr of kind 'star'; a `**d` one a kwarg named '**'
  | { k: 'star'; e: Expr }
  | { k: 'attr'; e: Expr; name: string }
  | { k: 'index'; e: Expr; idx: Expr }                                                   // idx may be a 'slice'
  | { k: 'slice'; lo?: Expr; hi?: Expr; step?: Expr }
  | { k: 'lambda'; params: string[]; defaults?: Array<Expr | undefined>; body: Expr }
  | { k: 'comp'; elt: Expr; gens: Array<{ target: Expr; iter: Expr; ifs: Expr[] }> }     // [elt for target in iter if ...] (a list comprehension)
);

export type Stmt = Pos & (
  // import a, b.c as d / from m import x, y: the names bound; `mods`: per name, the module (dotted) and for a from-import the name taken from it
  | { k: 'import'; names: string[]; mods?: Array<{ name: string; mod: string; attr?: string }> }
  | { k: 'assign'; targets: Expr[]; value: Expr }                                        // a = b = v; a target may be a tuple/list of names or an attribute/index
  | { k: 'augassign'; target: Expr; op: '+' | '-' | '*' | '/' | '//' | '%' | '**' | '|' | '&' | '^' | '<<' | '>>' | '@'; value: Expr }
  | { k: 'expr'; e: Expr }
  | { k: 'for'; target: Expr; iter: Expr; body: Stmt[]; orelse: Stmt[] }
  | { k: 'if'; test: Expr; body: Stmt[]; orelse: Stmt[] }                                // elif is an 'if' inside orelse
  | { k: 'while'; test: Expr; body: Stmt[] }
  | { k: 'with'; items: Array<{ e: Expr; as?: Expr }>; body: Stmt[] }                     // with a as b, c: the body runs once (a context manager is not entered)
  | { k: 'raise'; e?: Expr }
  | { k: 'def'; name: string; params: Array<{ name: string; default?: Expr; star?: boolean }>; body: Stmt[] }
  | { k: 'return'; e?: Expr }
  | { k: 'pass' }
  | { k: 'break' }
  | { k: 'continue' }
);

export interface Program { body: Stmt[] }

/** Thrown by the parser for text outside the subset (or a syntax error); `line` is 1-based. The message is plain words, no stack text. */
export class PyError extends Error {
  constructor(message: string, public line: number) { super(message); this.name = 'PyError'; }
}
