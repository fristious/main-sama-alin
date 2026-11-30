// Emoji sebagai gambar (Twemoji, CC-BY 4.0, public/emoji/) supaya berwarna dan sama di semua TV/HP,
// termasuk browser TV yang tidak punya font emoji berwarna.
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const code = (e) =>
    Array.from(e)
      .filter((c) => c !== "️")
      .map((c) => c.codePointAt(0).toString(16))
      .join("-");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  /** HTML <img> untuk satu emoji. */
  window.emo = (e, cls = "") => `<img class="emo ${cls}" src="${BASE}emoji/${code(e)}.svg" alt="${esc(e)}" draggable="false">`;
  /** Isi elemen dengan emoji (dan teks opsional sesudahnya). */
  window.setEmo = (el, e, text) => {
    el.innerHTML = emo(e) + (text ? ` ${esc(text)}` : "");
  };
  window.escHtml = esc;
  // Emoji statis di HTML: <span class="emoji">🐾</span> -> gambar
  const convert = () =>
    document.querySelectorAll("span.emoji, div.emoji").forEach((el) => {
      if (el.children.length || !el.textContent.trim()) return;
      el.innerHTML = emo(el.textContent.trim());
    });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", convert);
  else convert();
})();
