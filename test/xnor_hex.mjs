// Netlists for the mainnet lab (answer key = existing mainnet circuit #10, XNOR): a 5-NAND XNOR and a 4-NAND "forgot the inverter" XOR.
import {Net, hexOf, truthTable} from "../lib/net.mjs";
const good = new Net(2); { const [a, b] = good.in, n1 = good.nand(a, b), x = good.nand(good.nand(a, n1), good.nand(b, n1)); good.outputs([good.nand(x, x)]); }
const bug = new Net(2); { const [a, b] = bug.in, n1 = bug.nand(a, b); bug.outputs([bug.nand(bug.nand(a, n1), bug.nand(b, n1))]); }
const t = truthTable(good.gates, 2, 1).join(","); if (t !== "1,0,0,1") throw new Error("xnor table " + t);
console.log("0x" + hexOf(good.gates), good.gates.length, "0x" + hexOf(bug.gates), bug.gates.length);
