import {compile} from "./lib/hdl.mjs";
import {truthTable, stepTable, parseHex, hexOf, similarity} from "./lib/net.mjs";
import {client, XLAYER_RPC} from "./lib/chain.mjs";
import {grade} from "./lib/grade.mjs";
import {dieSVG} from "./lib/die.mjs";
import {LABS} from "./lib/labs.mjs";

const PROCESSOR = "0x9e2849c04a513fe64db07521cbe52d078d905c0e"; // TapeOut processor on X Layer mainnet (chain 196)
const FEE_WEI = 1300000000000000n; // tape-out fee observed on a mainnet fork, 0.0013 OKB
const q = new URLSearchParams(location.search), RPC = q.get("rpc") || XLAYER_RPC;
const chain = client(RPC, PROCESSOR), $ = s => document.querySelector(s), view = $("#view");
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const dec = s => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/")))));

// Optional on-chain grader (contracts/src/TapeLabGrader.sol): lab spec carries g = grader address, lid = lab id there.
const GSEL = {submit: "0x68284601", passed: "0x611ef887", check: "0x8fefd8ea"}, W = n => BigInt(n).toString(16).padStart(64, "0");
async function graderCheck(lab, cid) { const h = (await chain.rpc("eth_call", [{to: lab.g, data: GSEL.check + W(lab.lid) + W(cid)}, "latest"])).replace("0x", "");
  return {pass: BigInt("0x" + h.slice(0, 64)) === 1n, wrong: Number(BigInt("0x" + h.slice(64, 128))), gates: Number(BigInt("0x" + h.slice(128, 192)))}; }
async function graderPassed(lab, who) { return Number(BigInt(await chain.rpc("eth_call", [{to: lab.g, data: GSEL.passed + W(lab.lid) + who.replace("0x", "").toLowerCase().padStart(64, "0")}, "latest"]))); }
// The grader's stored lab (instructor, reference, ports, budget, title) — the part of a result link nobody can edit.
async function graderLab(lab) { const h = (await chain.rpc("eth_call", [{to: lab.g, data: "0x4bb7c644" + W(lab.lid)}, "latest"])).replace("0x", ""), w = k => BigInt("0x" + h.slice(64 * k, 64 * k + 64));
  const off = Number(w(5)) * 2, len = Number(BigInt("0x" + h.slice(off, off + 64))), bytes = h.slice(off + 64, off + 64 + 2 * len).match(/../g) || [];
  return {instructor: "0x" + h.slice(24, 64), refId: Number(w(1)), nIn: Number(w(2)), nOut: Number(w(3)), maxGates: Number(w(4)), title: new TextDecoder().decode(new Uint8Array(bytes.map(x => parseInt(x, 16))))}; }
const DEMO = LABS[2];

chain.rpc("eth_chainId", []).then(id => { const n = $("#net"); n.textContent = (RPC === XLAYER_RPC ? "X Layer mainnet" : "X Layer mainnet fork (demo)") + " · processor " + PROCESSOR.slice(0, 6) + "…"; n.classList.add("live"); }).catch(() => { $("#net").textContent = "RPC unreachable"; });

function labRef(lab) { if (lab.cid != null) return {cid: lab.cid}; const c = compile(lab.practice); return {gates: Object.assign(c.gates, {d: c.d})}; }
// Sequential labs list their latch names in s; the table then runs over (input, state) -> (output, next state).
const nLof = lab => (lab.s || []).length;
const tableOfC = c => c.d.length ? stepTable(c.gates, c.d, c.nIn, c.nOut) : truthTable(c.gates, c.nIn, c.nOut);
const flat = lab => ({i: [...lab.i, ...(lab.s || [])], o: [...lab.o, ...(lab.s || []).map(n => n + "+")]});
function labFrom(hash) { const m = /lab=([\w-]+)/.exec(hash), n = /[?&]n=(\d)/.exec(hash); return m ? clean(dec(m[1])) : n ? LABS[+n[1]] || DEMO : DEMO; }
// Lab specs arrive in the URL: coerce every field before it reaches the page (numbers stay numbers, names stay identifiers, the grader is an address).
function clean(L) { const int = v => v == null || v === "" ? undefined : (Number.isSafeInteger(+v) && +v >= 0 ? +v : (() => { throw new Error("bad lab link"); })());
  const ids = a => (Array.isArray(a) ? a : []).map(String).filter(x => /^[A-Za-z_]\w{0,15}$/.test(x));
  const out = {t: String(L.t || "Lab").slice(0, 120), d: String(L.d || "").slice(0, 400), i: ids(L.i), o: ids(L.o), max: int(L.max) || 0};
  const st = ids(L.s).slice(0, 8); if (st.length) out.s = st;
  if (L.cid != null) out.cid = int(L.cid); else out.practice = String(L.practice || "");
  if (L.g && /^0x[0-9a-fA-F]{40}$/.test(L.g)) { out.g = L.g; out.lid = int(L.lid) || 0; }
  if (!out.i.length || !out.o.length) throw new Error("bad lab link"); return out; }

function ttTable(lab0, want, got) {
  const lab = flat(lab0), nI = lab.i.length, head = lab.i.map(n => `<th>${esc(n)}</th>`).join("") + lab.o.map((n, k) => `<th class="${k ? "" : "sep"}">${esc(n)}</th>`).join("") + lab.o.map((n, k) => `<th class="exp${k ? "" : " sep"}" title="expected ${esc(n)}">${esc(n)}*</th>`).join("");
  const bits = (v, n) => Array.from({length: n}, (_, k) => (v >> k) & 1);
  const rows = want.map((w, m) => { const g = got ? got[m] : null, miss = got && g !== w;
    const wb = bits(w, lab.o.length);
    return `<tr class="${miss ? "miss" : ""}">${bits(m, nI).map(b => `<td>${b}</td>`).join("")}${(g == null ? Array(lab.o.length).fill("·") : bits(g, lab.o.length)).map((b, k) => `<td class="${(k ? "" : "sep") + (g != null && b !== wb[k] ? " bad" : "")}">${b}</td>`).join("")}${wb.map((b, k) => `<td class="exp${k ? "" : " sep"}">${b}</td>`).join("")}</tr>`; }).join("");
  return `<table class="tt"><tr>${head}</tr>${rows}</table><p class="note ttkey">* expected value from the reference</p>`;
}

async function wantTable(lab) {
  if (lab.cid != null) return nLof(lab) ? chain.stepAll(lab.cid, lab.i.length, nLof(lab), lab.o.length) : chain.evalAll(lab.cid, lab.i.length);
  return tableOfC(compile(lab.practice));
}

async function labView(hash) {
  const lab = labFrom(hash);
  const picker = /lab=/.test(hash) ? "" : `<nav class="tabs">${LABS.map((L, k) => `<a class="${L === lab ? "on" : ""}" href="#/lab?n=${k}">${esc(L.t.replace(/^Lab /, ""))}</a>`).join("")}</nav>`;
  view.innerHTML = picker + `<p class="crumb">labs / ${esc(lab.t.split(" · ")[0].toLowerCase())} / workspace</p><h2 class="pg">${esc(lab.t)}</h2><p class="note">${esc(lab.d || "")}</p>
  <div class="spec"><span>inputs <b>${lab.i.map(esc).join(" ")}</b></span><span>outputs <b>${lab.o.map(esc).join(" ")}</b></span>${nLof(lab) ? `<span>latches <b>${lab.s.map(esc).join(" ")}</b></span>` : ""}<span>gate budget <b>${lab.max || "—"}</b></span>
  <span>reference <b>${lab.cid != null ? "circuit #" + lab.cid + (nLof(lab) ? " (on-chain step)" : " (on-chain eval)") : "practice mode"}</b></span></div>
  <div class="grid g2"><div class="card"><h3>Your design</h3><textarea id="src" spellcheck="false"></textarea><div id="err" class="err"></div></div>
  <div class="card"><div class="verdict" id="verdict">Checking…</div><p class="note" id="sub"></p>
  <div class="meter" id="meter"><i></i></div><p class="note" id="gates"></p><div id="tt"></div>
  <div class="tapeRow"><div id="die" class="dieBox"></div><div><button id="tape" class="btn">Tape out on X Layer</button><p id="cost" class="note"></p><p id="hint" class="note"></p></div></div><div id="tx" class="note"></div></div></div>`;
  const src = $("#src"), start = `in ${lab.i.join(" ")}\nout ${lab.o.join(" ")}\n\n${nLof(lab) ? "# latch(x) = the bit it holds next clock\n" + lab.s.map(n => n + " = latch(" + n + ")").join("\n") + "\n" : ""}# write each output with ~ & | ^ ( )\n${lab.o.map(o => o + " = 0").join("\n")}\n`; src.value = localStorage.getItem("src:" + lab.t) || start;
  let want; try { want = await wantTable(lab); } catch (e) { $("#verdict").textContent = "Reference unavailable"; $("#sub").textContent = e.message; return; }
  const run = () => {
    localStorage.setItem("src:" + lab.t, src.value); $("#err").textContent = "";
    let c; try { c = compile(src.value); } catch (e) { $("#err").textContent = e.message; $("#tape").disabled = true; return; }
    if (c.ins.join() !== lab.i.join() || c.outs.join() !== lab.o.join() || c.state.join() !== (lab.s || []).join()) { $("#err").textContent = `ports must be: in ${lab.i.join(" ")} / out ${lab.o.join(" ")}${nLof(lab) ? ` / latches ${lab.s.join(" ")} (in this order)` : ""}`; $("#tape").disabled = true; return; }
    const got = tableOfC(c), miss = got.filter((g, m) => g !== want[m]).length, n = c.gates.length;
    const over = lab.max && n > lab.max;
    // Untouched starter: say how far there is to go, not a wall of red (design review 11/29 #2).
    const fresh = src.value === start, hit = want.length - miss;
    $("#verdict").textContent = miss ? (fresh ? `${hit} of ${want.length} rows match` : `${miss} of ${want.length} rows wrong`) : `All ${want.length} rows match`;
    $("#verdict").className = "verdict " + (miss ? (fresh ? "" : "bad") : "ok");
    $("#hint").textContent = miss ? `Tape-out unlocks when all ${want.length} rows match.` : over ? "Tape-out unlocks when the design fits the gate budget." : "";
    $("#sub").textContent = lab.cid != null ? `Expected values read from circuit #${lab.cid} with ${nLof(lab) ? "step (one clock per row)" : "eval"} — no wallet, no gas.` : "Practice mode: the expected table is computed in your browser.";
    $("#meter").className = "meter" + (over ? " over" : ""); $("#meter i").style.width = Math.min(100, 100 * n / (lab.max || n)) + "%";
    $("#gates").innerHTML = `<b>${n}</b> NAND gates${lab.max ? ` of ${lab.max} allowed` : ""}${over ? " — over budget" : ""}`;
    $("#cost").textContent = `burns ${n} NAND${c.d.length ? ` + ${c.d.length} LATCH` : ""} transistors + 0.0013 OKB`;
    $("#die").innerHTML = dieSVG(c.gates, c.nIn + c.d.length, c.nOut, 120) + `<span class="note">your circuit · ${n} NAND gates</span>`; $("#tape").disabled = !!miss || !!over; $("#tt").innerHTML = ttTable(lab, want, got); run.c = c;
  };
  src.addEventListener("input", run); run();
  $("#tape").onclick = async () => {
    const eth = window.ethereum; if (!eth) { $("#tx").textContent = "No wallet found. Open this page in a browser with an X Layer wallet (OKX Wallet, MetaMask)."; return; }
    try {
      const [from] = await eth.request({method: "eth_requestAccounts"});
      const data = chain.tapeoutData(hexOf(run.c.gates, run.c.d), run.c.nIn, run.c.nOut);
      const h = await eth.request({method: "eth_sendTransaction", params: [{from, to: PROCESSOR, data, value: "0x" + FEE_WEI.toString(16)}]});
      $("#tx").innerHTML = `Sent <span class="mono">${h.slice(0, 18)}…</span> — waiting…`;
      let rc = null; for (let k = 0; k < 200 && !rc; k++) { rc = await chain.rpc("eth_getTransactionReceipt", [h]); if (!rc) await new Promise(r => setTimeout(r, 1500)); }
      if (!rc) throw new Error("No receipt after 5 minutes — check the transaction in your wallet."); if (rc.status !== "0x1") throw new Error("Tape-out reverted on chain (not enough NAND transistor tokens or OKB?). Nothing was burned.");
      const mint = rc.logs.find(l => l.address.toLowerCase() === PROCESSOR && l.topics[0] === "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" && BigInt(l.topics[1]) === 0n);
      if (!mint) throw new Error("Taped out, but no circuit mint event in the receipt — open the transaction in an explorer."); // the ERC-721 mint names the new circuit id; count() could race other tape-outs
      const cid = Number(BigInt(mint.topics[3])), link = `#/verify?lab=${hash.match(/lab=([\w-]+)/)?.[1] || enc(lab)}&cid=${cid}`;
      $("#tx").innerHTML = `Taped out as circuit #${cid}. <a href="${link}">Open your verifiable result →</a>` + (lab.g ? ` <button id="sub2" class="btn ghost">Record grade on chain</button>` : "");
      if (lab.g) $("#sub2").onclick = async () => { const h2 = await eth.request({method: "eth_sendTransaction", params: [{from, to: lab.g, data: GSEL.submit + W(lab.lid) + W(cid)}]}); $("#tx").innerHTML += `<br>Grader transaction <span class="mono">${h2.slice(0, 18)}…</span> sent — the contract re-runs every row itself…`;
        let r2 = null; for (let k = 0; k < 200 && !r2; k++) { r2 = await chain.rpc("eth_getTransactionReceipt", [h2]); if (!r2) await new Promise(r => setTimeout(r, 1500)); }
        if (!r2) { $("#tx").innerHTML += " no receipt yet — check your wallet."; return; }
        const rec = r2.status === "0x1" ? await graderPassed(lab, from) : 0;
        $("#tx").innerHTML += r2.status !== "0x1" ? ` <b class="bad">refused by the grader</b>` : rec === cid ? ` <b class="ok">recorded: pass with circuit #${cid}</b>` : rec ? ` <b>graded — your first pass (#${rec}) stays on record</b>` : ` <b class="bad">graded: not a pass</b>`; };
    } catch (e) { $("#tx").textContent = e.message; }
  };
}

function newView() {
  view.innerHTML = `<p class="crumb">instructors / new lab</p><h2 class="pg">Publish a lab</h2><p class="note">Pick the reference: a circuit already taped out on X Layer (graded by on-chain eval), or a practice solution checked in the browser.</p>
  <div class="grid g2"><div class="card"><label>Title</label><input id="t" value="Lab 4 · 2-to-1 multiplexer"><label>What students build</label><input id="d" value="Output a when s = 0 and b when s = 1.">
  <label>Inputs</label><input id="i" value="s a b"><label>Outputs</label><input id="o" value="y"><label>Gate budget</label><input id="max" value="12">
  <label>Reference</label><div class="seg" role="radiogroup"><label><input type="radio" name="ref" value="chain"> On-chain circuit</label><label><input type="radio" name="ref" value="sol" checked> Practice solution</label></div>
  <div id="refChain" hidden><label>Circuit id on processor ${PROCESSOR.slice(0, 10)}…</label><input id="cid" placeholder="e.g. 16"></div>
  <div id="refSol"><label>Practice solution</label><textarea id="sol" style="min-height:110px">in s a b\nout y\ny = (~s & a) | (s & b)</textarea></div>
  <label>TapeLabGrader contract and lab number (optional — records passes on chain)</label><div class="row2"><input id="g" placeholder="0x… grader"><input id="lid" placeholder="lab #" style="max-width:90px"></div>
  <p><button id="mk" class="btn">Create lab link</button></p><div id="err" class="err"></div></div>
  <div><div class="card"><h3>What students will see</h3><div id="pv"></div></div><div class="card" style="margin-top:20px"><h3>Lab link</h3><p id="out" class="note">Students open this link. Give the gradebook link to TAs.</p></div></div></div>`;
  const pv = () => { const f = id => $("#" + id).value, ins = f("i").trim().split(/\s+/), outs = f("o").trim().split(/\s+/), chainRef = $("input[name=ref]:checked").value === "chain";
    $("#refChain").hidden = !chainRef; $("#refSol").hidden = chainRef;
    let tt = '<p class="note">Expected rows are read from the circuit with eval when the student opens the lab.</p>';
    if (!chainRef) try { const c = compile(f("sol")); if (c.ins.join() !== ins.join() || c.outs.join() !== outs.join()) throw new Error("solution ports differ from the lab ports"); tt = ttTable({i: ins, o: outs, s: c.state}, tableOfC(c), null); } catch (e) { tt = `<p class="err">${esc(e.message)}</p>`; }
    $("#pv").innerHTML = `<p class="pvT">${esc(f("t"))}</p><p class="note">${esc(f("d"))}</p><div class="spec"><span>inputs <b>${ins.map(esc).join(" ")}</b></span><span>outputs <b>${outs.map(esc).join(" ")}</b></span><span>gate budget <b>${esc(f("max")) || "—"}</b></span></div>${tt}`; };
  view.querySelectorAll("input,textarea").forEach(x => x.addEventListener("input", pv)); pv();
  $("#mk").onclick = async () => {
    const lab = {t: $("#t").value, d: $("#d").value, i: $("#i").value.trim().split(/\s+/), o: $("#o").value.trim().split(/\s+/), max: +$("#max").value || 0};
    try {
      if ($("input[name=ref]:checked").value === "chain") { if (!$("#cid").value.trim()) throw new Error("enter the reference circuit id"); lab.cid = +$("#cid").value; const inf = await chain.info(lab.cid); if (inf.nIn !== lab.i.length || inf.nOut !== lab.o.length) throw new Error(`circuit #${lab.cid} has ${inf.nIn} inputs / ${inf.nOut} outputs`); }
      else { const c = compile($("#sol").value); if (c.ins.join() !== lab.i.join() || c.outs.join() !== lab.o.join()) throw new Error("solution ports differ from the lab ports"); lab.practice = $("#sol").value; }
      if ($("#g").value.trim()) { if (lab.cid == null) throw new Error("the grader contract needs an on-chain reference circuit id"); lab.g = $("#g").value.trim(); lab.lid = +$("#lid").value || 0; }
      const k = enc(lab); $("#out").innerHTML = `<p><a class="btn" href="#/lab?lab=${k}">Open student page</a> <a class="btn ghost" href="#/grade?lab=${k}">Gradebook</a></p><p class="seal">${location.href.split("#")[0]}#/lab?lab=${k}</p>`;
    } catch (e) { $("#err").textContent = e.message; }
  };
}

async function gradeView(hash) {
  const lab = labFrom(hash), pre = (/cids=([\d,:\w-]+)/.exec(hash) || [])[1] || "";
  view.innerHTML = `<p class="crumb">gradebook / ${esc(lab.t.split(" · ")[0].toLowerCase())}</p><h2 class="pg">${esc(lab.t)}</h2><p class="note">Paste student circuit ids (name:id). Every grade is recomputed from the chain: the netlist is read with <code>netlist(id)</code> and every input row is run through <code>eval</code>.</p>
  <div class="card"><textarea id="ids" style="min-height:90px" placeholder="ana:17&#10;ben:18"></textarea><p><button id="go" class="btn">Grade</button> <button id="csv" class="btn ghost" disabled>Export CSV</button></p><div id="err" class="err"></div><div id="res"></div></div>`;
  $("#ids").value = pre.split(",").filter(Boolean).join("\n");
  let rows = [];
  $("#go").onclick = async () => {
    const subs = $("#ids").value.split("\n").map(l => l.trim()).filter(Boolean).map(l => { const [who, id] = l.includes(":") ? l.split(":") : [l, l]; return {who: who.trim(), cid: +id}; });
    $("#res").innerHTML = '<p class="note">Reading the chain…</p>'; rows = [];
    try {
      for (const s of subs) s.gates = parseHex(await chain.netlist(s.cid));
      // The answer key's netlist is public on chain, so it joins the structure comparison: a copy of the key is flagged like a copy of a classmate.
      const pool = lab.cid != null ? [...subs, {who: "answer key", cid: lab.cid, gates: parseHex(await chain.netlist(lab.cid))}] : subs;
      for (const s of subs) rows.push({...s, g: await grade({nIn: lab.i.length, nOut: lab.o.length, nL: nLof(lab), maxGates: lab.max, ref: labRef(lab)}, s, chain, pool)});
      // Gate golf: passing designs ranked by gates (each gate burns one NAND transistor token). Copies of the key don't rank.
      // With a grader contract, show who owns each circuit and whether the contract recorded it as that owner's pass.
      if (lab.g) for (const r of rows) { r.owner = await chain.owner(r.cid); r.rec = (await graderPassed(lab, r.owner)) === r.cid; }
      const key = pool.find(x => x.who === "answer key"), keyCopy = r => !!key && similarity(r.gates, lab.i.length + nLof(lab), key.gates, lab.i.length + nLof(lab)) === 1;
      const golf = rows.filter(r => r.g.correct && r.g.withinLimit && !keyCopy(r)).map(r => r.g.gates).sort((x, y) => x - y);
      rows.forEach(r => { r.rank = golf.includes(r.g.gates) && r.g.correct && r.g.withinLimit && !keyCopy(r) ? golf.indexOf(r.g.gates) + 1 : null; });
      $("#res").innerHTML = `<table class="book"><tr><th>Student</th><th>Circuit</th><th>Result</th><th>Gates</th><th>Gate golf</th>${lab.g ? "<th>Grader record</th>" : ""}<th>Integrity</th></tr>${rows.map(r => `<tr><td>${esc(r.who)}</td><td class="mono">#${r.cid}</td>
      <td>${r.g.correct ? '<span class="pill ok">correct</span>' : `<span class="pill bad">${r.g.wrongCount}/${r.g.rows} wrong</span>`}</td>
      <td>${r.g.gates}${r.g.withinLimit ? "" : ' <span class="pill bad">over budget</span>'}</td>
      <td>${r.rank ? (r.rank === 1 ? '<span class="pill ok">#1</span>' : "#" + r.rank) : '<span class="note">not ranked</span>'}</td>${lab.g ? `<td>${r.rec ? '<span class="pill ok">recorded</span>' : '<span class="note">not recorded</span>'} <span class="mono note">${r.owner.slice(0, 8)}…</span></td>` : ""}
      <td>${keyCopy(r) ? '<span class="pill warn">100% = answer key</span>' : r.g.closest ? `${(100 * r.g.closest.s).toFixed(0)}% like ${esc(r.g.closest.who)} ${r.g.flag ? '<span class="pill warn">review</span>' : ""}` : '<span class="note">no match</span>'}</td></tr>`).join("")}</table>`;
      $("#csv").disabled = false;
    } catch (e) { $("#err").textContent = e.message; $("#res").innerHTML = ""; }
  };
  $("#csv").onclick = () => { const t = "student,circuit,correct,wrong_rows,gates,within_budget,golf_rank,closest,similarity\n" + rows.map(r => [r.who, r.cid, r.g.correct, r.g.wrongCount, r.g.gates, r.g.withinLimit, r.rank || "", r.g.closest?.who || "", r.g.closest?.s.toFixed(2) || ""].join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([t], {type: "text/csv"})); a.download = "tapelab-grades.csv"; a.click(); };
  if (pre) $("#go").click();
}

const hexRow = (k, v) => `<dt>${k}</dt><dd><span class="mono" title="${esc(v)}">${esc(v.slice(0, 10))}…${esc(v.slice(-6))}</span> <button class="cp" data-v="${esc(v)}">copy</button></dd>`;
async function verifyView(hash) {
  const lab = labFrom(hash), cid = +((/cid=(\d+)/.exec(hash) || [])[1]);
  view.innerHTML = `<div class="cred"><p class="crumb">verifiable lab result</p><h2 class="pg">${esc(lab.t)}</h2><div class="card" id="c"><p class="note">Re-checking circuit #${cid} on X Layer…</p></div></div>`;
  try {
    let onc = null; if (lab.g) { onc = await graderLab(lab); if (onc.refId !== lab.cid || onc.maxGates !== (lab.max || 0) || onc.nIn !== lab.i.length || onc.nOut !== lab.o.length) throw new Error(`This link does not match lab ${lab.lid} on grader ${lab.g}: the contract says reference #${onc.refId}, budget ${onc.maxGates}. The link was edited.`);
      $("h2").textContent = onc.title; }
    const owner = await chain.owner(cid), gates = parseHex(await chain.netlist(cid)), blk = parseInt(await chain.rpc("eth_blockNumber", []), 16);
    const g = await grade({nIn: lab.i.length, nOut: lab.o.length, nL: nLof(lab), maxGates: lab.max, ref: labRef(lab)}, {cid, gates}, chain);
    $("#c").innerHTML = `<div class="credTop"><div>${dieSVG(gates, lab.i.length + nLof(lab), lab.o.length, 200)}</div><div><div class="verdict big ${g.correct ? "ok" : "bad"}">${g.correct ? "✓ Passed" : "✗ Not passed"}</div><p class="vsub">${g.gates} gates${lab.max ? " of a " + lab.max + "-gate budget" : ""} · checked at block ${blk.toLocaleString("en")}</p>
    <p class="note">This page has no database. It just ran all ${g.rows} ${nLof(lab) ? "(latch state, input) rows, one clock each, through circuit #" + cid + " with the processor's read-only step" : "input rows through circuit #" + cid + " with the processor's read-only eval"} and compared them with the lab reference. Anyone — a recruiter, another school — gets the same answer.</p>
    ${onc ? `<p class="note">Lab spec read from the grader contract (title, reference #${onc.refId}, budget), set by instructor <span class="mono">${onc.instructor.slice(0, 10)}…</span>.</p>` : `<p class="note"><span class="pill warn">unverified lab spec</span> No grader contract: the reference and budget come from this link, so this shows the circuit works — not who set the lab.</p>`}</div></div>
    ${lab.g ? await (async () => { const c2 = await graderCheck(lab, cid), rec = await graderPassed(lab, owner);
      return `<p><span class="pill ${c2.pass ? "ok" : "bad"}">grader contract: ${c2.pass ? "pass" : "fail"}</span><span class="pill ${rec === cid ? "ok" : "warn"}">${rec === cid ? "recorded on chain for this owner" : "not recorded yet"}</span></p>`; })() : ""}
    <dl class="facts"><dt>circuit</dt><dd class="mono">#${cid}</dd>${hexRow("owner", owner)}${hexRow("processor", PROCESSOR)}${lab.g ? hexRow("grader", lab.g) + `<dt>lab</dt><dd class="mono">${lab.lid}</dd>` : ""}<dt>block</dt><dd class="mono">${blk}</dd></dl>
    <details class="note"><summary>How to re-check this yourself</summary><p>Call <code>netlist(${cid})</code> and <code>${nLof(lab) ? "step" : "eval"}</code> on the processor above over any X Layer RPC (this page used <span class="mono">${esc(RPC)}</span>).</p></details>`;
    view.querySelectorAll("button.cp").forEach(b => b.onclick = () => navigator.clipboard?.writeText(b.dataset.v));
  } catch (e) { $("#c").innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

function homeView() {
  view.innerHTML = `<section class="heroGrid"><div><h1>Logic labs that grade themselves on-chain.</h1>
  <p class="lede">Use any circuit on X Layer as the answer key. Your students tape out their own designs, and TapeLab grades each one by running it on the processor — not a script on a TA's laptop. You get a class gradebook with copy flags; they get a result link anyone can re-check for free.</p>
  <p><a class="btn" href="#/new">Publish a lab</a> <a class="btn ghost" href="#/lab">Try lab 3 as a student</a></p></div>
  <figure class="hero"><div id="heroDie"></div><figcaption class="note">A 9-gate full adder as it sits on the processor — one square per NAND transistor burned at tape-out. Orange squares drive the outputs.</figcaption></figure></section>
  <ol class="flow">
  <li><span class="step">01 · instructor publishes</span><code class="art">reference = circuit #14 · budget 16</code><p>Point at a circuit already on X Layer (or a practice solution) and set a gate budget. The gradebook flags copied structures — including copies of the key.</p><a href="#/new">Publish a lab →</a></li>
  <li><span class="step">02 · student builds</span><code class="art">cout = n1 ~&amp; n2</code><table class="tt mini"><tr><td>1</td><td>1</td><td>0</td><td class="sep">0</td><td>1</td><td class="exp sep">0</td><td class="exp">1</td></tr></table><p>Write gates or latches, watch every row of the truth table turn right, then tape out. Fewer gates, fewer transistors burned.</p><a href="#/lab">Try lab 3 →</a></li>
  <li><span class="step">03 · anyone verifies</span><code class="art">✓ Passed · circuit #15 · block 76,870,970</code><p>The result link re-runs the circuit through the processor's read-only eval. No login, no gas, no trust in TapeLab.</p></li></ol>`;
  const fa = compile("in a b cin\nout sum cout\nn1 = a ~& b\nx = (a ~& n1) ~& (b ~& n1)\nn2 = x ~& cin\nsum = (x ~& n2) ~& (cin ~& n2)\ncout = n1 ~& n2");
  $("#heroDie").innerHTML = dieSVG(fa.gates, 3, 2, 260);
}

const route = () => { const h = location.hash || "#/"; window.scrollTo(0, 0);
  const show = e => { view.innerHTML = `<h3>TapeLab</h3><h2>This lab link is broken</h2><p class="err">${esc(e.message)}</p><p><a class="btn" href="#/">Home</a></p>`; };
  try { const r = h.startsWith("#/lab") ? labView(h) : h.startsWith("#/new") ? newView() : h.startsWith("#/grade") ? gradeView(h) : h.startsWith("#/verify") ? verifyView(h) : homeView(); if (r && r.catch) r.catch(show); } catch (e) { show(e); } };
addEventListener("hashchange", route); route();
