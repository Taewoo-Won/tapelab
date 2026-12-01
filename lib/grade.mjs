import {truthTable, stepTable, similarity, parseHex} from "./net.mjs";
// Grade one submission against a lab. lab = {nIn, nOut, maxGates, ref: {source:"chain", cid} | {source:"local", gates}}.
// sub = {gates} (local, before tape-out) or {cid} (taped out — re-verified by on-chain eval, free).
// Sequential labs (nL latches): the table is every (state, input) row -> (next state, output), so two designs with the same
// state encoding agree on every clock iff their tables agree.
export async function tableOf(x, nIn, nOut, chain, nL = 0) {
  if (x.gates) { const d = x.d || x.gates.d || []; if (d.length !== nL) throw new Error(`design has ${d.length} latches, lab needs ${nL}`); return nL ? stepTable(x.gates, d, nIn, nOut) : truthTable(x.gates, nIn, nOut); }
  const info = await chain.info(x.cid);
  if (info.nIn !== nIn || info.nOut !== nOut) throw new Error(`circuit #${x.cid} has ${info.nIn} in / ${info.nOut} out, lab needs ${nIn}/${nOut}`);
  if (nL) return chain.stepAll(x.cid, nIn, nL, nOut);
  if (chain.evalAll) return chain.evalAll(x.cid, nIn);
  const t = []; for (let m = 0; m < (1 << nIn); m++) t.push(await chain.eval(x.cid, nIn, m)); return t;
}
export async function grade(lab, sub, chain, classmates = []) {
  if (sub.cid != null && !sub.gates && chain.netlist) sub = {...sub, gates: parseHex(await chain.netlist(sub.cid))};
  const nL = lab.nL || 0, want = await tableOf(lab.ref, lab.nIn, lab.nOut, chain, nL);
  if (sub.gates && (sub.gates.d || []).length !== nL) return {correct: false, rows: want.length, wrong: [], wrongCount: want.length, gates: sub.gates.length, withinLimit: false, closest: null, flag: false, why: `uses ${(sub.gates.d || []).length} latches, lab needs ${nL}`};
  const got = await tableOf(sub.cid != null ? {cid: sub.cid} : sub, lab.nIn, lab.nOut, chain, nL);
  const wrong = []; want.forEach((v, m) => { if (v !== got[m]) wrong.push({m, want: v, got: got[m]}); });
  const gates = sub.gates ? sub.gates.length : null;
  const sims = sub.gates ? classmates.filter(c => c.gates && c.who !== sub.who).map(c => ({who: c.who, s: similarity(sub.gates, lab.nIn + nL, c.gates, lab.nIn + nL)})).sort((a, b) => b.s - a.s) : [];
  return {correct: wrong.length === 0, rows: want.length, wrong: wrong.slice(0, 8), wrongCount: wrong.length,
    gates, withinLimit: gates == null || !lab.maxGates || gates <= lab.maxGates, closest: sims[0] || null, flag: !!(sims[0] && sims[0].s >= 0.95 && gates > 6)};
}
