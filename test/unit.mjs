import {compile} from "../lib/hdl.mjs";
import {truthTable, similarity} from "../lib/net.mjs";
const fa = compile("in a b cin\nout sum cout\nt = a ^ b\nsum = t ^ cin\ncout = (a & b) | (t & cin)");
const tt = truthTable(fa.gates, 3, 2), want = Array.from({length: 8}, (_, m) => { const s = (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1); return (s & 1) | ((s >> 1) << 1); });
if (JSON.stringify(tt) !== JSON.stringify(want)) throw new Error("full adder wrong " + tt);
const mux = compile("in s a b\nout y\ny = (~s & a) | (s & b)"), mt = truthTable(mux.gates, 3, 1);
for (let m = 0; m < 8; m++) { const s = m & 1, a = (m >> 1) & 1, b = (m >> 2) & 1; if (mt[m] !== (s ? b : a)) throw new Error("mux wrong"); }
for (const bad of ["in a\nout y\ny = a &", "in a\nout y\ny = z", "in a\nout y\ny = x\nx = y"]) { let ok = false; try { compile(bad); } catch { ok = true; } if (!ok) throw new Error("should fail: " + bad); }
const re = compile("in a b cin\nout sum cout\nsum = a ^ b ^ cin\ncout = (a & b) | ((a ^ b) & cin)");
console.log("ok — full adder", fa.gates.length, "gates; renamed copy similarity", similarity(fa.gates, 3, re.gates, 3).toFixed(2), "; mux", mux.gates.length, "gates");
import {LABS} from "../lib/labs.mjs";
const spec = {"Lab 1": (m) => ((m & 1) ^ ((m >> 1) & 1)) | (((m & 1) & ((m >> 1) & 1)) << 1),
  "Lab 4": (m) => { const A = (m & 1) | (((m >> 1) & 1) << 1), B = ((m >> 2) & 1) | (((m >> 3) & 1) << 1); return (A > B ? 1 : 0) | (A === B ? 2 : 0) | (A < B ? 4 : 0); },
  "Lab 5": (m) => { const A = (m & 1) | (((m >> 1) & 1) << 1), B = ((m >> 2) & 1) | (((m >> 3) & 1) << 1), S = A + B; return (S & 1) | (((S >> 1) & 1) << 1) | (((S >> 2) & 1) << 2); }};
for (const L of LABS) { const c = compile(L.practice); if (c.ins.join() !== L.i.join() || c.outs.join() !== L.o.join()) throw new Error("ports " + L.t);
  if (c.gates.length > L.max) throw new Error(`${L.t}: reference ${c.gates.length} gates > budget ${L.max}`);
  const f = spec[L.t.slice(0, 5)]; if (f) truthTable(c.gates, c.nIn, c.nOut).forEach((v, m) => { if (v !== f(m)) throw new Error(`${L.t} row ${m}`); });
  console.log("ok —", L.t, c.gates.length, "gates"); }
// Sequential: a 2-bit counter with enable. Outputs show the current count; latches hold the next one (a latch output
// must be buffered like an input — the old outputs() took a latch ref for a gate and emitted the wrong NAND).
import {stepOne, stepTable, hexOf, parseHex} from "../lib/net.mjs";
const ctr = compile("in en\nout c0 c1\nq0 = latch(q0 ^ en)\nq1 = latch(q1 ^ (q0 & en))\nc0 = q0\nc1 = q1");
for (let s = 0; s < 4; s++) for (const en of [0, 1]) { const r = stepOne(ctr.gates, ctr.d, 1, 2, s, en);
  if (r.out !== s || r.next !== (en ? (s + 1) & 3 : s)) throw new Error(`counter wrong s=${s} en=${en}: ${JSON.stringify(r)}`); }
const back = parseHex(hexOf(ctr.gates, ctr.d), 1);
if (JSON.stringify(stepTable(back, back.d, 1, 2)) !== JSON.stringify(stepTable(ctr.gates, ctr.d, 1, 2))) throw new Error("latch hex round trip");
console.log("ok — 2-bit counter", ctr.d.length, "latches +", ctr.gates.length, "gates; hex round trip");
import {grade} from "../lib/grade.mjs";
{ const L6 = LABS.find(L => L.s), ref = compile(L6.practice), lab = {nIn: 1, nOut: 2, nL: 2, maxGates: L6.max, ref: {gates: Object.assign(ref.gates, {d: ref.d})}};
  if (compile(L6.practice).state.join() !== L6.s.join()) throw new Error("lab 6 latch names");
  const alt = compile("in en\nout c0 c1\nq0 = latch((q0 & ~en) | (~q0 & en))\nq1 = latch(q1 ^ (q0 & en))\nc0 = q0\nc1 = q1"),
        noEn = compile("in en\nout c0 c1\nq0 = latch(~q0)\nq1 = latch(q1 ^ q0)\nc0 = q0\nc1 = q1"), one = compile("in en\nout c0 c1\nq0 = latch(q0 ^ en)\nc0 = q0\nc1 = 0");
  const G = async c => grade(lab, {gates: Object.assign(c.gates, {d: c.d})}, null);
  const [a, b, c] = [await G(alt), await G(noEn), await G(one)];
  if (!a.correct || b.correct || c.correct || !/latches/.test(c.why)) throw new Error("sequential grading " + JSON.stringify([a, b, c]));
  console.log("ok — sequential grading: equivalent design passes (", a.gates, "gates ), counter without enable fails", b.wrongCount, "of", b.rows, "rows, wrong latch count refused"); }
