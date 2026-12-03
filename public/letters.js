// Tulis Huruf: bentuk huruf dan angka sebagai goresan (jalur SVG dalam kotak 100×100), dipakai TV dan HP.
// Urutan goresan = urutan menulis yang lazim diajarkan; titik awal tiap goresan diberi nomor.
(() => {
  /** @type {Record<string, string[]>} */
  const GLYPHS = {
    A: ["M22 90 L50 10 L78 90", "M33 60 L67 60"],
    B: ["M28 10 L28 90", "M28 10 L52 10 C78 10 78 48 52 48 L28 48", "M28 48 L56 48 C84 48 84 90 56 90 L28 90"],
    C: ["M76 24 C66 8 40 6 28 22 C16 38 16 62 28 78 C40 94 66 92 76 76"],
    D: ["M28 10 L28 90", "M28 10 L46 10 C86 10 86 90 46 90 L28 90"],
    E: ["M72 10 L28 10 L28 90 L72 90", "M28 50 L64 50"],
    F: ["M72 10 L28 10 L28 90", "M28 50 L64 50"],
    H: ["M26 10 L26 90", "M74 10 L74 90", "M26 50 L74 50"],
    I: ["M50 10 L50 90", "M34 10 L66 10", "M34 90 L66 90"],
    J: ["M64 10 L64 66 C64 94 30 96 26 72"],
    K: ["M30 10 L30 90", "M72 10 L30 56", "M44 42 L74 90"],
    L: ["M30 10 L30 90 L72 90"],
    M: ["M22 90 L22 10 L50 58 L78 10 L78 90"],
    N: ["M26 90 L26 10 L74 90 L74 10"],
    O: ["M50 10 C24 10 18 34 18 50 C18 66 24 90 50 90 C76 90 82 66 82 50 C82 34 76 10 50 10"],
    P: ["M30 10 L30 90", "M30 10 L54 10 C82 10 82 52 54 52 L30 52"],
    S: ["M74 22 C66 8 34 6 28 24 C22 44 74 46 74 70 C74 92 34 96 24 76"],
    T: ["M22 10 L78 10", "M50 10 L50 90"],
    U: ["M26 10 L26 62 C26 96 74 96 74 62 L74 10"],
    V: ["M22 10 L50 90 L78 10"],
    W: ["M14 10 L32 90 L50 32 L68 90 L86 10"],
    Z: ["M24 10 L76 10 L24 90 L76 90"],
    1: ["M36 26 L54 10 L54 90"],
    2: ["M26 28 C30 6 72 6 72 30 C72 50 40 62 26 90 L76 90"],
    3: ["M28 18 C40 4 72 8 70 30 C68 46 50 48 44 48 C56 48 76 52 74 72 C72 94 38 96 26 80"],
    4: ["M48 10 L22 64 L80 64", "M62 26 L62 90"],
    5: ["M68 10 L34 10 L30 46 C44 36 76 38 76 64 C76 92 38 96 26 80"],
    6: ["M70 16 C50 4 26 20 26 56 C26 84 44 92 52 92 C68 92 76 80 76 66 C76 50 64 42 52 42 C40 42 28 50 26 62"],
    7: ["M24 10 L76 10 L42 90"],
    8: ["M50 48 C30 46 28 10 50 10 C72 10 70 46 50 48 C24 50 24 90 50 90 C76 90 76 50 50 48"],
    9: ["M74 36 C74 22 64 12 50 12 C36 12 26 22 26 36 C26 50 38 58 50 58 C62 58 74 50 74 36 L74 60 C74 84 58 92 46 92 C36 92 30 88 28 84"],
    0: ["M50 10 C30 10 26 36 26 50 C26 64 30 90 50 90 C70 90 74 64 74 50 C74 36 70 10 50 10"],
  };
  const NS = "http://www.w3.org/2000/svg";
  // jalur tersembunyi untuk mengukur titik di sepanjang goresan
  let measure = null;
  function pathOf(d) {
    if (!measure) {
      measure = document.createElementNS(NS, "svg");
      measure.setAttribute("viewBox", "0 0 100 100");
      measure.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
      document.body.append(measure);
    }
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    measure.append(p);
    return p;
  }
  /** Titik nomor tiap goresan; titik yang menumpuk titik sebelumnya digeser maju di sepanjang goresannya. */
  function startDots(strokes) {
    /** @type {[number, number][]} */
    const dots = [];
    for (const d of strokes) {
      const p = pathOf(d);
      let t = 0;
      let q = p.getPointAtLength(0);
      while (dots.some(([x, y]) => Math.hypot(x - q.x, y - q.y) < 13) && t < p.getTotalLength() / 2) q = p.getPointAtLength((t += 2));
      dots.push([q.x, q.y]);
      p.remove();
    }
    return dots;
  }

  /**
   * SVG panduan: jalur tebal pudar, garis putus-putus di tengah, titik awal bernomor.
   * @param {string} ch @param {{ dots?: boolean }} [opt]
   */
  function svg(ch, opt = {}) {
    const strokes = GLYPHS[ch] ?? [];
    const road = strokes.map((d) => `<path class="lt-road" d="${d}"/>`).join("");
    const dash = strokes.map((d) => `<path class="lt-dash" d="${d}"/>`).join("");
    const dots =
      opt.dots === false
        ? ""
        : startDots(strokes)
            .map(([x, y], i) => {
              return `<g class="lt-start" data-i="${i}"><circle cx="${x}" cy="${y}" r="6"/><text x="${x}" y="${y + 2.6}">${i + 1}</text></g>`;
            })
            .join("");
    return `<svg class="lt-svg" viewBox="0 0 100 100" xmlns="${NS}">${road}${dash}${dots}</svg>`;
  }

  /**
   * Titik-titik contoh di sepanjang tiap goresan (satuan 0..100), untuk menilai seberapa tertutup.
   * @param {string} ch @param {number} step @returns {[number, number][][]}
   */
  function samples(ch, step = 2.5) {
    return (GLYPHS[ch] ?? []).map((d) => {
      const p = pathOf(d);
      const len = p.getTotalLength();
      /** @type {[number, number][]} */
      const pts = [];
      for (let t = 0; t <= len; t += step) {
        const q = p.getPointAtLength(t);
        pts.push([q.x, q.y]);
      }
      p.remove();
      return pts;
    });
  }

  /**
   * Gambar tinta (goresan [x, y, x, y, ...] dalam 0..1) ke kanvas persegi. Hasil: titik terakhir.
   * @param {CanvasRenderingContext2D} ctx @param {string} color @param {number[]} p @param {number[] | null} prev
   * @returns {[number, number]}
   */
  function ink(ctx, color, p, prev) {
    const W = ctx.canvas.width;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = W * 0.075;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    if (!prev && p.length === 2) {
      ctx.arc(p[0] * W, p[1] * W, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return [p[0], p[1]];
    }
    ctx.moveTo((prev ? prev[0] : p[0]) * W, (prev ? prev[1] : p[1]) * W);
    for (let i = prev ? 0 : 2; i < p.length; i += 2) ctx.lineTo(p[i] * W, p[i + 1] * W);
    ctx.stroke();
    return [p[p.length - 2], p[p.length - 1]];
  }

  window.Letters = { GLYPHS, svg, samples, ink };
})();
