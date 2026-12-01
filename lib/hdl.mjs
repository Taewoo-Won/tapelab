// TapeLab HDL — what students type. Example:
//   in a b cin
//   out sum cout
//   t = a ^ b
//   sum = t ^ cin
//   cout = (a & b) | (t & cin)
// Operators: ~ (not), & (and), | (or), ^ (xor), ~& (nand), parentheses, 0 and 1. Compiles to TapeOut NAND gates.
// State: `q = latch(expr)` makes a TapeOut LATCH — q is the stored bit this clock, expr is what it holds next clock
// (expr may read q itself: `q = latch(q ^ en)` is a toggle). Latches are numbered in the order they are written (state bit 0, 1, …).
import {Net} from "./net.mjs";
export function compile(src) {
  const lines = src.split("\n").map(l => l.replace(/#.*/, "").trim()).filter(Boolean);
  let ins = null, outs = null; const defs = new Map();
  for (const [i, l] of lines.entries()) {
    let m;
    if ((m = /^in\s+(.+)$/.exec(l))) ins = m[1].split(/[\s,]+/);
    else if ((m = /^out\s+(.+)$/.exec(l))) outs = m[1].split(/[\s,]+/);
    else if ((m = /^([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(l))) { if (defs.has(m[1])) throw new Error(`line ${i + 1}: ${m[1]} defined twice`); defs.set(m[1], {expr: m[2], line: i + 1}); }
    else throw new Error(`line ${i + 1}: cannot read "${l}"`);
  }
  if (!ins || !outs) throw new Error("need an 'in …' line and an 'out …' line");
  if (ins.length > 12) throw new Error("at most 12 inputs (4096 rows to check)");
  const latches = [...defs].filter(([, d]) => /^latch\s*\(/.test(d.expr));
  if (latches.length > 8) throw new Error("at most 8 latches (256 states to check)");
  const net = new Net(ins.length, latches.length), env = new Map(ins.map((n, k) => [n, net.in[k]])), busy = new Set();
  const sig = name => {
    if (env.has(name)) return env.get(name);
    const d = defs.get(name); if (!d) throw new Error(`unknown signal "${name}"`);
    if (busy.has(name)) throw new Error(`"${name}" depends on itself — use a LATCH lab for state`);
    busy.add(name); const r = expr(d.expr, d.line); busy.delete(name); env.set(name, r); return r;
  };
  function expr(text, line) {
    const tok = text.match(/~&|[()~&|^]|[A-Za-z_]\w*|[01]|\S/g); let p = 0;
    const err = msg => { throw new Error(`line ${line}: ${msg}`); };
    const atom = () => { const t = tok[p++];
      if (t === "(") { const r = or(); if (tok[p++] !== ")") err("missing )"); return r; }
      if (t === "~") return net.not(atom());
      if (t === "0") return 0; if (t === "1") return 1;
      if (t && /^[A-Za-z_]/.test(t)) return sig(t);
      err(`unexpected "${t ?? "end"}"`); };
    const and = () => { let a = atom(); while (tok[p] === "&" || tok[p] === "~&") { const op = tok[p++], b = atom(); a = op === "&" ? net.and(a, b) : net.nand(a, b); } return a; };
    const xor = () => { let a = and(); while (tok[p] === "^") { p++; a = net.xor(a, and()); } return a; };
    const or = () => { let a = xor(); while (tok[p] === "|") { p++; a = net.or(a, xor()); } return a; };
    const r = or(); if (p < tok.length) err(`unexpected "${tok[p]}"`); return r;
  }
  latches.forEach(([name], k) => env.set(name, net.q[k]));
  const o = outs.map(sig);
  latches.forEach(([, d], k) => { const m = /^latch\s*\((.*)\)$/.exec(d.expr); if (!m) throw new Error(`line ${d.line}: write latch(expression)`); net.d[k] = expr(m[1], d.line); });
  net.outputs(o);
  return {net, ins, outs, nIn: ins.length, nOut: outs.length, gates: net.gates, d: net.d, state: latches.map(([n]) => n)};
}
