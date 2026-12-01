# TapeLab — digital-logic labs graded on X Layer

TapeLab is a tool for instructors. Pick any circuit already taped out on a TapeOut processor as the answer key, set a gate budget, and share one lab link. Students design in the browser and tape out their own circuit; the class gradebook, copy flags and a result page anyone can re-check for free all come from the processor itself.
The grade is not a script on a TA's laptop: it comes from running the student's circuit through the processor's own read-only `eval` (or `step`, for circuits with latches) on every input row.

## What is in here

| Path | What it does |
| --- | --- |
| `index.html`, `app.js`, `style.css` | Static web app (no build step): student workspace, lab publishing, gradebook, verifiable result page |
| `lib/hdl.mjs` | The language students type (`sum = a ^ b ^ cin`, and `q = latch(q ^ en)` for state) compiled to TapeOut NAND/LATCH netlists, with dead-gate removal |
| `lib/net.mjs` | Netlist layout (7 bytes per NAND, 4 per LATCH), local simulator (one clock = `stepOne`), structure fingerprint for copy detection |
| `lib/chain.mjs` | Read-only client for a TapeOut processor: `circuitInfo`, `netlist`, `eval`, `step` (circuits with latches), `ownerOf`, tape-out calldata |
| `lib/grade.mjs` | Grades a design against a lab reference: wrong rows, gate budget, closest classmate |
| `lib/labs.mjs` | Six starter labs (half adder → 2-bit ripple adder → 2-bit counter with enable) |
| `contracts/src/TapeLabGrader.sol` | On-chain grader: `createLab`, free `check`, `submit` (owner-only, one circuit counts once) records passes |
| `test/` | `unit.mjs` (compiler + labs), `fork.mjs` (tape out and grade on an anvil fork of X Layer), `latch_fork.mjs` (sequential lab through `step`), `grader_fork.sh`, `shot.py` |

## Run it

```sh
python3 -m http.server 8000          # open http://localhost:8000
node test/unit.mjs                   # compiler and starter labs
anvil --fork-url https://rpc.xlayer.tech --port 8547 --chain-id 196 &
node test/fork.mjs                   # tapes out three circuits on the fork and grades them through eval
sh test/grader_fork.sh <ref> <good> <buggy>
```

Open the app against the fork with `?rpc=http://127.0.0.1:8547`.

## How grading works

1. A lab names a reference: a circuit already taped out on the processor (`cid`), or a practice solution checked in the browser.
2. The student's circuit is read back with `netlist(id)`; every input row goes through `eval(id, input)` for both circuits. Input bits are packed LSB-first.
3. Gate count comes from the netlist. Tape-out burns one NAND transistor token per gate, so the gate budget is a real cost, not a style rule.
4. `TapeLabGrader` does the same comparison inside a contract, so a pass can be recorded on chain without trusting TapeLab (combinational labs).
5. Sequential labs: `eval` refuses circuits with latches, so TapeLab uses the processor's read-only `step(id, state, input) -> (newState, output)`. The lab fixes the latch order (state bit 0, 1, …), and every (state, input) row is run for one clock — two designs agree on every clock, from any state, exactly when these tables agree.

## Processor used

TapeOut processor `0x9e2849c04a513fe64db07521cbe52d078d905c0e` on X Layer mainnet (chain 196).

## Limits we know about

- Everything on chain is public, including the reference netlist. The grader refuses a byte-for-byte copy of the reference, and the gradebook flags designs whose structure matches a classmate's or the reference; a determined student can still re-route a copied design. Treat the flag as a prompt for review, not a verdict.
- Combinational labs only for now (up to 10 inputs on chain, 12 in the browser). Sequential labs with LATCH state are next.
- Grading cost grows with 2^inputs × circuit size, because the grader runs the student's circuit through the processor's `eval` on every row (the reference truth table is stored once at `createLab`, so each row costs one eval, not two). Measured on a fork of X Layer mainnet (11/26): `check` on a 3-input, 4-gate circuit ≈ 0.23M gas; 7 inputs, 39 gates ≈ 13.1M gas; 9 inputs, 24 gates ≈ 36.0M gas. `check` is a free read; `submit` pays that gas once (at the ~0.02 gwei gas price seen on 11/26, 36M gas ≈ 0.0007 OKB). Keep on-chain labs to about 7 inputs; larger labs still grade free in the browser.
- The public RPC accepts JSON-RPC batches of at most 10 calls, so the app sends batches of 10, four at a time: grading a 7-input circuit (128 rows) takes about 2.5 seconds against mainnet (measured 11/26; 8.8 s with single calls).
