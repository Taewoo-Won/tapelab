// TapeLab netlist core. TapeOut layout: refs 0 = const 0, 1 = const 1, inputs from 2, then one ref per LATCH (its stored bit Q),
// then one ref per NAND gate. On chain each LATCH is 4 bytes 0x01 | D (3 bytes) and comes first; each NAND is 7 bytes
// 0x00 | a (3 bytes) | b (3 bytes). Outputs are the last nOut gates, in order. (Layout and step() measured on an X Layer fork 11/29.)
export class Net {
  constructor(nIn, nLatch = 0) { this.nIn = nIn; this.nLatch = nLatch; this.gates = []; this.memo = new Map(); this.in = Array.from({length: nIn}, (_, i) => 2 + i);
    this.q = Array.from({length: nLatch}, (_, k) => 2 + nIn + k); this.d = new Array(nLatch).fill(0); }
  ref(i) { return 2 + this.nIn + this.nLatch + i; }
  nand(a, b) {
    const k = a < b ? a + "," + b : b + "," + a;
    if (this.memo.has(k)) return this.memo.get(k);
    this.gates.push({a, b}); const r = this.ref(this.gates.length - 1); this.memo.set(k, r); return r;
  }
  not(a) { return this.nand(a, a); }
  and(a, b) { return this.not(this.nand(a, b)); }
  or(a, b) { return this.nand(this.not(a), this.not(b)); }
  xor(a, b) { const n = this.nand(a, b); return this.nand(this.nand(a, n), this.nand(b, n)); }
  // Each output must own one of the last nOut gate slots. A gate-valued output is re-emitted as a fresh copy of its NAND
  // (1 gate); an input or constant is buffered as NOT(NOT(x)) (2 gates). Then gates nothing reads are dropped and renumbered.
  outputs(list) {
    const tail = [];
    for (const x of list) {
      if (x >= 2 + this.nIn + this.nLatch) tail.push({...this.gates[x - 2 - this.nIn - this.nLatch]});
      else { this.gates.push({a: x, b: x}); tail.push({a: this.ref(this.gates.length - 1), b: this.ref(this.gates.length - 1)}); }
    }
    const all = [...this.gates, ...tail], base = 2 + this.nIn + this.nLatch, live = new Array(all.length).fill(false);
    for (let i = all.length - tail.length; i < all.length; i++) live[i] = true;
    for (const r of this.d) if (r >= base) live[r - base] = true;
    for (let i = all.length - 1; i >= 0; i--) if (live[i]) for (const r of [all[i].a, all[i].b]) if (r >= base) live[r - base] = true;
    const map = new Map(); let k = 0; all.forEach((g, i) => { if (live[i]) map.set(base + i, base + k++); });
    const m = r => (r < base ? r : map.get(r));
    this.gates = all.filter((_, i) => live[i]).map(g => ({a: m(g.a), b: m(g.b)})); this.d = this.d.map(m); this.memo = new Map();
    return this;
  }
}
export const hexOf = (gates, d = []) => d.map(r => "01" + r.toString(16).padStart(6, "0")).join("") + gates.map(g => "00" + g.a.toString(16).padStart(6, "0") + g.b.toString(16).padStart(6, "0")).join("");
export function parseHex(hex, nIn) {
  const h = hex.replace(/^0x/, ""), gates = [], d = [];
  for (let i = 0; i < h.length;) {
    if (h.slice(i, i + 2) === "01") { d.push(parseInt(h.slice(i + 2, i + 8), 16)); i += 8; continue; }
    if (i + 14 > h.length) break; gates.push({a: parseInt(h.slice(i + 2, i + 8), 16), b: parseInt(h.slice(i + 8, i + 14), 16)}); i += 14; }
  return Object.assign(gates, {d});
}
// One clock of a sequential circuit, as the processor's step(id, state, input) -> (newState, output) does it:
// Q bits = state (LSB-first), outputs and every latch's next value D are read from the same pass.
export function stepOne(gates, d, nIn, nOut, state, m) {
  const nL = d.length, v = [0, 1]; for (let k = 0; k < nIn; k++) v[2 + k] = (m >> k) & 1; for (let k = 0; k < nL; k++) v[2 + nIn + k] = (state >> k) & 1;
  const base = 2 + nIn + nL; for (let i = 0; i < gates.length; i++) { const g = gates[i]; v[base + i] = 1 - (v[g.a] & v[g.b]); }
  let out = 0, next = 0; for (let o = 0; o < nOut; o++) out |= v[base + gates.length - nOut + o] << o; for (let k = 0; k < nL; k++) next |= v[d[k]] << k;
  return {next, out};
}
// Full transition table: row (state << nIn | input) -> next << nOut | out. Two machines with the same latch encoding are equal iff tables are.
export const stepTable = (gates, d, nIn, nOut) => Array.from({length: 1 << (nIn + d.length)}, (_, r) => { const s = stepOne(gates, d, nIn, nOut, r >> nIn, r & ((1 << nIn) - 1)); return (s.next << nOut) | s.out; });
// Inputs packed LSB-first: input k = bit (k % 8) of byte floor(k / 8). Same for outputs.
export function evalOne(gates, nIn, nOut, m) {
  const v = [0, 1]; for (let k = 0; k < nIn; k++) v[2 + k] = (m >> k) & 1;
  for (let i = 0; i < gates.length; i++) { const g = gates[i]; v[2 + nIn + i] = 1 - (v[g.a] & v[g.b]); }
  let out = 0; for (let o = 0; o < nOut; o++) out |= v[2 + nIn + gates.length - nOut + o] << o;
  return out;
}
export const truthTable = (gates, nIn, nOut) => Array.from({length: 1 << nIn}, (_, m) => evalOne(gates, nIn, nOut, m));
// Plagiarism signal: structure-only fingerprint — the multiset of gate shapes (fan-in depth pair), independent of wire numbering.
export function shapeSet(gates, nIn) {
  const depth = [0, 0, ...Array(nIn).fill(0)], bag = new Map();
  gates.forEach((g, i) => { const d = 1 + Math.max(depth[g.a], depth[g.b]); depth[2 + nIn + i] = d;
    const k = [Math.min(depth[g.a], depth[g.b]), Math.max(depth[g.a], depth[g.b]), g.a === g.b ? 1 : 0].join(":"); bag.set(k, (bag.get(k) || 0) + 1); });
  return bag;
}
export function similarity(g1, n1, g2, n2) {
  const A = shapeSet(g1, n1), B = shapeSet(g2, n2); let inter = 0, uni = 0;
  for (const k of new Set([...A.keys(), ...B.keys()])) { const a = A.get(k) || 0, b = B.get(k) || 0; inter += Math.min(a, b); uni += Math.max(a, b); }
  return uni ? inter / uni : 1;
}
