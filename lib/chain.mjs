// Read-only access to a TapeOut processor on X Layer (chain 196). Selectors checked against mainnet 11/26.
export const XLAYER_RPC = "https://rpc.xlayer.tech";
export const SEL = {count: "0x61b8ce8c", info: "0x084d60f1", ownerOf: "0x6352211e", eval: "0x934d06ea", tapeout: "0x7bd3ac1d", netlist: "0x3fc4be56", step: "0xe8281a1a"};
const w = n => BigInt(n).toString(16).padStart(64, "0");
function evalData(cid, nIn, m) {
  const nb = Math.max(1, Math.ceil(nIn / 8)); let bytes = "";
  for (let i = 0; i < nb; i++) bytes += ((m >> (8 * i)) & 255).toString(16).padStart(2, "0");
  return SEL.eval + w(cid) + w(64) + w(nb) + bytes.padEnd(Math.ceil(nb / 32) * 64, "0");
}
function decodeOut(hex) {
  const h = hex.replace("0x", ""), off = Number(BigInt("0x" + h.slice(0, 64))) * 2, len = Number(BigInt("0x" + h.slice(off, off + 64)));
  const ob = h.slice(off + 64, off + 64 + len * 2); let v = 0;
  for (let i = 0; i < len; i++) v |= parseInt(ob.slice(2 * i, 2 * i + 2), 16) << (8 * i);
  return v;
}
export function client(rpcUrl = XLAYER_RPC, processor) {
  let id = 0;
  const rpc = async (method, params) => {
    const r = await (await fetch(rpcUrl, {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({jsonrpc: "2.0", id: ++id, method, params})})).json();
    if (r.error) throw new Error(method + ": " + JSON.stringify(r.error)); return r.result;
  };
  const call = data => rpc("eth_call", [{to: processor, data}, "latest"]);
  const word = (h, i) => BigInt("0x" + h.replace("0x", "").slice(i * 64, i * 64 + 64));
  // step(uint256 id, bytes state, bytes input) -> (bytes newState, bytes output): one clock of a circuit with LATCHes, read-only.
  // (eval reverts "has latch: use step" on such circuits — measured on an X Layer fork 11/29.)
  const step = async (cid, nIn, nL, state, m) => { const pack = (v, n) => { const nb = Math.max(1, Math.ceil(n / 8)); let b = ""; for (let i = 0; i < nb; i++) b += ((v >> (8 * i)) & 255).toString(16).padStart(2, "0"); return [nb, b]; };
      const [sb, sh] = pack(state, nL), [ib, ih] = pack(m, nIn), pad = h => h.padEnd(64, "0");
      const h = (await call(SEL.step + w(cid) + w(96) + w(160) + w(sb) + pad(sh) + w(ib) + pad(ih))).replace("0x", "");
      const at = k => { const off = Number(BigInt("0x" + h.slice(64 * k, 64 * k + 64))) * 2; return decodeOut("0x" + w(32).slice(0) + h.slice(off)); };
      return {next: at(0), out: at(1)}; };
  // Every (state, input) row of a sequential circuit, 8 calls in flight: row r = state << nIn | input -> next << nOut | out.
  const stepAll = async (cid, nIn, nL, nOut) => { const rows = 1 << (nIn + nL), out = new Array(rows);
    for (let s = 0; s < rows; s += 8) await Promise.all(Array.from({length: Math.min(8, rows - s)}, async (_, k) => { const r = s + k, x = await step(cid, nIn, nL, r >> nIn, r & ((1 << nIn) - 1)); out[r] = (x.next << nOut) | x.out; }));
    return out; };
  return {
    rpc, processor,
    count: async () => Number(BigInt(await call(SEL.count))),
    info: async cid => { const h = await call(SEL.info + w(cid)); return {nIn: Number(word(h, 0)), nOut: Number(word(h, 1))}; },
    owner: async cid => "0x" + (await call(SEL.ownerOf + w(cid))).slice(-40),
    // netlist(uint256) -> bytes (7 bytes per NAND) — public, so taped-out work can be re-checked and compared by anyone.
    netlist: async cid => { const h = (await call(SEL.netlist + w(cid))).replace("0x", ""), off = Number(BigInt("0x" + h.slice(0, 64))) * 2, len = Number(BigInt("0x" + h.slice(off, off + 64))); return h.slice(off + 64, off + 64 + len * 2); },
    // eval(uint256 id, bytes input) -> bytes; input bits packed LSB-first.
    eval: async (cid, nIn, m) => decodeOut(await call(evalData(cid, nIn, m))),
    // All rows: JSON-RPC batches of 10 (the public X Layer RPC refuses batches over 10 — measured 11/26; TapeKit config says maxBatch 10),
    // 4 batches in flight; if the RPC refuses batches altogether, 8 parallel single calls at a time.
    evalAll: async (cid, nIn) => {
      const rows = 1 << nIn, out = new Array(rows), B = 10, groups = [];
      for (let s = 0; s < rows; s += B) { const ms = []; for (let m = s; m < Math.min(rows, s + B); m++) ms.push(m); groups.push(ms); }
      let batchOk = true;
      const one = async ms => {
        if (batchOk) {
          const res = await (await fetch(rpcUrl, {method: "POST", headers: {"content-type": "application/json"},
            body: JSON.stringify(ms.map(m => ({jsonrpc: "2.0", id: m, method: "eth_call", params: [{to: processor, data: evalData(cid, nIn, m)}, "latest"]})))})).json().catch(() => null);
          if (Array.isArray(res) && res.every(r => r.result)) { for (const r of res) out[r.id] = decodeOut(r.result); return; }
          batchOk = false;
        }
        for (let k = 0; k < ms.length; k += 8) await Promise.all(ms.slice(k, k + 8).map(async m => { out[m] = decodeOut(await call(evalData(cid, nIn, m))); }));
      };
      for (let g = 0; g < groups.length; g += 4) await Promise.all(groups.slice(g, g + 4).map(one));
      return out;
    },
    step, stepAll,
    tapeoutData: (hex, nIn, nOut) => { const len = hex.length / 2; return SEL.tapeout + w(96) + w(nIn) + w(nOut) + w(len) + hex.padEnd(Math.ceil(len / 32) * 64, "0"); },
  };
}
