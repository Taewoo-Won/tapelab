// Fork helper: tape out a deliberately non-minimal answer key (full adder, majority carry) so demo students can beat it at gate golf.
// usage: node test/key_fork.mjs   -> prints the new circuit id
import {compile} from "../lib/hdl.mjs"; import {hexOf} from "../lib/net.mjs"; import {client} from "../lib/chain.mjs";
const c = client(process.env.RPC || "http://127.0.0.1:8547", "0x9e2849c04a513fe64db07521cbe52d078d905c0e"), acct = "0x7e57000000000000000000000000000000000c09";
const k = compile("in a b cin\nout sum cout\nsum = a ^ b ^ cin\ncout = (a & b) | (a & cin) | (b & cin)");
const h = await c.rpc("eth_sendTransaction", [{from: acct, to: "0x9e2849c04a513fe64db07521cbe52d078d905c0e", data: c.tapeoutData(hexOf(k.gates), 3, 2), value: "0x" + (1300000000000000n).toString(16), gas: "0x1000000"}]);
let rc = null; while (!rc) { rc = await c.rpc("eth_getTransactionReceipt", [h]); if (!rc) await new Promise(r => setTimeout(r, 300)); }
if (rc.status !== "0x1") throw new Error("reverted"); console.log(await c.count(), k.gates.length);
