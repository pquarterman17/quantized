// Reflectometry workspace: the constraint expression language (pure; no eval,
// no Function constructor). The grammar is the one calc/refl_expr.py reads and
// tests/fixtures/refl_expr_cases.json pins for both halves:
//
//   numbers (1, 1.5, 1e-6), names [A-Za-z_][A-Za-z0-9_.]*, + - * / **,
//   unary minus, parentheses, min/max (1 or more arguments), abs/sqrt (one).
//   `**` is right-associative and binds tighter than a unary minus on its left
//   (-2**2 = -4); its exponent may carry a unary minus (2**-1).
//
// Errors are `syntax` (tokens, structure, arity), `unknown` (a name or function
// that is not defined), `domain` (a non-finite result, a division by zero, the
// square root of a negative) and, for a system of expressions, `cycle`.
//
// A name may end in a sample suffix, `Ni.thickness[@S2]`: the evaluator treats
// it like any other name; reflWsCompile resolves it to a wire name.

export type ExprErrorKind = "syntax" | "unknown" | "domain" | "cycle";

export interface ExprError {
  ok: false;
  kind: ExprErrorKind;
  message: string;
}

export type ExprResult = { ok: true; value: number } | ExprError;

/** One name found in an expression, with its place in the source text. */
export interface NameSpan {
  name: string;
  start: number;
  end: number;
}

type Token =
  | { t: "num"; value: number; start: number; end: number }
  | { t: "name"; name: string; start: number; end: number }
  | { t: "op"; op: string; start: number; end: number };

type Node =
  | { k: "num"; value: number }
  | { k: "name"; name: string; start: number; end: number }
  | { k: "neg"; arg: Node }
  | { k: "bin"; op: "+" | "-" | "*" | "/" | "**"; a: Node; b: Node }
  | { k: "call"; fn: string; args: Node[] };

class Fail extends Error {
  constructor(
    readonly kind: ExprErrorKind,
    message: string,
  ) {
    super(message);
  }
}

const NUMBER = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
const NAME = /^[A-Za-z_][A-Za-z0-9_.]*(?:\[@S[1-8]\])?/;
const FUNCTIONS: Record<string, { min: number; max: number }> = {
  min: { min: 1, max: Infinity },
  max: { min: 1, max: Infinity },
  abs: { min: 1, max: 1 },
  sqrt: { min: 1, max: 1 },
};

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === " " || c === "\t") {
      i++;
      continue;
    }
    const rest = text.slice(i);
    const num = NUMBER.exec(rest);
    if (num) {
      out.push({ t: "num", value: Number(num[0]), start: i, end: i + num[0].length });
      i += num[0].length;
      continue;
    }
    const name = NAME.exec(rest);
    if (name) {
      out.push({ t: "name", name: name[0], start: i, end: i + name[0].length });
      i += name[0].length;
      continue;
    }
    if (rest.startsWith("**")) {
      out.push({ t: "op", op: "**", start: i, end: i + 2 });
      i += 2;
      continue;
    }
    if ("+-*/(),".includes(c)) {
      out.push({ t: "op", op: c, start: i, end: i + 1 });
      i++;
      continue;
    }
    throw new Fail("syntax", `unexpected "${c}" at position ${i + 1}`);
  }
  return out;
}

interface Parsed {
  root: Node;
  /** The first function name that is not min/max/abs/sqrt (reported as `unknown` unless a syntax error wins). */
  unknownFn: string | null;
}

function parse(text: string): Parsed {
  const tokens = tokenize(text);
  let pos = 0;
  let unknownFn: string | null = null;
  const peek = (): Token | undefined => tokens[pos];
  const isOp = (op: string): boolean => {
    const tok = peek();
    return tok?.t === "op" && tok.op === op;
  };

  function sum(): Node {
    let left = product();
    while (isOp("+") || isOp("-")) {
      const op = (tokens[pos++] as { op: "+" | "-" }).op;
      left = { k: "bin", op, a: left, b: product() };
    }
    return left;
  }
  function product(): Node {
    let left = unary();
    while (isOp("*") || isOp("/")) {
      const op = (tokens[pos++] as { op: "*" | "/" }).op;
      left = { k: "bin", op, a: left, b: unary() };
    }
    return left;
  }
  function unary(): Node {
    if (isOp("-")) {
      pos++;
      return { k: "neg", arg: unary() };
    }
    return power();
  }
  function power(): Node {
    const base = atom();
    if (!isOp("**")) return base;
    pos++;
    return { k: "bin", op: "**", a: base, b: exponent() };
  }
  // The exponent may carry a unary minus and is itself right-associative.
  function exponent(): Node {
    if (isOp("-")) {
      pos++;
      return { k: "neg", arg: exponent() };
    }
    return power();
  }
  function atom(): Node {
    const tok = tokens[pos++];
    if (!tok) throw new Fail("syntax", "the expression ends too early");
    if (tok.t === "num") return { k: "num", value: tok.value };
    if (tok.t === "name") {
      if (!isOp("(")) return { k: "name", name: tok.name, start: tok.start, end: tok.end };
      pos++;
      const args: Node[] = [];
      if (!isOp(")")) {
        args.push(sum());
        while (isOp(",")) {
          pos++;
          args.push(sum());
        }
      }
      if (!isOp(")")) throw new Fail("syntax", `missing ")" after ${tok.name}(`);
      pos++;
      const spec = FUNCTIONS[tok.name];
      if (!spec) {
        unknownFn ??= tok.name;
      } else if (args.length < spec.min || args.length > spec.max) {
        throw new Fail("syntax", `${tok.name}() takes ${spec.max === 1 ? "one argument" : "at least one argument"}`);
      }
      return { k: "call", fn: tok.name, args };
    }
    if (tok.op === "(") {
      const inner = sum();
      if (!isOp(")")) throw new Fail("syntax", 'missing ")"');
      pos++;
      return inner;
    }
    throw new Fail("syntax", `unexpected "${tok.op}"`);
  }

  if (tokens.length === 0) throw new Fail("syntax", "the expression is empty");
  const root = sum();
  if (pos < tokens.length) {
    const extra = tokens[pos];
    throw new Fail("syntax", `unexpected ${extra.t === "op" ? `"${extra.op}"` : "text"} after the expression`);
  }
  return { root, unknownFn };
}

function names(node: Node, into: NameSpan[]): void {
  if (node.k === "name") into.push({ name: node.name, start: node.start, end: node.end });
  else if (node.k === "neg") names(node.arg, into);
  else if (node.k === "bin") {
    names(node.a, into);
    names(node.b, into);
  } else if (node.k === "call") for (const a of node.args) names(a, into);
}

function run(node: Node, vars: ReadonlyMap<string, number>): number {
  const finite = (v: number): number => {
    if (!Number.isFinite(v)) throw new Fail("domain", "the result is not a finite number");
    return v;
  };
  switch (node.k) {
    case "num":
      return finite(node.value);
    case "name": {
      const v = vars.get(node.name);
      if (v === undefined) throw new Fail("unknown", `"${node.name}" is not a parameter of this model`);
      return finite(v);
    }
    case "neg":
      return -run(node.arg, vars);
    case "bin": {
      const a = run(node.a, vars);
      const b = run(node.b, vars);
      if (node.op === "/" && b === 0) throw new Fail("domain", "division by zero");
      const v = node.op === "+" ? a + b : node.op === "-" ? a - b : node.op === "*" ? a * b : node.op === "/" ? a / b : a ** b;
      return finite(v);
    }
    case "call": {
      const args = node.args.map((a) => run(a, vars));
      if (node.fn === "min") return Math.min(...args);
      if (node.fn === "max") return Math.max(...args);
      if (node.fn === "abs") return Math.abs(args[0]);
      if (args[0] < 0) throw new Fail("domain", "the square root of a negative number");
      return Math.sqrt(args[0]);
    }
  }
}

function failure(e: unknown): ExprError {
  if (e instanceof Fail) return { ok: false, kind: e.kind, message: e.message };
  throw e;
}

/** Every name the expression reads, in order, with positions (an error result when it does not parse). */
export function exprNames(text: string): NameSpan[] | ExprError {
  try {
    const { root } = parse(text);
    const out: NameSpan[] = [];
    names(root, out);
    return out;
  } catch (e) {
    return failure(e);
  }
}

/** Evaluate `text` with the named values. Never throws on a bad expression. */
export function evaluate(text: string, vars: ReadonlyMap<string, number> | Record<string, number>): ExprResult {
  const map = vars instanceof Map ? vars : new Map(Object.entries(vars));
  try {
    const { root, unknownFn } = parse(text);
    if (unknownFn) throw new Fail("unknown", `"${unknownFn}" is not a function (use min, max, abs or sqrt)`);
    return { ok: true, value: run(root, map) };
  } catch (e) {
    return failure(e);
  }
}

/** The first reason an expression cannot be evaluated by the server, ignoring
 *  values: it must parse and use only known functions. null when fine. */
export function exprProblem(text: string): string | null {
  try {
    const { unknownFn } = parse(text);
    return unknownFn ? `"${unknownFn}" is not a function (use min, max, abs or sqrt)` : null;
  } catch (e) {
    return failure(e).message;
  }
}

export type SystemResult = { ok: true; values: Record<string, number> } | (ExprError & { target?: string });

/** Evaluate a system of derived names (`target -> expression`) over fixed
 *  `vars`, in dependency order. A name that is a target is derived; any other
 *  name must be in `vars`. Reports a cycle, an unknown name or a bad expression
 *  with the target it belongs to. */
export function evaluateSystem(
  system: Readonly<Record<string, string>>,
  vars: ReadonlyMap<string, number> | Record<string, number>,
): SystemResult {
  const known = new Map(vars instanceof Map ? vars : Object.entries(vars));
  const deps = new Map<string, string[]>();
  for (const [target, text] of Object.entries(system)) {
    const found = exprNames(text);
    if (!Array.isArray(found)) return { ...found, target };
    deps.set(
      target,
      found.map((n) => n.name),
    );
  }
  for (const [target, list] of deps) {
    for (const n of list) {
      if (!(n in system) && !known.has(n)) {
        return { ok: false, kind: "unknown", message: `"${n}" is not a parameter of this model`, target };
      }
    }
  }
  const values: Record<string, number> = {};
  const state = new Map<string, "visiting" | "done">();
  const visit = (target: string, trail: string[]): SystemResult | null => {
    if (state.get(target) === "done") return null;
    if (state.get(target) === "visiting") {
      const loop = [...trail.slice(trail.indexOf(target)), target].join(" -> ");
      return { ok: false, kind: "cycle", message: `these constraints depend on each other: ${loop}`, target };
    }
    state.set(target, "visiting");
    for (const n of deps.get(target) ?? []) {
      if (n in system) {
        const bad = visit(n, [...trail, target]);
        if (bad) return bad;
      }
    }
    const result = evaluate(system[target], new Map([...known, ...Object.entries(values)]));
    if (!result.ok) return { ...result, target };
    values[target] = result.value;
    state.set(target, "done");
    return null;
  };
  for (const target of Object.keys(system)) {
    const bad = visit(target, []);
    if (bad) return bad;
  }
  return { ok: true, values };
}
