// Starter lab set (practice mode — expected table computed in the browser). Instructors replace `practice` with an on-chain `cid`.
export const LABS = [
  {t: "Lab 1 · Half adder", d: "Add two bits: sum and carry.", i: ["a", "b"], o: ["sum", "carry"], max: 6,
    practice: "in a b\nout sum carry\nsum = a ^ b\ncarry = a & b"},
  {t: "Lab 2 · 2-to-1 multiplexer", d: "y = a when s = 0, b when s = 1.", i: ["s", "a", "b"], o: ["y"], max: 8,
    practice: "in s a b\nout y\ny = (~s & a) | (s & b)"},
  {t: "Lab 3 · One-bit full adder", d: "Build sum and carry-out from three inputs. Fewer gates = fewer transistors burned at tape-out.", i: ["a", "b", "cin"], o: ["sum", "cout"], max: 14,
    practice: "in a b cin\nout sum cout\nt = a ^ b\nsum = t ^ cin\ncout = (a & b) | (t & cin)"},
  {t: "Lab 4 · 2-bit comparator", d: "Compare A = a1a0 with B = b1b0: gt, eq, lt (exactly one is 1).", i: ["a0", "a1", "b0", "b1"], o: ["gt", "eq", "lt"], max: 36,
    practice: "in a0 a1 b0 b1\nout gt eq lt\ne1 = ~(a1 ^ b1)\ne0 = ~(a0 ^ b0)\ngt = (a1 & ~b1) | (e1 & a0 & ~b0)\nlt = (~a1 & b1) | (e1 & ~a0 & b0)\neq = e1 & e0"},
  {t: "Lab 5 · 2-bit ripple adder", d: "S = A + B for 2-bit A and B, with carry out.", i: ["a0", "a1", "b0", "b1"], o: ["s0", "s1", "c"], max: 24,
    practice: "in a0 a1 b0 b1\nout s0 s1 c\nc0 = a0 & b0\ns0 = a0 ^ b0\nt = a1 ^ b1\ns1 = t ^ c0\nc = (a1 & b1) | (t & c0)"},
  {t: "Lab 6 · 2-bit counter with enable", d: "Sequential: count 0,1,2,3,0… one step per clock while en = 1, hold while en = 0. Outputs show the count now; latch q0 is bit 0, q1 bit 1.",
    i: ["en"], o: ["c0", "c1"], s: ["q0", "q1"], max: 16,
    practice: "in en\nout c0 c1\nq0 = latch(q0 ^ en)\nq1 = latch(q1 ^ (q0 & en))\nc0 = q0\nc1 = q1"},
];
