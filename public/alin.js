// Alin, maskot game: pose-pose dari lembar sprite (assets/alin/sprite-sheet.png, dipotong ke public/alin/*.webp).
// Pose: hero, idle, idle-blink, melambai, menunjuk, sorak, hadiah, hati, tersipu, kaca-pembesar, jempol, senang,
// tertawa, kagum, kaget-lucu, bingung, malu, sedih, menangis, cemberut, sit, crouch, jump-1..3, walk-1..4, run-1..4.
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const src = (pose) => `${BASE}alin/${pose}.webp`;
  window.alinSrc = src;
  /** HTML <img> satu pose Alin. */
  window.alinImg = (pose, cls = "") => `<img class="alin ${cls}" src="${src(pose)}" alt="" draggable="false" data-pose="${pose}">`;
  /** Ganti pose sebuah <img class="alin">, dengan animasi "muncul" kecil bila posenya berubah. */
  /** @param {HTMLImageElement} el @param {string} pose */
  window.setAlin = (el, pose) => {
    if (!el || el.dataset.pose === pose) return;
    el.dataset.pose = pose;
    el.src = src(pose);
    el.classList.remove("alin-pop");
    void el.offsetWidth;
    el.classList.add("alin-pop");
    el.addEventListener("animationend", () => el.classList.remove("alin-pop"), { once: true });
  };
  /** Muat dulu pose yang akan dipakai supaya pergantian tidak berkedip. */
  window.alinPreload = (poses) => poses.forEach((p) => (new Image().src = src(p)));
})();
