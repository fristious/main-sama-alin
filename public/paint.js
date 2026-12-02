// Lukis Bersama: menggambar goresan di kanvas, dipakai TV (bingkai tiap pemain) dan HP (kanvas sendiri).
// Goresan = { c: indeks warna, w: indeks ukuran, p: [x, y, x, y, ...] } dengan x, y 0..1 (relatif ke kanvas 4:3).
(() => {
  const COLORS = ["#2b2140", "#ff5d73", "#ff9f43", "#ffd43b", "#4fbf73", "#4fb3ff", "#9a6bff", "#8a5a32", "#ffffff"];
  const SIZES = [0.012, 0.028, 0.06]; // tebal garis, bagian dari lebar kanvas
  window.Paint = {
    COLORS,
    SIZES,
    /**
     * Gambar potongan goresan; `prev` = titik terakhir potongan sebelumnya (supaya tersambung), null = goresan baru.
     * Hasil: titik terakhir (untuk potongan berikutnya).
     * @param {CanvasRenderingContext2D} ctx @param {number} c @param {number} w @param {number[]} p
     * @param {[number, number] | null} prev @returns {[number, number]}
     */
    seg(ctx, c, w, p, prev) {
      const W = ctx.canvas.width;
      const H = ctx.canvas.height;
      ctx.strokeStyle = COLORS[c] ?? COLORS[0];
      ctx.lineWidth = (SIZES[w] ?? SIZES[1]) * W;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      if (!prev && p.length === 2) {
        // satu titik saja (ketukan): lingkaran penuh (garis nol panjang tidak tergambar)
        ctx.fillStyle = ctx.strokeStyle;
        ctx.arc(p[0] * W, p[1] * H, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        return [p[0], p[1]];
      }
      if (prev) ctx.moveTo(prev[0] * W, prev[1] * H);
      else ctx.moveTo(p[0] * W, p[1] * H);
      for (let i = prev ? 0 : 2; i < p.length; i += 2) ctx.lineTo(p[i] * W, p[i + 1] * H);
      ctx.stroke();
      return [p[p.length - 2], p[p.length - 1]];
    },
    /** Bersihkan kanvas (putih) lalu gambar ulang semua goresan. */
    redraw(ctx, strokes) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      for (const s of strokes || []) if (s.p.length >= 2) Paint.seg(ctx, s.c, s.w, s.p, null);
    },
  };
})();
