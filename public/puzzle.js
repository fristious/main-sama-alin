// Puzzle Bersama: gambar pemandangan (dipakai TV dan HP). Tiap gambar = latar gradien + emoji/Alin di posisi persen
// (x, y = titik tengah, s = lebar dalam persen lebar gambar). Gambar berukuran 4:3; kepingan ke-i (baris demi baris)
// adalah potongan kolom i % cols, baris floor(i / cols), digambar dengan menggeser seluruh gambar di dalam kotak terpotong.
(() => {
  /** @typedef {[string, number, number, number]} Item [emoji atau "alin:pose", x, y, s] */
  /** @type {Record<string, {bg: string, items: Item[]}>} */
  const SCENES = {
    kebun: {
      bg: "linear-gradient(#8fd3ff 0%, #d9f2ff 58%, #8ed16f 58%, #6fbf55 100%)",
      items: [
        ["☀️", 12, 15, 16], ["☁️", 42, 12, 15], ["🐦", 64, 24, 8], ["☁️", 86, 14, 12], ["🌳", 27, 47, 26], ["🏠", 74, 48, 26],
        ["🦋", 51, 42, 8], ["🐶", 12, 72, 11], ["alin:melambai", 47, 74, 11], ["🌷", 30, 88, 8], ["🌷", 62, 90, 8], ["🌻", 88, 82, 12],
      ],
    },
    laut: {
      bg: "linear-gradient(#cfefff 0%, #cfefff 16%, #6fcaf5 16%, #2a7fc4 84%, #f2d89a 84%, #e8c77e 100%)",
      items: [
        ["☀️", 10, 8, 10], ["🚢", 66, 9, 18], ["🫧", 42, 26, 7], ["🐳", 28, 44, 26], ["🐟", 76, 36, 11], ["🫧", 90, 56, 6],
        ["🐟", 10, 66, 9], ["🐠", 60, 60, 12], ["🐢", 42, 76, 13], ["🦀", 18, 91, 11], ["🐚", 64, 92, 8], ["🐙", 86, 80, 15],
      ],
    },
    angkasa: {
      bg: "radial-gradient(circle at 70% 30%, #4a3a9a 0%, #241a5c 55%, #120c30 100%)",
      items: [
        ["⭐", 9, 12, 6], ["⭐", 44, 9, 5], ["🌙", 80, 18, 17], ["🌍", 14, 42, 16], ["⭐", 56, 34, 5], ["🚀", 36, 56, 20],
        ["⭐", 92, 48, 6], ["🪐", 70, 62, 22], ["⭐", 12, 84, 6], ["⭐", 50, 88, 5], ["👽", 88, 86, 12], ["alin:sorak", 28, 85, 9],
      ],
    },
    pesta: {
      bg: "linear-gradient(#ffe0f0 0%, #fff4d6 66%, #d39a68 66%, #b97c4b 100%)",
      items: [
        ["🎈", 9, 20, 12], ["🎈", 26, 30, 11], ["🎉", 50, 17, 14], ["🎈", 74, 33, 11], ["🎈", 91, 21, 12], ["alin:sorak", 50, 46, 11],
        ["🎁", 14, 79, 14], ["🧁", 33, 83, 9], ["🎂", 52, 74, 22], ["🧁", 71, 84, 9], ["🎁", 88, 79, 14],
      ],
    },
    peternakan: {
      bg: "linear-gradient(#a9ddff 0%, #e3f5ff 48%, #9bd572 48%, #79bf4f 100%)",
      items: [
        ["☁️", 46, 12, 13], ["☀️", 87, 13, 14], ["🏡", 19, 36, 22], ["🚜", 64, 40, 16], ["🐑", 46, 58, 14], ["🐮", 21, 70, 20],
        ["🐷", 80, 68, 15], ["🌾", 8, 91, 10], ["🐔", 58, 86, 11], ["🌾", 36, 92, 8], ["🌾", 93, 92, 10],
      ],
    },
    hutan: {
      bg: "linear-gradient(#d6f5c9 0%, #a6dd8d 60%, #6fb558 60%, #569c44 100%)",
      items: [
        ["🌴", 10, 40, 24], ["🦜", 34, 14, 10], ["🐵", 55, 28, 13], ["🦜", 78, 12, 9], ["🌴", 90, 40, 24], ["🦒", 52, 58, 20],
        ["🦁", 25, 72, 17], ["🐘", 77, 72, 21], ["🐍", 12, 92, 10], ["🌺", 40, 92, 8], ["🌺", 64, 93, 8],
      ],
    },
  };
  const BASE = location.pathname.replace(/[^/]*$/, "");

  function item([e, x, y, s]) {
    const style = `left:${x}%;top:${y}%;width:${s}%`;
    if (e.startsWith("alin:")) return `<img class="pz-it pz-alin" src="${BASE}alin/${e.slice(5)}.webp" style="${style}" alt="" draggable="false">`;
    return emo(e, "pz-it").replace("<img ", `<img style="${style}" `);
  }
  /** HTML seluruh gambar (mengisi kotak induknya). */
  function scene(id) {
    const sc = SCENES[id] ?? SCENES.kebun;
    return `<div class="pz-scene" style="background:${sc.bg}">${sc.items.map(item).join("")}</div>`;
  }
  /** HTML isi satu kepingan (gambar utuh digeser supaya hanya bagian ke-i yang kelihatan). */
  function piece(id, cols, rows, i) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    return `<div class="pz-cut" style="width:${cols * 100}%;height:${rows * 100}%;left:${-c * 100}%;top:${-r * 100}%">${scene(id)}</div>`;
  }
  window.Puzzle = { SCENES, scene, piece };
})();
