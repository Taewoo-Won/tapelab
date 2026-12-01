// Fork rehearsal (no real funds): tape out a lab reference (full adder) and two student designs on an anvil fork of X Layer,
// then grade them through the processor's own eval. Run: anvil --fork-url https://rpc.xlayer.tech --port 8547 ; node test/fork.mjs
import {Net, hexOf, truthTable} from "../lib/net.mjs";
import {client} from "../lib/chain.mjs";
import {grade} from "../lib/grade.mjs";
const RPC = process.env.RPC || "http://127.0.0.1:8547", PROC = "0x9e2849c04a513fe64db07521cbe52d078d905c0e", FAUCET = "0xBC58802002307fD80048e93A6475335eC65a4f39";
const c = client(RPC, PROC), acct = "0x7e57000000000000000000000000000000000c09";
await c.rpc("anvil_setBalance", [acct, "0x8ac7230489e80000"]); await c.rpc("anvil_impersonateAccount", [acct]);
const send = async (to, data, value = 0n) => { const h = await c.rpc("eth_sendTransaction", [{from: acct, to, data, value: "0x" + value.toString(16), gas: "0x1000000"}]);
  let rc = null; for (let i = 0; i < 60 && !rc; i++) { rc = await c.rpc("eth_getTransactionReceipt", [h]); if (!rc) await new Promise(r => setTimeout(r, 300)); }
  if (rc.status !== "0x1") throw new Error("reverted " + h); return rc; };
const claimed = async x => BigInt(await c.rpc("eth_call", [{to: FAUCET, data: "0xc884ef83" + x.replace("0x", "").toLowerCase().padStart(64, "0")}, "latest"])) !== 0n;
if (!(await claimed(acct))) await send(FAUCET, "0x4e71d92d");
// The faucet gives 10 NAND transistors (ERC-1155 id 0 on TOKEN) per address and tape-out burns one per gate — pool a few helpers.
const TOKEN = "0xD0faafc5b9149cae7BD9aF64070Fee33C46ed619";
for (let k = 1; k <= 5; k++) { const h = "0x7e570000000000000000000000000000000c09" + k.toString(16).padStart(2, "0");
  await c.rpc("anvil_setBalance", [h, "0x8ac7230489e80000"]); await c.rpc("anvil_impersonateAccount", [h]);
  const tx = async (to, data) => { const x = await c.rpc("eth_sendTransaction", [{from: h, to, data, gas: "0x300000"}]); let rc = null; while (!rc) { rc = await c.rpc("eth_getTransactionReceipt", [x]); if (!rc) await new Promise(r => setTimeout(r, 200)); } if (rc.status !== "0x1") throw new Error("helper reverted"); };
  if (await claimed(h)) continue; await tx(FAUCET, "0x4e71d92d");
  const w = n => BigInt(n).toString(16).padStart(64, "0"), a = x => x.replace("0x", "").toLowerCase().padStart(64, "0");
  await tx(TOKEN, "0xf242432a" + a(h) + a(acct) + w(0) + w(10) + w(160) + w(0)); }
// Full adder: inputs a, b, cin -> outputs sum, cout
const ref = new Net(3); { const [a, b, ci] = ref.in, s1 = ref.xor(a, b); ref.outputs([ref.xor(s1, ci), ref.or(ref.and(a, b), ref.and(s1, ci))]); }
const good = new Net(3); { const [a, b, ci] = good.in, n1 = good.nand(a, b), s1 = good.nand(good.nand(a, n1), good.nand(b, n1)), n2 = good.nand(s1, ci);
  good.outputs([good.nand(good.nand(s1, n2), good.nand(ci, n2)), good.nand(n1, n2)]); }
const buggy = new Net(3); { const [a, b, ci] = buggy.in, s1 = buggy.xor(a, b); buggy.outputs([buggy.xor(s1, ci), buggy.and(a, b)]); }
const tape = async (n, nOut) => { const fee = BigInt(process.env.FEE || "1300000000000000"); const rc = await send(PROC, c.tapeoutData(hexOf(n.gates), n.nIn, nOut), fee); return {cid: await c.count(), gas: parseInt(rc.gasUsed, 16)}; };
const R = await tape(ref, 2), G = await tape(good, 2), B = await tape(buggy, 2);
console.log("taped:", {ref: R, good: G, buggy: B, gates: {ref: ref.gates.length, good: good.gates.length, buggy: buggy.gates.length}});
for (const [cid, n] of [[R.cid, ref], [G.cid, good]]) { const loc = truthTable(n.gates, 3, 2); for (let m = 0; m < 8; m++) { const on = await c.eval(cid, 3, m); if (on !== loc[m]) throw new Error(`packing mismatch #${cid} m=${m} chain=${on} local=${loc[m]}`); } }
console.log("local simulator == on-chain eval on all rows");
const lab = {nIn: 3, nOut: 2, maxGates: 14, ref: {cid: R.cid}};
const subs = [{who: "good", cid: G.cid}, {who: "buggy", cid: B.cid}, {who: "copy-of-ref", cid: R.cid}];
for (const s of subs) { const g = await grade(lab, s, c, [{who: "ref", gates: ref.gates}]); console.log(s.who, JSON.stringify(g)); }
if (!(await grade(lab, subs[0], c)).correct || (await grade(lab, subs[1], c)).correct) throw new Error("grading wrong");
console.log("local good vs copy:", JSON.stringify(await grade(lab, {gates: good.gates, who: "s1"}, c, [{who: "s2", gates: good.gates}, {who: "s3", gates: ref.gates}])));
