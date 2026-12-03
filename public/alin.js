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

  // Animasi pose untuk arena Phaser. Pose "idle" = Alin diam bernapas dan berkedip (alin/diam.webp, dari GIF latar hijau
  // assets/alin/diam-hijau.gif lewat tools/kunci_hijau.py: grid 6x5, 30 frame 147x300, 10 fps). Pose lain tetap gambar diam.
  // "joget": GIF latar hijau assets/alin/joget-hijau.gif -> alin/joget.webp (30 frame 162x300). 12,5 fps = satu putaran
  // tepat 4 ketukan lagu Joget Alin (100 BPM). Versi <img> beranimasi: alin/joget-anim.webp (tools/ani_webp.py).
  const ANIMS = {
    idle: { key: "alin-diam", file: "diam", fw: 147, fh: 300, frames: 30, fps: 10, random: true },
    joget: { key: "alin-joget", file: "joget", fw: 162, fh: 300, frames: 30, fps: 12.5 },
    // "melambai": melambai sambil tersenyum (assets/alin/melambai-hijau.gif -> alin/melambai-gerak.webp; <img>: alin/melambai-anim.webp,
    // dipakai di lobi TV). Belum dipakai arena; tambahkan "melambai" ke AlinAnim.preload(...) bila perlu.
    melambai: { key: "alin-melambai-gerak", file: "melambai-gerak", fw: 168, fh: 300, frames: 30, fps: 10 },
    // "senang" di arena = tepuk tangan gembira (assets/alin/tepuk-hijau.gif -> alin/tepuk-gerak.webp; <img>: alin/tepuk-anim.webp)
    senang: { key: "alin-tepuk-gerak", file: "tepuk-gerak", fw: 141, fh: 300, frames: 30, fps: 10 },
    // "kaget": kaget menutup mulut lalu terkikik (assets/alin/kaget-hijau.gif -> alin/kaget-gerak.webp;
    // <img>: alin/kaget-anim.webp diputar sekali lalu berhenti di frame terakhir). Belum dipakai arena.
    kaget: { key: "alin-kaget-gerak", file: "kaget-gerak", fw: 126, fh: 300, frames: 30, fps: 10 },
    // "sorak": melompat gembira, tangan ke atas (assets/alin/sorak-hijau.gif -> alin/sorak-gerak.webp; <img>: alin/sorak-anim.webp)
    sorak: { key: "alin-sorak-gerak", file: "sorak-gerak", fw: 164, fh: 300, frames: 30, fps: 10 },
    // "berpikir": telunjuk di dagu, melirik (assets/alin/berpikir-hijau.gif). Versi <img>: alin/berpikir-anim.webp (100 ms/frame).
    berpikir: { key: "alin-berpikir", file: "berpikir", fw: 134, fh: 300, frames: 30, fps: 10 },
  };
  window.AlinAnim = {
    /** Panggil di preload() adegan; poses = animasi yang dipakai arena itu (bawaan hanya "idle", ±400 KB per animasi). */
    preload(scene, poses = ["idle"]) {
      for (const p of poses) {
        const a = ANIMS[p];
        if (a && !scene.textures.exists(a.key)) scene.load.spritesheet(a.key, src(a.file), { frameWidth: a.fw, frameHeight: a.fh });
      }
    },
    /**
     * Pasang pose ke sprite Alin. true = pose beranimasi sudah diputar (skala diatur dari tinggi height);
     * false = tidak ada animasinya (animasi yang berjalan dihentikan; pemanggil memasang gambar diamnya sendiri).
     */
    pose(scene, sprite, pose, height) {
      sprite.alinPose = pose;
      const a = ANIMS[pose];
      if (!a || !sprite.play || !scene.textures.exists(a.key)) {
        if (sprite.anims?.isPlaying && ANIM_KEYS.has(sprite.anims.currentAnim?.key)) sprite.anims.stop();
        return false;
      }
      if (!scene.anims.exists(a.key)) scene.anims.create({ key: a.key, frames: scene.anims.generateFrameNumbers(a.key, { start: 0, end: a.frames - 1 }), frameRate: a.fps, repeat: -1 });
      if (sprite.anims.currentAnim?.key !== a.key || !sprite.anims.isPlaying) sprite.play({ key: a.key, startFrame: a.random ? Math.floor(Math.random() * a.frames) : 0 });
      sprite.setScale(height / a.fh);
      return true;
    },
  };
  const ANIM_KEYS = new Set(Object.values(ANIMS).map((a) => a.key));
})();
