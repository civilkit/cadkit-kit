// A parser for the Python subset that Python CAD programs use (see ast.ts). Pure text in, syntax tree out: nothing is ever run.
// Anything outside the subset throws a PyError in plain words with the line number.
import { PyError, type Expr, type Program, type Stmt } from './ast';

// ---- tokens ------------------------------------------------------------------------------------------------------------------------------------------------

interface FPart { src: string; line: number }
interface Tok {
  t: 'name' | 'num' | 'str' | 'op' | 'nl' | 'indent' | 'dedent' | 'eof';
  v: string;
  line: number;
  num?: number;
  /** An f-string: literal text and the source of each `{...}` field (the format spec is dropped). */
  fparts?: Array<string | FPart>;
}

const KEYWORDS = new Set(['and', 'or', 'not', 'in', 'is', 'if', 'else', 'elif', 'for', 'while', 'def', 'return', 'pass', 'break', 'continue', 'import', 'from', 'as', 'lambda',
  'class', 'try', 'except', 'finally', 'with', 'yield', 'raise', 'global', 'nonlocal', 'del', 'assert', 'async', 'await', 'None', 'True', 'False']);
const STR_PREFIXES = new Set(['r', 'b', 'f', 'u', 'rb', 'br', 'fr', 'rf']);
const OPS3 = ['**=', '//=', '>>=', '<<=', '...'];
const OPS2 = ['**', '//', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '->', ':=', '<<', '>>', '@='];
const OPS1 = '+-*/%&|^~<>=()[]{},:.;@!';

const isIdStart = (c: string): boolean => /[A-Za-z_]/.test(c) || c.charCodeAt(0) > 127;
const isIdChar = (c: string): boolean => /[A-Za-z0-9_]/.test(c) || c.charCodeAt(0) > 127;
const isDigit = (c: string): boolean => c >= '0' && c <= '9';

function unescape(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '\\' || i + 1 >= s.length) { out += c; continue; }
    const d = s[++i];
    switch (d) {
      case 'n': out += '\n'; break;
      case 't': out += '\t'; break;
      case 'r': out += '\r'; break;
      case '0': out += '\0'; break;
      case 'a': out += '\x07'; break;
      case 'b': out += '\b'; break;
      case 'f': out += '\f'; break;
      case 'v': out += '\v'; break;
      case '\\': out += '\\'; break;
      case '\'': out += '\''; break;
      case '"': out += '"'; break;
      case '\n': break;
      case 'x': { const h = s.slice(i + 1, i + 3); if (/^[0-9a-fA-F]{2}$/.test(h)) { out += String.fromCharCode(parseInt(h, 16)); i += 2; } else out += '\\x'; break; }
      case 'u': { const h = s.slice(i + 1, i + 5); if (/^[0-9a-fA-F]{4}$/.test(h)) { out += String.fromCharCode(parseInt(h, 16)); i += 4; } else out += '\\u'; break; }
      default: out += '\\' + d;
    }
  }
  return out;
}

/** The body of an f-string split into literal text and field sources. `line` is the line the string starts on. */
function splitFString(body: string, line: number, raw: boolean): Array<string | FPart> {
  const parts: Array<string | FPart> = [];
  let lit = '';
  let ln = line;
  const flush = () => { if (lit) { parts.push(raw ? lit : unescape(lit)); lit = ''; } };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\n') ln++;
    if (c === '{' && body[i + 1] === '{') { lit += '{'; i++; continue; }
    if (c === '}' && body[i + 1] === '}') { lit += '}'; i++; continue; }
    if (c === '}') throw new PyError("a single '}' in a formatted string is not valid", ln);
    if (c !== '{') { lit += c; continue; }
    // a field: find its end at bracket depth 0, skipping quoted text
    flush();
    let depth = 0;
    let j = i + 1;
    let exprEnd = -1;
    let q = '';
    for (; j < body.length; j++) {
      const d = body[j];
      if (q) { if (d === '\\') j++; else if (d === q) q = ''; continue; }
      if (d === '\'' || d === '"') { q = d; continue; }
      if (d === '(' || d === '[' || d === '{') { depth++; continue; }
      if (d === ')' || d === ']') { depth--; continue; }
      if (d === '}') { if (depth === 0) { exprEnd = j; break; } depth--; continue; }
      if (depth === 0 && d === '!' && body[j + 1] !== '=') { exprEnd = j; break; }
      if (depth === 0 && d === ':') { exprEnd = j; break; }
    }
    if (exprEnd < 0) throw new PyError("a '{' in a formatted string is not closed", ln);
    let src = body.slice(i + 1, exprEnd).trim();
    if (!src) throw new PyError('a formatted string has an empty { } field', ln);
    if (/[^=!<>]=$/.test(src)) src = src.slice(0, -1).trim();   // the {x=} form: the text is dropped, the value kept
    parts.push({ src, line: ln });
    // skip the conversion and format spec up to the closing brace (a spec may hold nested { })
    let k = exprEnd;
    let nest = 0;
    for (; k < body.length; k++) {
      if (body[k] === '{') nest++;
      else if (body[k] === '}') { if (nest === 0) break; nest--; }
    }
    if (k >= body.length) throw new PyError("a '{' in a formatted string is not closed", ln);
    for (let m = i; m < k; m++) if (body[m] === '\n') ln++;
    i = k;
  }
  flush();
  return parts;
}

function tokenize(src: string, startLine = 1): Tok[] {
  const toks: Tok[] = [];
  const n = src.length;
  let i = 0;
  let line = startLine;
  let depth = 0;
  let atStart = true;
  const indents = [0];
  const fail = (m: string, l = line): never => { throw new PyError(m, l); };
  const lastIsNl = (): boolean => toks.length === 0 || toks[toks.length - 1].t === 'nl';

  while (i < n) {
    if (atStart && depth === 0) {
      let col = 0;
      let j = i;
      while (j < n) {
        const c = src[j];
        if (c === ' ') col++;
        else if (c === '\t') col = (Math.floor(col / 8) + 1) * 8;
        else if (c === '\f') col = 0;
        else if (c === '\r') { /* ignored */ } else break;
        j++;
      }
      if (j >= n) { i = j; break; }
      const c0 = src[j];
      if (c0 === '\n' || c0 === '#') {
        while (j < n && src[j] !== '\n') j++;
        if (j < n) { j++; line++; }
        i = j;
        continue;
      }
      i = j;
      const top = indents[indents.length - 1];
      if (col > top) { indents.push(col); toks.push({ t: 'indent', v: '', line }); }
      else if (col < top) {
        while (indents[indents.length - 1] > col) { indents.pop(); toks.push({ t: 'dedent', v: '', line }); }
        if (indents[indents.length - 1] !== col) fail('the indentation of this line does not match any line before it');
      }
      atStart = false;
    }
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\f' || c === '\r') { i++; continue; }
    if (c === '\n') {
      i++;
      if (depth === 0) { if (!lastIsNl()) toks.push({ t: 'nl', v: '', line }); atStart = true; }
      line++;
      continue;
    }
    if (c === '#') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '\\') {
      if (src[i + 1] === '\n') { i += 2; line++; continue; }
      if (src[i + 1] === '\r' && src[i + 2] === '\n') { i += 3; line++; continue; }
      fail('a backslash must be the last character of its line');
    }
    // numbers
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] ?? ''))) {
      const rest = src.slice(i);
      let m = /^0[xX][0-9a-fA-F_]+/.exec(rest);
      let v: number;
      if (m) v = parseInt(m[0].slice(2).replace(/_/g, ''), 16);
      else if ((m = /^0[oO][0-7_]+/.exec(rest))) v = parseInt(m[0].slice(2).replace(/_/g, ''), 8);
      else if ((m = /^0[bB][01_]+/.exec(rest))) v = parseInt(m[0].slice(2).replace(/_/g, ''), 2);
      else {
        m = /^(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?/.exec(rest);
        if (!m) return fail('this number is not valid');
        v = Number(m[0].replace(/_/g, ''));
      }
      if (isIdStart(src[i + m[0].length] ?? ' ')) {
        if (/^[jJ]/.test(src[i + m[0].length])) fail('complex numbers are not read by the Sand3D import');
        fail('this number is followed by letters');
      }
      toks.push({ t: 'num', v: m[0], num: v, line });
      i += m[0].length;
      continue;
    }
    // names and string prefixes
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < n && isIdChar(src[j])) j++;
      const word = src.slice(i, j);
      if ((src[j] === '"' || src[j] === '\'') && STR_PREFIXES.has(word.toLowerCase())) {
        i = readString(j, word.toLowerCase());
        continue;
      }
      toks.push({ t: 'name', v: word, line });
      i = j;
      continue;
    }
    if (c === '"' || c === '\'') { i = readString(i, ''); continue; }
    // operators
    const o3 = src.slice(i, i + 3);
    const o2 = src.slice(i, i + 2);
    let op = '';
    if (OPS3.includes(o3)) op = o3;
    else if (OPS2.includes(o2)) op = o2;
    else if (OPS1.includes(c)) op = c;
    else fail(`the character '${c}' is not valid here`);
    if (op === '(' || op === '[' || op === '{') depth++;
    else if (op === ')' || op === ']' || op === '}') { depth--; if (depth < 0) fail(`this '${op}' has no matching opening bracket`); }
    toks.push({ t: 'op', v: op, line });
    i += op.length;
  }
  if (depth > 0) fail('a bracket is not closed before the end of the program');
  if (!lastIsNl()) toks.push({ t: 'nl', v: '', line });
  while (indents.length > 1) { indents.pop(); toks.push({ t: 'dedent', v: '', line }); }
  toks.push({ t: 'eof', v: '', line });
  return toks;

  /** Reads a string whose opening quote is at `at`; returns the index after it and pushes the token. */
  function readString(at: number, prefix: string): number {
    const q = src[at];
    const triple = src.startsWith(q.repeat(3), at);
    const startLine = line;
    let j = at + (triple ? 3 : 1);
    let body = '';
    for (;;) {
      if (j >= n) fail(triple ? 'a triple-quoted string is not closed' : 'a string is not closed', startLine);
      const d = src[j];
      if (d === '\\') {
        body += d + (src[j + 1] ?? '');
        if (src[j + 1] === '\n') line++;
        j += 2;
        continue;
      }
      if (triple ? src.startsWith(q.repeat(3), j) : d === q) { j += triple ? 3 : 1; break; }
      if (d === '\n') {
        if (!triple) fail('a string is not closed on its line', startLine);
        line++;
      }
      body += d;
      j++;
    }
    const raw = prefix.includes('r');
    if (prefix.includes('f')) toks.push({ t: 'str', v: '', fparts: splitFString(body, startLine, raw), line: startLine });
    else toks.push({ t: 'str', v: raw ? body : unescape(body), line: startLine });
    return j;
  }
}

// ---- parser ------------------------------------------------------------------------------------------------------------------------------------------------

const AUG: Record<string, '+' | '-' | '*' | '/' | '//' | '%' | '**'> = { '+=': '+', '-=': '-', '*=': '*', '/=': '/', '//=': '//', '%=': '%', '**=': '**' };
const UNSUPPORTED_STMT: Record<string, string> = {
  class: "'class'", try: "'try'", yield: "'yield'", async: "'async'", await: "'await'", except: "'except'", finally: "'finally'",
};

const describe = (t: Tok): string => (t.t === 'nl' ? 'the end of the line' : t.t === 'eof' ? 'the end of the program' : t.t === 'indent' ? 'an indented line' : t.t === 'dedent' ? 'the end of a block'
  : t.t === 'str' ? 'a string' : t.t === 'num' ? `the number ${t.v}` : `'${t.v}'`);

type CmpOp = '<' | '>' | '<=' | '>=' | '==' | '!=' | 'in' | 'not in' | 'is' | 'is not';

class Parser {
  private i = 0;
  private noIn = 0;
  constructor(private toks: Tok[]) {}

  private get tok(): Tok { return this.toks[this.i]; }
  private peek(k = 1): Tok { return this.toks[Math.min(this.i + k, this.toks.length - 1)]; }
  private isOp(v: string): boolean { const t = this.tok; return t.t === 'op' && t.v === v; }
  private isKw(v: string): boolean { const t = this.tok; return t.t === 'name' && t.v === v; }
  private fail(message: string, line = this.tok.line): never { throw new PyError(message, line); }
  private unexpected(): never { return this.fail(`this program has ${describe(this.tok)} where the Sand3D import does not expect it`); }
  private expectOp(v: string): void { if (!this.isOp(v)) this.fail(`expected '${v}' but found ${describe(this.tok)}`); this.i++; }
  private expectKw(v: string): void { if (!this.isKw(v)) this.fail(`expected '${v}' but found ${describe(this.tok)}`); this.i++; }
  private expectName(): string {
    const t = this.tok;
    if (t.t !== 'name' || KEYWORDS.has(t.v)) this.fail(`expected a name but found ${describe(t)}`);
    this.i++;
    return t.v;
  }

  // statements
  parseFile(): Program {
    const body: Stmt[] = [];
    while (this.tok.t !== 'eof') {
      if (this.tok.t === 'nl') { this.i++; continue; }
      body.push(...this.parseStatement());
    }
    return { body };
  }

  private parseStatement(): Stmt[] {
    const t = this.tok;
    if (t.t === 'indent') return this.fail('this line is indented more than the lines before it');
    if (t.t === 'dedent') return this.fail('this line is indented less than the lines before it');
    if (t.t === 'op' && t.v === '@') return this.fail("this program uses a decorator ('@'), which the Sand3D import does not read");
    if (t.t === 'name') {
      switch (t.v) {
        case 'if': return [this.parseIf()];
        case 'for': return [this.parseFor()];
        case 'while': return [this.parseWhile()];
        case 'def': return [this.parseDef()];
        case 'with': return [this.parseWith()];
        default:
          if (UNSUPPORTED_STMT[t.v]) this.fail(`this program uses ${UNSUPPORTED_STMT[t.v]}, which the Sand3D import does not read`);
      }
    }
    return this.parseSimpleLine();
  }

  private parseSimpleLine(): Stmt[] {
    const out: Stmt[] = [];
    for (;;) {
      out.push(this.parseSimple());
      if (this.isOp(';')) { this.i++; if (this.tok.t === 'nl' || this.tok.t === 'eof') break; continue; }
      break;
    }
    if (this.tok.t === 'nl') this.i++;
    else if (this.tok.t !== 'eof') this.unexpected();
    return out;
  }

  private parseBlock(): Stmt[] {
    this.expectOp(':');
    if (this.tok.t !== 'nl') return this.parseSimpleLine();
    this.i++;
    while (this.tok.t === 'nl') this.i++;
    if (this.tok.t !== 'indent') this.fail('a block is expected here: the next line must be indented');
    this.i++;
    const body: Stmt[] = [];
    while (this.tok.t !== 'dedent' && this.tok.t !== 'eof') {
      if (this.tok.t === 'nl') { this.i++; continue; }
      body.push(...this.parseStatement());
    }
    if (this.tok.t === 'dedent') this.i++;
    return body;
  }

  private parseIf(): Stmt {
    const line = this.tok.line;
    this.i++;                                   // 'if' or 'elif'
    const test = this.parseTest();
    const body = this.parseBlock();
    let orelse: Stmt[] = [];
    if (this.isKw('elif')) orelse = [this.parseIf()];
    else if (this.isKw('else')) { this.i++; orelse = this.parseBlock(); }
    return { k: 'if', test, body, orelse, line };
  }

  private parseFor(): Stmt {
    const line = this.tok.line;
    this.i++;
    this.noIn++;
    const target = this.parseTestListStar();
    this.noIn--;
    this.expectKw('in');
    const iter = this.parseTestListStar();
    const body = this.parseBlock();
    let orelse: Stmt[] = [];
    if (this.isKw('else')) { this.i++; orelse = this.parseBlock(); }
    return { k: 'for', target, iter, body, orelse, line };
  }

  private parseWhile(): Stmt {
    const line = this.tok.line;
    this.i++;
    const test = this.parseTest();
    const body = this.parseBlock();
    if (this.isKw('else')) this.fail("this program uses 'else' after a 'while' loop, which the Sand3D import does not read");
    return { k: 'while', test, body, line };
  }

  /** with a [as b], c [as d]: block (also the parenthesised form) */
  private parseWith(): Stmt {
    const line = this.tok.line;
    this.i++;
    const items: Array<{ e: Expr; as?: Expr }> = [];
    this.sawAs = false;
    const paren = this.isOp('(') && this.parenWithItems();
    if (paren) this.i++;
    for (;;) {
      const e = this.parseTest();
      if (this.isKw('as')) { this.i++; items.push({ e, as: this.target(this.parsePostfix()) }); } else items.push({ e });
      if (this.isOp(',')) { this.i++; if (paren && this.isOp(')')) break; continue; }
      break;
    }
    if (paren) this.expectOp(')');
    return { k: 'with', items, body: this.parseBlock(), line };
  }
  /** `with (a as b, c):`: a bracket that holds 'as' at its own depth before the ':' */
  private parenWithItems(): boolean {
    let d = 0;
    for (let j = this.i; j < this.toks.length; j++) {
      const t = this.toks[j];
      if (t.t === 'op' && (t.v === '(' || t.v === '[' || t.v === '{')) d++;
      else if (t.t === 'op' && (t.v === ')' || t.v === ']' || t.v === '}')) { d--; if (d === 0) return this.toks[j + 1]?.t === 'op' && this.toks[j + 1].v === ':' && this.sawAs; }
      else if (t.t === 'name' && t.v === 'as' && d === 1) this.sawAs = true;
      if (t.t === 'nl' || t.t === 'eof') break;
    }
    return false;
  }
  private sawAs = false;

  private parseDef(): Stmt {
    const line = this.tok.line;
    this.i++;
    const name = this.expectName();
    this.expectOp('(');
    const params: Array<{ name: string; default?: Expr; star?: boolean }> = [];
    while (!this.isOp(')')) {
      if (this.isOp('**')) this.fail("this program uses '**' keyword arguments, which the Sand3D import does not read");
      if (this.isOp('/')) this.fail("this program uses '/' in a parameter list, which the Sand3D import does not read");
      if (this.isOp('*')) {
        this.i++;
        if (this.tok.t === 'name') {
          const pn = this.expectName();
          if (this.isOp(':')) { this.i++; this.parseTest(); }
          params.push({ name: pn, star: true });
        }
        // bare '*' (Python keyword-only parameter separator): skip and continue parsing named parameters
      } else {
        const pn = this.expectName();
        if (this.isOp(':')) { this.i++; this.parseTest(); }          // an annotation is dropped
        let def: Expr | undefined;
        if (this.isOp('=')) { this.i++; def = this.parseTest(); }
        params.push(def ? { name: pn, default: def } : { name: pn });
      }
      if (this.isOp(',')) this.i++; else break;
    }
    this.expectOp(')');
    if (this.isOp('->')) { this.i++; this.parseTest(); }
    const body = this.parseBlock();
    return { k: 'def', name, params, body, line };
  }

  private parseSimple(): Stmt {
    const t = this.tok;
    const line = t.line;
    if (t.t === 'name') {
      switch (t.v) {
        case 'pass': this.i++; return { k: 'pass', line };
        case 'break': this.i++; return { k: 'break', line };
        case 'continue': this.i++; return { k: 'continue', line };
        case 'return': {
          this.i++;
          if (this.tok.t === 'nl' || this.tok.t === 'eof' || this.isOp(';')) return { k: 'return', line };
          return { k: 'return', e: this.parseTestListStar(), line };
        }
        case 'import': return this.parseImport();
        case 'from': return this.parseFrom();
        case 'global': case 'nonlocal': {
          this.i++;
          this.expectName();
          while (this.isOp(',')) { this.i++; this.expectName(); }
          return { k: 'pass', line };
        }
        case 'del': { this.i++; this.parseTestListStar(); return { k: 'pass', line }; }
        case 'raise': {
          this.i++;
          if (this.tok.t === 'nl' || this.tok.t === 'eof' || this.isOp(';')) return { k: 'raise', line };
          const e = this.parseTest();
          if (this.isKw('from')) { this.i++; this.parseTest(); }
          return { k: 'raise', e, line };
        }
        case 'assert': {
          this.i++;
          this.parseTest();
          if (this.isOp(',')) { this.i++; this.parseTest(); }
          return { k: 'pass', line };
        }
        default:
          if (UNSUPPORTED_STMT[t.v]) this.fail(`this program uses ${UNSUPPORTED_STMT[t.v]}, which the Sand3D import does not read`);
      }
    }
    const first = this.parseTestListStar();
    // annotated assignment: the annotation is dropped
    if (this.isOp(':') && (first.k === 'name' || first.k === 'attr' || first.k === 'index')) {
      this.i++;
      this.parseTest();
      if (this.isOp('=')) { this.i++; return { k: 'assign', targets: [this.target(first)], value: this.parseTestListStar(), line }; }
      return { k: 'pass', line };
    }
    if (this.isOp('=')) {
      const targets: Expr[] = [this.target(first)];
      let value: Expr;
      for (;;) {
        this.i++;
        const rhs = this.parseTestListStar();
        if (this.isOp('=')) { targets.push(this.target(rhs)); continue; }
        value = rhs;
        break;
      }
      return { k: 'assign', targets, value, line };
    }
    if (this.tok.t === 'op' && this.tok.v in AUG) {
      const op = AUG[this.tok.v];
      this.i++;
      return { k: 'augassign', target: this.target(first), op, value: this.parseTestListStar(), line };
    }
    if (this.tok.t === 'op' && /^(&|\||\^|<<|>>|@)=$/.test(this.tok.v)) {
      const op = this.tok.v.slice(0, -1) as '|' | '&' | '^' | '<<' | '>>' | '@';
      this.i++;
      return { k: 'augassign', target: this.target(first), op, value: this.parseTestListStar(), line };
    }
    return { k: 'expr', e: first, line };
  }

  private target(e: Expr): Expr {
    const ok = (x: Expr): boolean => x.k === 'name' || x.k === 'attr' || x.k === 'index' || ((x.k === 'tuple' || x.k === 'list') && x.items.every(ok)) || (x.k === 'star' && ok(x.e));
    if (!ok(e)) this.fail('this program assigns to something that is not a name', e.line);
    return e;
  }

  private parseImport(): Stmt {
    const line = this.tok.line;
    this.i++;
    const names: string[] = [];
    const mods: Array<{ name: string; mod: string }> = [];
    for (;;) {
      const first = this.expectName();
      let mod = first;
      while (this.isOp('.')) { this.i++; mod += '.' + this.expectName(); }
      // `import a.b` binds `a` (the package); `import a.b as c` binds the module a.b
      if (this.isKw('as')) { this.i++; const n = this.expectName(); names.push(n); mods.push({ name: n, mod }); } else { names.push(first); mods.push({ name: first, mod: first }); }
      if (this.isOp(',')) { this.i++; continue; }
      break;
    }
    return { k: 'import', names, mods, line };
  }

  private parseFrom(): Stmt {
    const line = this.tok.line;
    this.i++;
    if (this.isOp('.')) this.fail('this program uses a relative import, which the Sand3D import does not read');
    let mod = this.expectName();
    while (this.isOp('.')) { this.i++; mod += '.' + this.expectName(); }
    this.expectKw('import');
    if (this.isOp('*')) this.fail("this program uses 'import *', which the Sand3D import does not read");
    const paren = this.isOp('(');
    if (paren) this.i++;
    const names: string[] = [];
    const mods: Array<{ name: string; mod: string; attr: string }> = [];
    for (;;) {
      const n = this.expectName();
      const bound = this.isKw('as') ? (this.i++, this.expectName()) : n;
      names.push(bound);
      mods.push({ name: bound, mod, attr: n });
      if (this.isOp(',')) { this.i++; if (paren && this.isOp(')')) break; continue; }
      break;
    }
    if (paren) this.expectOp(')');
    return { k: 'import', names, mods, line };
  }

  // expressions
  /** a, b, *c (a tuple when there is a comma) */
  private parseTestListStar(): Expr {
    const line = this.tok.line;
    const items: Expr[] = [];
    let comma = false;
    for (;;) {
      items.push(this.parseItem());
      if (this.isOp(',')) {
        comma = true;
        this.i++;
        if (this.tokEndsList()) break;
        continue;
      }
      break;
    }
    return comma ? { k: 'tuple', items, line } : items[0];
  }

  private tokEndsList(): boolean {
    const t = this.tok;
    if (t.t === 'nl' || t.t === 'eof') return true;
    if (t.t === 'op') return t.v === '=' || t.v === ')' || t.v === ']' || t.v === '}' || t.v === ':' || t.v === ';' || t.v in AUG;
    return t.t === 'name' && t.v === 'in';
  }

  private parseItem(): Expr {
    if (this.isOp('*')) { const line = this.tok.line; this.i++; return { k: 'star', e: this.parseOr(), line }; }
    return this.parseTest();
  }

  private parseTest(): Expr {
    if (this.isKw('lambda')) return this.parseLambda();
    const e = this.parseOr();
    if (this.isKw('if')) {
      this.i++;
      const test = this.parseOr();
      this.expectKw('else');
      const orelse = this.parseTest();
      return { k: 'ifexp', test, body: e, orelse, line: e.line };
    }
    return e;
  }

  private parseLambda(): Expr {
    const line = this.tok.line;
    this.i++;
    const params: string[] = [];
    const defaults: Array<Expr | undefined> = [];
    while (!this.isOp(':')) {
      if (this.isOp('*') || this.isOp('**')) this.fail("this program uses '*' in a lambda, which the Sand3D import does not read");
      params.push(this.expectName());
      if (this.isOp('=')) { this.i++; defaults.push(this.parseTest()); } else defaults.push(undefined);
      if (this.isOp(',')) this.i++; else break;
    }
    this.expectOp(':');
    const out: Expr = { k: 'lambda', params, body: this.parseTest(), line };
    if (defaults.some((d) => d)) (out as { defaults?: Array<Expr | undefined> }).defaults = defaults;
    return out;
  }

  private parseOr(): Expr {
    const first = this.parseAnd();
    if (!this.isKw('or')) return first;
    const items = [first];
    while (this.isKw('or')) { this.i++; items.push(this.parseAnd()); }
    return { k: 'bool', op: 'or', items, line: first.line };
  }

  private parseAnd(): Expr {
    const first = this.parseNot();
    if (!this.isKw('and')) return first;
    const items = [first];
    while (this.isKw('and')) { this.i++; items.push(this.parseNot()); }
    return { k: 'bool', op: 'and', items, line: first.line };
  }

  private parseNot(): Expr {
    if (this.isKw('not')) { const line = this.tok.line; this.i++; return { k: 'unary', op: 'not', e: this.parseNot(), line }; }
    return this.parseComparison();
  }

  private cmpOp(): CmpOp | null {
    const t = this.tok;
    if (t.t === 'op' && (t.v === '<' || t.v === '>' || t.v === '<=' || t.v === '>=' || t.v === '==' || t.v === '!=')) return t.v;
    if (t.t !== 'name') return null;
    if (t.v === 'in' && this.noIn === 0) return 'in';
    if (t.v === 'not' && this.peek().t === 'name' && this.peek().v === 'in' && this.noIn === 0) return 'not in';
    if (t.v === 'is') return this.peek().t === 'name' && this.peek().v === 'not' ? 'is not' : 'is';
    return null;
  }

  private parseComparison(): Expr {
    const first = this.parseBitwise();
    const ops: CmpOp[] = [];
    const items: Expr[] = [first];
    for (;;) {
      const op = this.cmpOp();
      if (!op) break;
      this.i += op === 'not in' || op === 'is not' ? 2 : 1;
      ops.push(op);
      items.push(this.parseBitwise());
    }
    return ops.length ? { k: 'cmp', ops, items, line: first.line } : first;
  }

  /** | then ^ then & then << >> (Python's precedence, all below + and -) */
  private parseBitwise(): Expr { return this.binLevel(0); }
  private binLevel(k: number): Expr {
    const LV: string[][] = [['|'], ['^'], ['&'], ['<<', '>>']];
    if (k >= LV.length) return this.parseArith();
    let l = this.binLevel(k + 1);
    while (this.tok.t === 'op' && LV[k].includes(this.tok.v)) {
      const op = this.tok.v as '|' | '^' | '&' | '<<' | '>>';
      this.i++;
      l = { k: 'bin', op, l, r: this.binLevel(k + 1), line: l.line };
    }
    return l;
  }

  private parseArith(): Expr {
    let l = this.parseTerm();
    while (this.tok.t === 'op' && (this.tok.v === '+' || this.tok.v === '-')) {
      const op = this.tok.v as '+' | '-';
      this.i++;
      l = { k: 'bin', op, l, r: this.parseTerm(), line: l.line };
    }
    return l;
  }

  private parseTerm(): Expr {
    let l = this.parseFactor();
    while (this.tok.t === 'op' && (this.tok.v === '*' || this.tok.v === '/' || this.tok.v === '//' || this.tok.v === '%' || this.tok.v === '@')) {
      const op = this.tok.v;
      this.i++;
      l = { k: 'bin', op: op as '*' | '/' | '//' | '%' | '@', l, r: this.parseFactor(), line: l.line };
    }
    return l;
  }

  private parseFactor(): Expr {
    const t = this.tok;
    if (t.t === 'op' && (t.v === '-' || t.v === '+')) { this.i++; return { k: 'unary', op: t.v as '-' | '+', e: this.parseFactor(), line: t.line }; }
    if (t.t === 'op' && t.v === '~') { this.i++; return { k: 'unary', op: '~', e: this.parseFactor(), line: t.line }; }
    return this.parsePower();
  }

  private parsePower(): Expr {
    const base = this.parsePostfix();
    if (this.isOp('**')) { this.i++; return { k: 'bin', op: '**', l: base, r: this.parseFactor(), line: base.line }; }
    return base;
  }

  private parsePostfix(): Expr {
    let e = this.parseAtom();
    for (;;) {
      if (this.isOp('(')) e = this.parseCall(e);
      else if (this.isOp('[')) e = this.parseSubscript(e);
      else if (this.isOp('.')) { this.i++; const name = this.expectName(); e = { k: 'attr', e, name, line: e.line }; }
      else return e;
    }
  }

  private nested<T>(f: () => T): T {
    const saved = this.noIn;
    this.noIn = 0;
    try { return f(); } finally { this.noIn = saved; }
  }

  private parseCall(fn: Expr): Expr {
    return this.nested(() => {
      this.i++;                                   // '('
      const args: Expr[] = [];
      const kwargs: Array<{ name: string; value: Expr }> = [];
      while (!this.isOp(')')) {
        // `**d`: the keyword arguments of a dictionary, kept under the name '**' (the interpreter reads a dictionary it can work out, or skips the call)
        if (this.isOp('**')) { this.i++; kwargs.push({ name: '**', value: this.parseTest() }); }
        else if (this.isOp('*')) { const line = this.tok.line; this.i++; args.push({ k: 'star', e: this.parseTest(), line }); }
        else if (this.tok.t === 'name' && !KEYWORDS.has(this.tok.v) && this.peek().t === 'op' && this.peek().v === '=') {
          const name = this.tok.v;
          this.i += 2;
          kwargs.push({ name, value: this.parseTest() });
        } else {
          const e = this.parseTest();
          args.push(this.isKw('for') ? this.parseComp(e) : e);
        }
        if (this.isOp(',')) this.i++; else break;
      }
      this.expectOp(')');
      return { k: 'call', fn, args, kwargs, line: fn.line };
    });
  }

  private parseSubscript(base: Expr): Expr {
    return this.nested(() => {
      this.i++;                                   // '['
      const items: Expr[] = [];
      let comma = false;
      for (;;) {
        items.push(this.parseSliceOrExpr());
        if (this.isOp(',')) { comma = true; this.i++; if (this.isOp(']')) break; continue; }
        break;
      }
      this.expectOp(']');
      const idx: Expr = comma ? { k: 'tuple', items, line: items[0].line } : items[0];
      return { k: 'index', e: base, idx, line: base.line };
    });
  }

  private parseSliceOrExpr(): Expr {
    const line = this.tok.line;
    let lo: Expr | undefined;
    if (!this.isOp(':')) lo = this.parseTest();
    if (!this.isOp(':')) return lo as Expr;
    this.i++;
    let hi: Expr | undefined;
    let step: Expr | undefined;
    if (!this.isOp(':') && !this.isOp(']') && !this.isOp(',')) hi = this.parseTest();
    if (this.isOp(':')) { this.i++; if (!this.isOp(']') && !this.isOp(',')) step = this.parseTest(); }
    const s: Expr = { k: 'slice', line };
    if (lo) (s as { lo?: Expr }).lo = lo;
    if (hi) (s as { hi?: Expr }).hi = hi;
    if (step) (s as { step?: Expr }).step = step;
    return s;
  }

  private parseComp(elt: Expr): Expr {
    const gens: Array<{ target: Expr; iter: Expr; ifs: Expr[] }> = [];
    while (this.isKw('for')) {
      this.i++;
      this.noIn++;
      const target = this.parseTargetList();
      this.noIn--;
      this.expectKw('in');
      const iter = this.parseOr();
      const ifs: Expr[] = [];
      while (this.isKw('if')) { this.i++; ifs.push(this.parseOr()); }
      gens.push({ target, iter, ifs });
    }
    return { k: 'comp', elt, gens, line: elt.line };
  }

  /** a, b or (a, b) as the target of a for clause: items without the 'in' comparison. */
  private parseTargetList(): Expr {
    const line = this.tok.line;
    const items: Expr[] = [];
    let comma = false;
    for (;;) {
      items.push(this.parseItem());
      if (this.isOp(',')) { comma = true; this.i++; if (this.isKw('in')) break; continue; }
      break;
    }
    return comma ? { k: 'tuple', items, line } : items[0];
  }

  private strings(): Expr {
    const line = this.tok.line;
    const parts: Array<string | Expr> = [];
    let fstr = false;
    while (this.tok.t === 'str') {
      const t = this.tok;
      if (t.fparts) {
        fstr = true;
        for (const p of t.fparts) parts.push(typeof p === 'string' ? p : parseFragment(p.src, p.line));
      } else parts.push(t.v);
      this.i++;
    }
    if (!fstr) return { k: 'str', v: parts.join(''), line };
    const merged: Array<string | Expr> = [];
    for (const p of parts) {
      if (typeof p === 'string' && typeof merged[merged.length - 1] === 'string') merged[merged.length - 1] += p;
      else merged.push(p);
    }
    return { k: 'fstr', parts: merged, line };
  }

  private parseAtom(): Expr {
    const t = this.tok;
    const line = t.line;
    if (t.t === 'num') { this.i++; return { k: 'num', v: t.num as number, raw: t.v, line }; }
    if (t.t === 'str') return this.strings();
    if (t.t === 'name') {
      if (t.v === 'None') { this.i++; return { k: 'const', v: null, line }; }
      if (t.v === 'True') { this.i++; return { k: 'const', v: true, line }; }
      if (t.v === 'False') { this.i++; return { k: 'const', v: false, line }; }
      if (t.v === 'lambda') return this.parseLambda();
      if (UNSUPPORTED_STMT[t.v]) this.fail(`this program uses ${UNSUPPORTED_STMT[t.v]}, which the Sand3D import does not read`);
      if (KEYWORDS.has(t.v)) this.unexpected();
      this.i++;
      return { k: 'name', id: t.v, line };
    }
    if (t.t === 'op') {
      if (t.v === '(') return this.nested(() => this.parseParen(line));
      if (t.v === '[') return this.nested(() => this.parseListDisplay(line));
      if (t.v === '{') return this.nested(() => this.parseDictDisplay(line));
      if (t.v === '...') { this.i++; return { k: 'ellipsis', line }; }
    }
    return this.unexpected();
  }

  private parseParen(line: number): Expr {
    this.i++;                                     // '('
    if (this.isOp(')')) { this.i++; return { k: 'tuple', items: [], line }; }
    const first = this.parseItem();
    if (this.isKw('for')) { const c = this.parseComp(first); this.expectOp(')'); return c; }
    if (this.isOp(',')) {
      const items = [first];
      while (this.isOp(',')) { this.i++; if (this.isOp(')')) break; items.push(this.parseItem()); }
      this.expectOp(')');
      return { k: 'tuple', items, line };
    }
    this.expectOp(')');
    if (first.k === 'star') this.fail("this program uses '*' outside a call or a list", first.line);
    return first;
  }

  private parseListDisplay(line: number): Expr {
    this.i++;                                     // '['
    if (this.isOp(']')) { this.i++; return { k: 'list', items: [], line }; }
    const first = this.parseItem();
    if (this.isKw('for')) { const c = this.parseComp(first); this.expectOp(']'); return c; }
    const items = [first];
    while (this.isOp(',')) { this.i++; if (this.isOp(']')) break; items.push(this.parseItem()); }
    this.expectOp(']');
    return { k: 'list', items, line };
  }

  private parseDictDisplay(line: number): Expr {
    this.i++;                                     // '{'
    const entries: Array<[Expr, Expr]> = [];
    if (this.isOp('}')) { this.i++; return { k: 'dict', entries, line }; }
    for (;;) {
      if (this.isOp('**')) this.fail("this program uses '**' in a dictionary, which the Sand3D import does not read");
      const key = this.parseItem();
      if (!this.isOp(':')) {
        // a set display {a, b} or a set comprehension {x for x in xs}
        if (entries.length) this.unexpected();
        if (this.isKw('for')) { const c = this.parseComp(key); this.expectOp('}'); return { k: 'set', items: [{ k: 'star', e: c, line }], line }; }
        const items = [key];
        while (this.isOp(',')) { this.i++; if (this.isOp('}')) break; items.push(this.parseItem()); }
        this.expectOp('}');
        return { k: 'set', items, line };
      }
      this.i++;
      const value = this.parseTest();
      if (this.isKw('for') && !entries.length) {
        const c = this.parseComp(value);
        this.expectOp('}');
        return { k: 'dictcomp', key, value, gens: (c as Extract<Expr, { k: 'comp' }>).gens, line };
      }
      entries.push([key, value]);
      if (this.isOp(',')) { this.i++; if (this.isOp('}')) break; continue; }
      break;
    }
    this.expectOp('}');
    return { k: 'dict', entries, line };
  }
}

/** The expression inside an f-string field. */
function parseFragment(src: string, line: number): Expr {
  const p = new Parser(tokenize('(' + src + ')', line));
  const e = (p as unknown as { parseTestListStar(): Expr }).parseTestListStar();
  return e;
}

// ---- public API --------------------------------------------------------------------------------------------------------------------------------------------

/** Parses a Python CAD program. Throws PyError (plain words, 1-based line) for text outside the subset. */
export function parse(source: string): Program {
  try {
    return new Parser(tokenize(source.replace(/^﻿/, ''))).parseFile();
  } catch (e) {
    if (e instanceof PyError) throw e;
    throw new PyError('this program could not be read (it may be nested too deeply)', 1);
  }
}

/** True when the text imports sand3d at the top level in its first 200 lines: cheap, never throws. */
export function looksLikePyCad(text: string): boolean {
  if (typeof text !== 'string' || !text) return false;
  const head = text.slice(0, 20000).split('\n', 200).join('\n');
  return /^(?:from[ \t]+sand3d(?:\.\w+)*[ \t]+import\b|import[ \t]+(?:[\w.]+(?:[ \t]+as[ \t]+\w+)?[ \t]*,[ \t]*)*sand3d(?:\.\w+)*\b)/m.test(head);
}
