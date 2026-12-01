// A die-shot style picture of a netlist: one square per NAND, shade = logic depth, outputs in signal orange, pins around the edge.
export function dieSVG(gates, nIn, nOut, size = 220) {
  const n = gates.length, cols = Math.max(3, Math.ceil(Math.sqrt(n))), rows = Math.max(3, Math.ceil(n / cols));
  const pad = 26, cell = (size - 2 * pad) / Math.max(cols, rows), depth = [0, 0, ...Array(nIn).fill(0)];
  gates.forEach((g, i) => { depth[2 + nIn + i] = 1 + Math.max(depth[g.a], depth[g.b]); });
  const maxD = Math.max(1, ...depth), w = pad * 2 + cols * cell, h = pad * 2 + rows * cell;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${n} NAND gates" class="die">`;
  s += `<rect x="6" y="6" width="${w - 12}" height="${h - 12}" rx="6" fill="#0f1830"/>`;
  for (let k = 0; k < nIn; k++) { const y = pad + (k + 0.5) * (rows * cell) / nIn; s += `<rect x="0" y="${y - 3}" width="12" height="6" fill="#c9cfdb"/>`; }
  for (let k = 0; k < nOut; k++) { const y = pad + (k + 0.5) * (rows * cell) / nOut; s += `<rect x="${w - 12}" y="${y - 3}" width="12" height="6" fill="#e8590c"/>`; }
  gates.forEach((g, i) => { const c = i % cols, r = Math.floor(i / cols), d = depth[2 + nIn + i] / maxD, out = i >= n - nOut;
    const fill = out ? "#e8590c" : `hsl(222 ${10 + 8 * d}% ${32 + 40 * d}%)`;
    s += `<rect x="${pad + c * cell + 2}" y="${pad + r * cell + 2}" width="${cell - 4}" height="${cell - 4}" rx="2" fill="${fill}"><title>gate ${i} · depth ${depth[2 + nIn + i]}</title></rect>`; });
  return s + "</svg>";
}
