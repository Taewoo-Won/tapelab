// Fork rehearsal (no real funds): a sequential lab on the TapeOut processor. LATCH tokens (ERC-1155 id 1) are not given by the faucet,
// so on the fork we write balances into the token's OZ v5 ERC1155 namespaced storage (slots passed in SLOTS, see STATUS 11/29).
// Then: tape out a 2-bit counter with enable written in TapeLab HDL, and check local stepTable == on-chain step() on every (state, input).
// Run: anvil --fork-url https://rpc.xlayer.tech --port 8548 --chain-id 196 ; SLOTS='{"0":"0x…","1":"0x…"}' node test/latch_fork.mjs
import {client} from "../lib/chain.mjs";
import {compile} from "../lib/hdl.mjs";
import {hexOf, stepTable} from "../lib/net.mjs";
const RPC = process.env.RPC || "http://127.0.0.1:8548", PROC = "0x9e2849c04a513fe64db07521cbe52d078d905c0e", TOKEN = "0xD0faafc5b9149cae7BD9aF64070Fee33C46ed619";
const c = client(RPC, PROC), acct = "0x7e57000000000000000000000000000000000c09";
await c.rpc("anvil_setBalance", [acct, "0x8ac7230489e80000"]); await c.rpc("anvil_impersonateAccount", [acct]);
for (const slot of Object.values(JSON.parse(process.env.SLOTS))) await c.rpc("anvil_setStorageAt", [TOKEN, slot, "0x" + (60).toString(16).padStart(64, "0")]);
const src = process.env.SRC || "in en\nout c0 c1\nq0 = latch(q0 ^ en)\nq1 = latch(q1 ^ (q0 & en))\nc0 = q0\nc1 = q1";
const k = compile(src), hex = hexOf(k.gates, k.d);
const h = await c.rpc("eth_sendTransaction", [{from: acct, to: PROC, data: c.tapeoutData(hex, k.nIn, k.nOut), value: "0x" + (1300000000000000n).toString(16), gas: "0x1000000"}]);
let rc = null; while (!rc) { rc = await c.rpc("eth_getTransactionReceipt", [h]); if (!rc) await new Promise(r => setTimeout(r, 200)); }
if (rc.status !== "0x1") throw new Error("tapeout reverted");
const cid = await c.count(), nL = k.d.length, loc = stepTable(k.gates, k.d, k.nIn, k.nOut);
for (let r = 0; r < loc.length; r++) { const s = await c.step(cid, k.nIn, nL, r >> k.nIn, r & ((1 << k.nIn) - 1)), on = (s.next << k.nOut) | s.out;
  if (on !== loc[r]) throw new Error(`step mismatch #${cid} row ${r}: chain next ${s.next} out ${s.out}, local ${loc[r]}`); }
let st = 0, seen = []; for (let t = 0; t < 6; t++) { const s = await c.step(cid, k.nIn, nL, st, 1); seen.push(s.out); st = s.next; }
console.log(`ok — #${cid}: ${nL} latches + ${k.gates.length} NAND, gas ${parseInt(rc.gasUsed, 16)}; local == step() on all ${loc.length} rows; counting with en=1:`, seen.join(" "));
// The same chain circuit graded as a lab submission (stepAll over the processor) against the Lab 6 practice key — and against a wrong key.
import {grade} from "../lib/grade.mjs";
import {LABS} from "../lib/labs.mjs";
const L6 = LABS.find(L => L.s), key = compile(L6.practice), lab = {nIn: 1, nOut: 2, nL: 2, maxGates: L6.max, ref: {gates: Object.assign(key.gates, {d: key.d})}};
const sub = {cid, gates: (await import("../lib/net.mjs")).parseHex(await c.netlist(cid), 1)}, g = await grade(lab, sub, c);
const bad = compile("in en\nout c0 c1\nq0 = latch(~q0)\nq1 = latch(q1 ^ q0)\nc0 = q0\nc1 = q1"), g2 = await grade({...lab, ref: {gates: Object.assign(bad.gates, {d: bad.d})}}, sub, c);
if (!g.correct || g2.correct) throw new Error("chain grading " + JSON.stringify([g, g2]));
console.log(`ok — #${cid} graded through step(): passes Lab 6 (${g.gates} gates), fails a no-enable key on ${g2.wrongCount}/${g2.rows} rows`);
