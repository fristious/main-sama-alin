// Balap Putri di TV: arena Phaser 1920x1080 dengan jalan pseudo-3D (gaya balap klasik): jalan pelangi menjauh ke
// cakrawala, berkelok, pohon permen di kiri-kanan, istana tampak kecil di kejauhan lalu membesar.
// Ringan untuk TV lemah: tanpa WebGL 3D sungguhan; jalan digambar sebagai potongan trapesium (±110 potongan/frame,
// satu objek Graphics), benda lain gambar 2D yang diskalakan menurut jarak.
// Tiap pemain punya kereta kencana yang melaju sendiri dan dibelokkan dengan setir HP (pesan "input" -1..1 = kecepatan
// belok). Ramah anak: tidak ada tabrakan antar kereta, tikungan hanya hiasan (tidak menyeret kereta), rintangan hanya
// memperlambat sebentar, yang tertinggal dipercepat, semua pasti sampai istana.
// Lapor ke tv.js lewat opts.onCatch(pid, pts), onBump(pid), onFinish(pid, place), onAllDone(), onReady().
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const W = 1920;
  const H = 1080;
  const TRACK = 34000; // panjang jalan (±63 dtk pada kecepatan dasar)
  const BASE_SPEED = 540; // satuan jarak/dtk
  const STEER_SPEED = 1.8; // lebar-setengah-jalan/dtk saat setir penuh
  const MAX_GAP = 720; // jarak terjauh pemain terakhir di belakang yang terdepan
  const LX_MAX = 0.86; // batas kiri-kanan kereta (1 = tepi jalan)

  // ---- proyeksi pseudo-3D ----
  const SEG = 100; // panjang satu potongan jalan
  const DRAW = 110; // jumlah potongan yang digambar (jarak pandang)
  const ROAD_HALF = 1000; // setengah lebar jalan (satuan dunia)
  const CAM_H = 1260; // tinggi kamera
  const CAM_DEPTH = 0.84; // 1/tan(sudut pandang/2)
  const HZ = 400; // garis cakrawala di layar
  const NEAR = 60;
  const Z_TRAIL = 980; // jarak kamera ke kereta paling belakang (kereta itu tampil dekat tepi bawah layar)
  const SEG_FROM = -2500; // jalan dimulai sebelum garis start (kamera di belakang)
  const CASTLE_D = TRACK + 950; // gerbang istana; kereta berhenti di TRACK+290
  const CAR_WORLD = 300; // lebar kereta (satuan dunia)
  const CAR_TEX_W = 220;

  // ---- Ganti gambar dengan sprite: isi path (relatif ke public/), mis. "race/kereta.webp". null = digambar kode. ----
  // kereta: tampak BELAKANG (kamera di belakang kereta), ±440x440, alas roda di tepi bawah gambar, warna dasar putih/terang
  //   (diberi warna pemain lewat tint). putri: kepala/badan putri yang duduk di kereta (±200x200); bila diisi, hewan pemain
  //   tampil kecil di sampingnya. istana: gerbang istana tampak depan (±1200x700). latar: langit + bukit di belakang
  //   cakrawala, 1920x400 (tepi bawah = cakrawala).
  const SPRITES = { kereta: "race/kereta-", putri: null, istana: null, latar: null };
  // Kereta kencana beranimasi (GIF latar hijau assets/race/kereta-b-hijau.gif -> tools/kereta_video.py + kereta_b.py):
  // satu lembar per warna race/kereta-<warna>.webp, grid 6x5 = 30 frame 176x240 (kuda berlari, roda berputar), putri & kuda
  // sudah di gambar (tanpa tint). Warna diurutkan per pemain, lalu mengulang (pemain 7-8); hanya warna yang dipakai diunduh.
  // Kecepatan animasi mengikuti laju kereta.
  const KERETA = { fw: 176, fh: 240, frames: 30, colors: ["biru", "kuning", "hijau", "ungu", "oranye", "merah"], fps: 10 };
  const keretaKey = (i) => `sp-kereta-${KERETA.colors[i % KERETA.colors.length]}`;

  const ITEM = {
    star: { emoji: "⭐", pts: 1, size: 175 },
    heart: { emoji: "💖", pts: 1, size: 175 },
    crown: { emoji: "👑", pts: 3, size: 230 },
  };
  const OBS = { mud: { w: 420, flat: true }, bush: { w: 380, flat: false } };
  // pemandangan tepi jalan: [tekstur, lebar dunia]
  /** @type {[string, number][]} */
  const SCENERY = [["tree", 760], ["tree", 760], ["lolly", 300], ["shrub", 460], ["mush", 420], ["tree2", 640]];
  const MEDALS = ["🥇", "🥈", "🥉", "🏅"];
  const RAINBOW = [0xff6b6b, 0xffa94d, 0xffe066, 0x69db7c, 0x4dabf7, 0x9775fa];
  const SKY_HAZE = 0xf3e6ff; // warna kabut di kejauhan
  // Siklus lari 30 frame gaya 3D (assets/alin/run-hijau.gif -> alin/lari-3d.webp, tools/kunci_hijau.py), grid 6x5
  const RUN_FW = 163;
  const RUN_FH = 300;
  const RUN_FRAMES = 30;
  const DOT_PX = 64; // ukuran tekstur titik percikan
  const code = (e) => Array.from(e).filter((c) => c !== "️").map((c) => c.codePointAt(0).toString(16)).join("-");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  // campur dua warna 0xRRGGBB
  const mix = (c1, c2, t) => {
    const r = lerp((c1 >> 16) & 255, (c2 >> 16) & 255, t);
    const g = lerp((c1 >> 8) & 255, (c2 >> 8) & 255, t);
    const b = lerp(c1 & 255, c2 & 255, t);
    return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
  };

  /**
   * Tekstur langit bergradasi + matahari, digambar sekali dengan Canvas 2D. (Graphics.generateTexture tidak bisa
   * menggambar fillGradientStyle: gradasinya hilang.) Warna "#rrggbb"; sun = [x, y, jari-jari halo, jari-jari matahari].
   */
  function skyTexture(scene, key, w, h, top, bottom, [sx, sy, halo, sun], haloAlpha) {
    if (scene.textures.exists(key)) return;
    const tex = scene.textures.createCanvas(key, w, h);
    const ctx = tex.getContext();
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = `rgba(255, 243, 184, ${haloAlpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, halo, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe27a";
    ctx.beginPath();
    ctx.arc(sx, sy, sun, 0, Math.PI * 2);
    ctx.fill();
    tex.refresh();
  }

  function loadPhaser() {
    if (window.Phaser) return Promise.resolve();
    if (!window.__phaserLoading) {
      window.__phaserLoading = new Promise((ok, fail) => {
        const s = document.createElement("script");
        s.src = `${BASE}vendor/phaser-4.2.1.min.js`;
        s.onload = ok;
        s.onerror = fail;
        document.head.append(s);
      });
    }
    return window.__phaserLoading;
  }

  // ---------- bentuk jalan (tikungan) ----------
  function buildSegments() {
    const segs = [];
    const add = (n, curve) => {
      for (let i = 0; i < n; i++) segs.push({ curve, i: segs.length, frame: -1, s1: null, s2: null });
    };
    // masuk-tahan-keluar tikungan dengan perubahan halus
    const bend = (enter, hold, leave, curve) => {
      for (let i = 0; i < enter; i++) add(1, curve * ((i + 1) / enter) ** 2);
      add(hold, curve);
      for (let i = 0; i < leave; i++) add(1, curve * (1 - (i + 1) / leave) ** 2);
    };
    const total = Math.ceil((CASTLE_D + DRAW * SEG + 2000 - SEG_FROM) / SEG);
    add(Math.ceil((0 - SEG_FROM) / SEG) + 18, 0); // lurus di start
    // pola tikungan lembut, diulang sampai mendekati istana
    const plan = [[12, 22, 12, 2.2], [0, 14, 0, 0], [12, 20, 12, -2.6], [0, 8, 0, 0], [10, 16, 10, 1.6], [10, 16, 10, -1.6], [0, 16, 0, 0], [14, 26, 14, 3], [0, 10, 0, 0], [12, 24, 12, -2.2]];
    const lastBend = Math.ceil((TRACK - 2500 - SEG_FROM) / SEG);
    for (let k = 0; segs.length < lastBend; k++) {
      const [e, h, l, c] = plan[k % plan.length];
      if (c === 0) add(h, 0);
      else bend(e, h, l, c);
    }
    add(Math.max(0, total - segs.length), 0); // lurus menuju istana
    return segs;
  }

  let game = null;
  let scene = null;
  let mounting = null;
  let pendingStart = false;
  let opts = {};
  let players = [];
  const steer = new Map(); // pid -> -1..1

  function makeScene() {
    return class RaceScene extends Phaser.Scene {
      constructor() {
        super("race");
      }

      preload() {
        const emojis = [...Object.values(ITEM).map((i) => i.emoji), ...MEDALS, "🏰", "✨", "👑"];
        for (const e of emojis) this.load.svg(`e-${code(e)}`, `${BASE}emoji/${code(e)}.svg`, { width: 160, height: 160 });
        for (const p of players) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 110, height: 110 });
        for (const pose of ["idle", "jump-3", "sorak"]) this.load.image(`alin-${pose}`, `${BASE}alin/${pose}.webp`);
        this.load.spritesheet("alin-run", `${BASE}alin/lari-3d.webp`, { frameWidth: RUN_FW, frameHeight: RUN_FH });
        AlinAnim.preload(this, ["idle", "sorak"]);
        for (const [k, path] of Object.entries(SPRITES)) {
          if (!path) continue;
          if (k === "kereta") players.forEach((_, i) => this.loadKereta(i));
          else this.load.image(`sp-${k}`, `${BASE}${path}`);
        }
      }

      create() {
        /** @type {Record<string, (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[]>} objek pakai ulang (take/release) */
        this.pools = {};
        scene = this;
        this.running = false;
        this.camD = -Z_TRAIL;
        this.frameN = 0;
        this.bgShift = 0;
        this.segs = buildSegments();
        this.makeTextures();
        // latar: langit tetap, bukit jauh & dekat bergeser saat menikung (paralaks)
        if (SPRITES.latar) this.add.image(0, HZ, "sp-latar").setOrigin(0, 1).setDisplaySize(W, HZ + 2).setDepth(0);
        else {
          this.add.image(0, 0, "sky").setOrigin(0, 0).setDepth(0);
          this.farHills = this.add.tileSprite(0, HZ + 2, W, 220, "hills-far").setOrigin(0, 1).setDepth(1);
          this.nearHills = this.add.tileSprite(0, HZ + 2, W, 150, "hills-near").setOrigin(0, 1).setDepth(1);
          this.clouds = [0, 1, 2, 3].map((i) => {
            const c = this.add.image(200 + i * 520, 90 + (i % 2) * 80, "cloud").setDepth(1).setScale(0.7 + (i % 3) * 0.2);
            c.bx = c.x;
            return c;
          });
        }
        this.road = this.add.graphics().setDepth(2);
        this.castle = this.add.image(0, 0, SPRITES.istana ? "sp-istana" : "castle").setOrigin(0.5, 1).setVisible(false);
        this.makeScenery();
        this.items = [];
        this.cars = new Map();
        this.makeAlin();
        this.makeMinimap();
        this.syncPlayers();
        this.layout();
        if (pendingStart) {
          pendingStart = false;
          this.begin();
        }
        opts.onReady?.();
      }

      // ---------- gambar buatan kode (bisa diganti lewat SPRITES) ----------
      makeTextures() {
        // titik percikan putih (diwarnai tint saat dipakai)
        if (!this.textures.exists("dot")) {
          const d = this.make.graphics({}, false);
          d.fillStyle(0xffffff, 1).fillCircle(DOT_PX / 2, DOT_PX / 2, DOT_PX / 2 - 1);
          d.generateTexture("dot", DOT_PX, DOT_PX);
          d.destroy();
        }
        const g = this.make.graphics({}, false);
        const tex = (key, w, h, draw) => {
          if (this.textures.exists(key)) return;
          draw();
          g.generateTexture(key, w, h);
          g.clear();
        };
        skyTexture(this, "sky", W, HZ + 4, "#8fd3ff", "#ffe3f3", [1500, 120, 120, 78], 0.45);
        tex("cloud", 300, 120, () => {
          g.fillStyle(0xffffff, 0.95).fillEllipse(150, 70, 240, 80).fillEllipse(90, 62, 140, 80).fillEllipse(205, 58, 150, 86);
        });
        // bukit jauh (ungu muda, ada siluet menara) dan bukit dekat (hijau); ubin selebar layar yang bisa diulang
        tex("hills-far", W, 220, () => {
          g.fillStyle(0xd7c4f7, 1);
          for (let x = -200; x < W + 200; x += 380) g.fillEllipse(x + 190, 220, 520, 300);
          for (const x of [520, 1380]) {
            g.fillRect(x - 18, 70, 36, 150).fillTriangle(x - 30, 72, x + 30, 72, x, 20);
            g.fillRect(x + 30, 110, 28, 110).fillTriangle(x + 22, 112, x + 66, 112, x + 44, 72);
          }
        });
        tex("hills-near", W, 150, () => {
          g.fillStyle(0xa6dd82, 1);
          for (let x = -100; x < W + 200; x += 300) g.fillEllipse(x + 150, 150, 460, 190);
          g.fillStyle(0x97d473, 1);
          for (let x = 50; x < W + 200; x += 420) g.fillEllipse(x, 150, 360, 120);
        });
        // pohon permen kapas
        tex("tree", 300, 380, () => {
          g.fillStyle(0x000000, 0.12).fillEllipse(150, 368, 190, 26);
          g.fillStyle(0xb07b4f, 1).fillRect(136, 210, 28, 160);
          g.fillStyle(0xff9fd0, 1).fillCircle(150, 150, 110);
          g.fillStyle(0xffb8dc, 1).fillCircle(105, 120, 62).fillCircle(200, 130, 58);
          g.fillStyle(0xffd6ec, 1).fillCircle(120, 95, 30);
        });
        tex("tree2", 280, 380, () => {
          g.fillStyle(0x000000, 0.12).fillEllipse(140, 368, 170, 24);
          g.fillStyle(0x9c6a48, 1).fillRect(127, 230, 26, 140);
          g.fillStyle(0x5cb852, 1).fillCircle(140, 170, 105);
          g.fillStyle(0x6fcf63, 1).fillCircle(100, 140, 55).fillCircle(185, 150, 55);
          for (const [x, y] of [[90, 190], [170, 110], [200, 210], [130, 230], [110, 120]]) g.fillStyle(0xff6b6b, 1).fillCircle(x, y, 13);
        });
        tex("lolly", 160, 380, () => {
          g.fillStyle(0x000000, 0.1).fillEllipse(80, 372, 70, 14);
          g.fillStyle(0xffffff, 1).fillRect(74, 140, 12, 232);
          RAINBOW.forEach((c, i) => g.fillStyle(c, 1).fillCircle(80, 80, 76 - i * 12));
          g.fillStyle(0xffffff, 0.35).fillCircle(56, 56, 16);
        });
        tex("shrub", 240, 150, () => {
          g.fillStyle(0x000000, 0.12).fillEllipse(120, 140, 220, 22);
          g.fillStyle(0x4fae4a, 1).fillCircle(70, 90, 56).fillCircle(170, 90, 56).fillCircle(120, 62, 60);
          for (const [x, y] of [[64, 72], [118, 34], [170, 70], [100, 100], [150, 110], [196, 104]]) g.fillStyle(0xff8fc4, 1).fillCircle(x, y, 12).fillStyle(0xfff27a, 1).fillCircle(x, y, 5);
        });
        tex("mush", 220, 230, () => {
          g.fillStyle(0x000000, 0.12).fillEllipse(110, 222, 160, 18);
          g.fillStyle(0xfff6e9, 1).fillRoundedRect(76, 110, 68, 112, 24);
          g.fillStyle(0x6e5aa8, 1).fillRoundedRect(96, 160, 28, 50, 14);
          g.fillStyle(0xff6b6b, 1).fillEllipse(110, 100, 220, 150);
          g.fillStyle(0xffffff, 1).fillCircle(70, 80, 14).fillCircle(130, 52, 16).fillCircle(160, 100, 12).fillCircle(104, 108, 10);
        });
        tex("castle", 1200, 700, () => {
          const cw = 1200;
          const ch = 700;
          const wall = 0xffc2de;
          const dark = 0xf59ac4;
          const roof = 0xa685ff;
          const towers = [[110, 170, 560], [cw - 110, 170, 560], [360, 150, 470], [cw - 360, 150, 470], [cw / 2, 220, 660]];
          for (const [x, w, h] of towers) {
            g.fillStyle(wall, 1).fillRect(x - w / 2, ch - h, w, h);
            g.fillStyle(dark, 1).fillRect(x - w / 2, ch - h, 18, h);
            g.fillStyle(roof, 1).fillTriangle(x - w / 2 - 22, ch - h, x + w / 2 + 22, ch - h, x, ch - h - w * 0.95);
            g.fillStyle(0xffe066, 1).fillCircle(x, ch - h - w * 0.95, 12);
            g.fillStyle(0x6e5aa8, 1).fillRoundedRect(x - 22, ch - h + 70, 44, 64, { tl: 22, tr: 22, bl: 4, br: 4 });
          }
          g.fillStyle(wall, 1).fillRect(110, ch - 300, cw - 220, 300);
          for (let x = 110; x < cw - 110; x += 70) g.fillStyle(wall, 1).fillRect(x, ch - 340, 40, 40);
          g.fillStyle(0x6e5aa8, 1).fillRoundedRect(cw / 2 - 150, ch - 260, 300, 260, { tl: 150, tr: 150, bl: 0, br: 0 });
          g.fillStyle(0xffe066, 1).fillCircle(cw / 2, ch - 300, 30);
          for (const [x, h, w] of [[110, 560, 170], [cw - 110, 560, 170], [cw / 2, 660, 220]]) {
            const top = ch - h - w * 0.95;
            g.fillStyle(0x8f6a4a, 1).fillRect(x - 3, top - 70, 6, 70);
            g.fillStyle(0xff6fb5, 1).fillTriangle(x + 3, top - 70, x + 3, top - 36, x + 60, top - 53);
          }
        });
        // genangan lumpur (tampak miring, digepengkan saat digambar) dan semak rintangan
        tex("mud", 200, 100, () => {
          g.fillStyle(0x8a5a3c, 1).fillEllipse(100, 50, 200, 96);
          g.fillStyle(0x9c6a48, 1).fillEllipse(90, 44, 140, 56);
          g.fillStyle(0xb88560, 0.8).fillCircle(64, 38, 11).fillCircle(130, 60, 9);
        });
        tex("bush", 200, 170, () => {
          g.fillStyle(0x000000, 0.14).fillEllipse(100, 158, 190, 26);
          g.fillStyle(0x3f9c3c, 1).fillCircle(56, 104, 54).fillCircle(144, 104, 54).fillCircle(100, 66, 58);
          g.fillStyle(0x4fae4a, 1).fillCircle(70, 94, 36).fillCircle(124, 78, 34);
          for (const [x, y] of [[54, 82], [100, 40], [148, 86], [84, 112], [124, 124]]) g.fillStyle(0xff8fc4, 1).fillCircle(x, y, 12).fillStyle(0xfff27a, 1).fillCircle(x, y, 5);
        });
        g.destroy();
      }

      /** Kereta kencana tampak belakang per warna pemain (bila tidak pakai sprite). Alas roda = tepi bawah. */
      carTexture(color) {
        const key = `car-${color}`;
        if (this.textures.exists(key)) return key;
        const c = Phaser.Display.Color.HexStringToColor(color).color;
        const darker = mix(c, 0x2b2140, 0.25);
        const g = this.make.graphics({}, false);
        const w = CAR_TEX_W;
        const h = 230;
        g.fillStyle(0x000000, 0.2).fillEllipse(w / 2, h - 10, 210, 30);
        // roda belakang (tampak dari belakang: lonjong tegak)
        for (const x of [24, w - 24]) {
          g.fillStyle(0x6e4b2a, 1).fillRoundedRect(x - 20, h - 92, 40, 86, 18);
          g.fillStyle(0xffd34d, 1).fillRoundedRect(x - 7, h - 84, 14, 70, 7);
        }
        // badan labu bulat
        g.fillStyle(darker, 1).fillRoundedRect(36, 46, w - 72, 160, 64);
        g.fillStyle(c, 1).fillRoundedRect(40, 40, w - 80, 156, 60);
        g.fillStyle(0xffffff, 0.3).fillRoundedRect(54, 52, 26, 120, 13);
        g.lineStyle(7, 0xffd34d, 1).strokeRoundedRect(40, 40, w - 80, 156, 60);
        // pijakan & lampu belakang hati
        g.fillStyle(0xffd34d, 1).fillRoundedRect(46, 172, w - 92, 16, 8);
        for (const x of [66, w - 66]) {
          g.fillStyle(0xff4d8d, 1).fillCircle(x - 6, 150, 8).fillCircle(x + 6, 150, 8).fillTriangle(x - 14, 153, x + 14, 153, x, 168);
        }
        // jendela belakang (tempat putri/hewan)
        g.fillStyle(0xfff6e9, 1).fillRoundedRect(64, 58, w - 128, 78, 34);
        // mahkota kecil di atap
        g.fillStyle(0xffd34d, 1).fillTriangle(86, 42, 98, 14, 110, 42).fillTriangle(102, 42, 110, 2, 118, 42).fillTriangle(110, 42, 122, 14, 134, 42);
        g.generateTexture(key, w, h);
        g.destroy();
        return key;
      }

      makeScenery() {
        this.scenery = [];
        let side = 1;
        for (let d = 200; d < CASTLE_D + 600; d += 240 + Math.random() * 260) {
          side = Math.random() < 0.75 ? -side : side;
          const [key, w] = SCENERY[Math.floor(Math.random() * SCENERY.length)];
          const lx = side * (1.45 + Math.random() * 1.4);
          const img = this.add.image(0, 0, key).setOrigin(0.5, 1).setVisible(false);
          this.scenery.push({ d, lx, w, img });
          // kadang sepasang di kedua sisi
          if (Math.random() < 0.3) {
            const [k2, w2] = SCENERY[Math.floor(Math.random() * SCENERY.length)];
            this.scenery.push({ d: d + 60, lx: -side * (1.5 + Math.random() * 1.4), w: w2, img: this.add.image(0, 0, k2).setOrigin(0.5, 1).setVisible(false) });
          }
        }
      }

      makeCar(p, i, n) {
        const c = this.add.container(0, 0).setDepth(5);
        let body;
        if (SPRITES.kereta) {
          const key = keretaKey(i);
          if (!this.anims.exists(key)) this.anims.create({ key, frames: this.anims.generateFrameNumbers(key, { start: 0, end: KERETA.frames - 1 }), frameRate: KERETA.fps, repeat: -1 });
          body = this.add.sprite(0, 0, key, 0);
          body.play({ key, startFrame: (i * 7) % KERETA.frames });
          body.anims.pause();
        } else body = this.add.image(0, 0, this.carTexture(p.color));
        body.setOrigin(0.5, 1);
        body.setDisplaySize(CAR_TEX_W, CAR_TEX_W * (body.height / body.width));
        const top = -body.displayHeight; // atap kereta
        /** @type {Phaser.GameObjects.GameObject[]} */
        const parts = [body];
        let nameY = top - 40;
        if (SPRITES.kereta) {
          // putri sudah ada di gambar kereta: hewan pemain di atas mahkotanya, nama di atasnya
          parts.push(this.add.image(0, top - 4, `a-${code(p.avatar)}`).setOrigin(0.5, 1).setDisplaySize(64, 64));
          nameY = top - 72;
        } else if (SPRITES.putri) {
          parts.push(this.add.image(0, top + 96, "sp-putri").setDisplaySize(100, 100));
          parts.push(this.add.image(66, top + 50, `a-${code(p.avatar)}`).setDisplaySize(56, 56));
        } else {
          parts.push(this.add.image(0, top + 96, `a-${code(p.avatar)}`).setDisplaySize(82, 82));
          parts.push(this.add.image(0, top - 8, `e-${code("👑")}`).setDisplaySize(52, 52));
        }
        const name = this.add.text(0, nameY, p.name, { fontFamily: "'Baloo 2', sans-serif", fontSize: "34px", fontStyle: "800", color: "#ffffff", stroke: "#2b2140", strokeThickness: 8 }).setOrigin(0.5, 1);
        parts.push(name);
        c.add(parts);
        c.car = body;
        c.top = top;
        c.medal = null;
        c.pid = p.pid;
        c.lane = n > 1 ? -0.7 + (1.4 * i) / (n - 1) : 0;
        this.resetCar(c);
        return c;
      }

      resetCar(c) {
        c.d = 0;
        c.lx = c.lane * LX_MAX * 0.95;
        c.v = 0;
        c.boostT = 0;
        c.slowT = 0;
        c.safeT = 0;
        c.spin = 0;
        c.finished = false;
        c.place = 0;
        c.trailT = 0;
        c.steerS = 0;
        c.medal?.destroy();
        c.medal = null;
        c.setAngle(0);
      }

      /** Antrekan unduhan lembar kereta warna ke-i (bila belum ada). true = perlu diunduh dulu. */
      loadKereta(i) {
        const key = keretaKey(i);
        if (this.textures.exists(key)) return false;
        this.load.spritesheet(key, `${BASE}${SPRITES.kereta}${KERETA.colors[i % KERETA.colors.length]}.webp`, { frameWidth: KERETA.fw, frameHeight: KERETA.fh });
        return true;
      }

      syncPlayers() {
        if (!this.cars) return;
        const ids = new Set(players.map((p) => p.pid));
        for (const [pid, c] of this.cars) {
          if (!ids.has(pid)) {
            c.destroy();
            this.cars.delete(pid);
            this.mini.get(pid)?.destroy();
            this.mini.delete(pid);
          }
        }
        players.forEach((p, i) => {
          if (this.cars.has(p.pid)) return;
          const key = `a-${code(p.avatar)}`;
          const needCar = SPRITES.kereta ? this.loadKereta(i) : false;
          if (!this.textures.exists(key) || needCar) {
            if (!this.textures.exists(key)) this.load.svg(key, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 110, height: 110 });
            this.load.once("complete", () => this.syncPlayers());
            this.load.start();
            return;
          }
          const car = this.makeCar(p, i, players.length);
          // pemain baru di tengah balapan: muncul di belakang pemain terakhir
          if (this.running) car.d = Math.max(0, Math.min(...[...this.cars.values()].map((o) => o.d)) - 200);
          this.cars.set(p.pid, car);
          this.mini.set(p.pid, this.add.image(0, 0, key).setDisplaySize(54, 54).setDepth(100001));
        });
      }

      makeAlin() {
        if (!this.anims.exists("alin-lari")) this.anims.create({ key: "alin-lari", frames: this.anims.generateFrameNumbers("alin-run", { start: 0, end: RUN_FRAMES - 1 }), frameRate: 15, repeat: -1 });
        this.alin = this.add.sprite(170, H - 20, "alin-idle").setOrigin(0.5, 1).setDepth(100000);
        this.alin.busy = false;
        this.alinPose("idle");
      }

      alinPose(pose) {
        const a = this.alin;
        if (pose === "run") {
          a.alinPose = "run";
          // ganti ke lari juga bila animasi lain (mis. diam) sedang berjalan
          if (a.anims.currentAnim?.key !== "alin-lari" || !a.anims.isPlaying) a.play("alin-lari");
          a.setScale(210 / RUN_FH);
          return;
        }
        if (AlinAnim.pose(this, a, pose, 200)) return; // pose diam beranimasi (napas & kedip)
        a.anims.stop();
        a.setTexture(`alin-${pose}`);
        a.setScale(200 / (a.frame.realHeight || a.height));
      }

      alinJump() {
        const a = this.alin;
        if (a.busy) return;
        a.busy = true;
        this.alinPose("jump-3");
        this.tweens.add({ targets: a, y: H - 140, duration: 260, yoyo: true, ease: "Quad.easeOut", onComplete: () => ((a.busy = false), (a.y = H - 20)) });
      }

      makeMinimap() {
        const x = 1840;
        const g = this.add.graphics().setDepth(100000);
        g.fillStyle(0xffffff, 0.7).fillRoundedRect(x - 14, 250, 28, 720, 14);
        g.fillStyle(0xff8fc4, 1).fillRoundedRect(x - 6, 260, 12, 700, 6);
        this.add.image(x, 210, `e-${code("🏰")}`).setDisplaySize(84, 84).setDepth(100000);
        this.mini = new Map();
        this.miniX = x;
      }

      // ---------- alur ----------
      begin() {
        this.running = true;
        this.t = 0;
        this.placeN = 0;
        this.doneSent = false;
        this.camD = -Z_TRAIL;
        this.nextRow = 900;
        for (const it of this.items) it.img.destroy();
        this.items = [];
        let i = 0;
        for (const c of this.cars.values()) {
          c.lane = this.cars.size > 1 ? -0.7 + (1.4 * i++) / (this.cars.size - 1) : 0;
          this.resetCar(c);
        }
        this.alin.busy = false;
        this.alin.y = H - 20;
      }

      halt() {
        this.running = false;
        for (const it of this.items) it.img.destroy();
        this.items = [];
        this.alin.busy = false;
        this.alin.y = H - 20;
        this.alinPose("sorak");
      }

      magic(pid) {
        const c = this.cars.get(pid);
        if (!c || !this.running) return;
        c.boostT = Math.max(c.boostT, 3);
        c.slowT = 0;
        c.spin = 0;
        this.burst(c.x, c.y - 80, [0xff8fc4, 0xffe066, 0x9775fa, 0x4dabf7], 26);
        const sp = this.add.image(c.x, c.y - 160, `e-${code("✨")}`).setDisplaySize(170, 170).setDepth(100000);
        this.tweens.add({ targets: sp, y: sp.y - 160, alpha: 0, scale: sp.scale * 1.6, duration: 900, onComplete: () => sp.destroy() });
        // hujan bintang di depan semua kereta
        for (const o of this.cars.values()) {
          if (o.finished) continue;
          for (let k = 0; k < 3; k++) this.addItem("star", clamp(o.lx + (k - 1) * 0.28, -0.8, 0.8), Math.min(TRACK - 200, o.d + 520 + k * 200));
        }
      }

      // ---------- benda di jalan (lx: -1..1 dari tengah jalan, d: jarak) ----------
      addItem(kind, lx, d) {
        const obs = OBS[kind];
        const img = obs ? this.add.image(0, 0, kind) : this.add.image(0, 0, `e-${code(ITEM[kind].emoji)}`);
        img.setOrigin(0.5, 1).setVisible(false);
        const w = obs ? obs.w : ITEM[kind].size;
        this.items.push({ kind, lx, d, img, w, alive: true, obs: !!obs, flat: obs?.flat, phase: Math.random() * 6 });
      }

      spawnRows() {
        const cars = [...this.cars.values()];
        while (this.nextRow < this.camD + 7500 && this.nextRow < TRACK - 400) {
          const d = this.nextRow;
          this.nextRow += 230 + Math.random() * 140;
          const near = () => {
            // separuh benda muncul di jalur salah satu pemain (supaya Alin juga sering dapat)
            if (cars.length && Math.random() < 0.5) return clamp(cars[Math.floor(Math.random() * cars.length)].lx + (Math.random() - 0.5) * 0.5, -0.82, 0.82);
            return -0.82 + Math.random() * 1.64;
          };
          const r = Math.random();
          if (r < 0.14 && d > 2500) {
            // rintangan tidak pernah tepat di depan semua pemain: cukup lebar jalan untuk menghindar
            this.addItem(Math.random() < 0.6 ? "mud" : "bush", -0.72 + Math.random() * 1.44, d);
          } else {
            const n = Math.random() < 0.35 ? 2 : 1;
            for (let k = 0; k < n; k++) {
              const q = Math.random();
              this.addItem(q < 0.05 ? "crown" : q < 0.3 ? "heart" : "star", near(), d + k * 40);
            }
          }
        }
      }

      collect(it, c) {
        it.alive = false;
        if (it.obs) {
          // rintangan: kereta berputar lucu dan melambat sebentar (tanpa hukuman bintang)
          c.slowT = 1.1;
          c.spin = 1;
          c.safeT = 2;
          opts.onBump?.(c.pid);
          it.img.setAlpha(0.4);
          this.burst(c.x, c.y - 20, it.kind === "mud" ? [0x8a5a3c, 0xb88560] : [0x4fae4a, 0xff8fc4], 10);
          return;
        }
        const pts = ITEM[it.kind].pts;
        opts.onCatch?.(c.pid, pts);
        it.done = true; // tidak lagi diposisikan oleh layout
        this.tweens.add({ targets: it.img, x: c.x, y: c.y - 120, scale: 0.1, alpha: 0, duration: 220, onComplete: () => it.img.destroy() });
        this.points(c.x, c.y - c.sc * 330, pts, pts > 1 ? 76 : 60, 100000);
        if (it.kind === "crown") {
          c.boostT = Math.max(c.boostT, 2.2);
          this.burst(c.x, c.y - 80, [0xffc145, 0xffffff], 18);
          this.alinJump();
        } else this.burst(c.x, c.y - 100, [0xffffff], 6);
      }

      burst(x, y, colors, n = 14) {
        for (let i = 0; i < n; i++) {
          const d = this.dot(x, y, 8 + Math.random() * 7, colors[i % colors.length], 99999);
          const a = Math.random() * Math.PI * 2;
          const r = 80 + Math.random() * 100;
          this.tweens.add({ targets: d, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r - 40, alpha: 0, scale: d.scale * 0.3, duration: 500 + Math.random() * 300, onComplete: () => this.release(d) });
        }
      }

      // jejak pelangi saat melesat: keluar dari belakang kereta lalu mendekat ke kamera (turun & membesar)
      trail(c) {
        const d = this.dot(c.x + (Math.random() - 0.5) * 120 * c.sc, c.y - 20 * c.sc, 16 * c.sc + 4, RAINBOW[Math.floor(Math.random() * RAINBOW.length)], c.depth - 1).setAlpha(0.9);
        this.tweens.add({ targets: d, y: d.y + 160, x: d.x + (d.x - W / 2) * 0.15, alpha: 0, scale: d.scale * 2.2, duration: 450, onComplete: () => this.release(d) });
      }

      // ---------- objek pakai ulang (TV lemah: tanpa buat-buang objek tiap tangkapan) ----------
      /** Ambil objek yang sedang tidak tampil dari kolam `key`, atau buat baru dengan make(); kembalikan dengan release(). */
      take(key, make) {
        const list = (this.pools[key] ??= []);
        let o = list.find((x) => !x.visible);
        if (!o) list.push((o = make()));
        return o.setVisible(true).setAlpha(1);
      }
      release(o) {
        o.setVisible(false);
      }
      /** Titik percikan: lingkaran putih (tekstur "dot") yang diwarnai tint; radius dalam px layar. */
      dot(x, y, radius, color, depth) {
        const d = /** @type {Phaser.GameObjects.Image} */ (this.take("dot", () => this.add.image(0, 0, "dot")));
        return d.setPosition(x, y).setScale((radius * 2) / DOT_PX).setTint(color).setDepth(depth);
      }
      /** Tulisan "+1"/"+3": tiap isi digambar sekali (saat pertama dipakai, huruf Baloo 2 sudah termuat), lalu dipakai ulang. */
      points(x, y, pts, size, depth) {
        const t = /** @type {Phaser.GameObjects.Text} */ (
          this.take(`pt${pts}`, () =>
            this.add.text(0, 0, `+${pts}`, { fontFamily: "'Baloo 2', sans-serif", fontSize: `${size}px`, fontStyle: "800", color: pts > 1 ? "#ffc145" : "#ffffff", stroke: "#2b2140", strokeThickness: 10 }).setOrigin(0.5),
          )
        );
        t.setPosition(x, y).setDepth(depth);
        this.tweens.add({ targets: t, y: y - 90, alpha: 0, duration: 800, ease: "Cubic.easeOut", onComplete: () => this.release(t) });
      }

      finishCar(c) {
        c.finished = true;
        c.place = ++this.placeN;
        opts.onFinish?.(c.pid, c.place);
        c.medal = this.add.image(0, c.top - 120, `e-${code(MEDALS[Math.min(c.place, 4) - 1])}`).setDisplaySize(100, 100);
        c.add(c.medal);
        this.tweens.add({ targets: c.medal, y: c.top - 145, yoyo: true, repeat: -1, duration: 420, ease: "Sine.easeInOut" });
        this.burst(c.x, c.y - 120, [0xff8fc4, 0xffe066, 0x4dabf7, 0x69db7c], 24);
        if (c.place === 1) this.alinJump();
      }

      // ---------- tiap frame ----------
      update() {
        // Waktu nyata dalam langkah kecil: di TV yang lambat (fps rendah) balapan tetap berjalan dengan kecepatan
        // yang sama dan bintang/rintangan tidak terlewati di antara dua frame. Gambar hanya sekali per frame.
        const now = performance.now();
        const dt = Math.min(0.5, this.lastT ? (now - this.lastT) / 1000 : 0.016);
        this.lastT = now;
        const n = Math.max(1, Math.ceil(dt / 0.04));
        for (let i = 0; i < n; i++) this.step(dt / n);
        const t1 = performance.now();
        this.layout(dt);
        // beban skrip per frame (rata-rata bergerak), untuk memeriksa kelancaran di TV lewat debug()
        this.cpuMs = (this.cpuMs ?? 0) * 0.9 + (performance.now() - t1) * 0.1;
      }

      step(dt) {
        const cars = [...this.cars.values()];
        if (this.running) {
          this.t += dt;
          this.spawnRows();
          const leader = Math.max(0, ...cars.map((c) => c.d));
          const ramp = Math.min(1, this.t / 1.5);
          for (const c of cars) {
            c.boostT = Math.max(0, c.boostT - dt);
            c.slowT = Math.max(0, c.slowT - dt);
            c.safeT = Math.max(0, c.safeT - dt);
            let v;
            if (c.finished) v = c.d < TRACK + 290 ? 260 : 0; // menuju gerbang istana lalu berhenti
            else {
              const catchUp = 1 + clamp((leader - c.d) / 1400, 0, 0.5);
              v = BASE_SPEED * ramp * catchUp * (c.boostT > 0 ? 1.6 : 1) * (c.slowT > 0 ? 0.45 : 1);
            }
            c.v += (v - c.v) * Math.min(1, dt * 5);
            c.d += c.v * dt;
            if (!c.finished && leader - c.d > MAX_GAP) c.d = leader - MAX_GAP; // tidak pernah tertinggal jauh
            // setir: kecepatan belok mengikuti kemiringan HP (dihaluskan, ada zona mati kecil)
            let s = steer.get(c.pid) ?? 0;
            s = Math.abs(s) < 0.08 ? 0 : s;
            c.steerS += (s - c.steerS) * Math.min(1, dt * 10);
            if (!c.finished) c.lx = clamp(c.lx + c.steerS * STEER_SPEED * dt, -LX_MAX, LX_MAX);
            else c.lx += ((c.place % 2 ? -1 : 1) * Math.min(c.place - 1, 4) * 0.2 - c.lx) * Math.min(1, dt * 2);
            if (!c.finished && c.d >= TRACK) this.finishCar(c);
            if (c.boostT > 0 && c.x !== undefined && (c.trailT -= dt) <= 0) {
              c.trailT = 0.045;
              this.trail(c);
            }
            // ambil bintang / kena rintangan
            if (!c.finished) {
              for (const it of this.items) {
                if (!it.alive || (it.obs && c.safeT > 0)) continue;
                if (Math.abs(it.lx - c.lx) < (it.obs ? 0.2 : 0.19) && Math.abs(it.d - c.d) < 70) this.collect(it, c);
              }
            }
          }
          const done = cars.length && cars.every((c) => c.finished);
          if (done && !this.doneSent) {
            this.doneSent = true;
            this.alinPose("sorak");
            this.time.delayedCall(2500, () => opts.onAllDone?.());
          }
        }
        // kamera mengikuti kereta paling belakang (semua kereta tetap tampak di depannya), berhenti di depan istana
        if (cars.length) {
          const target = Math.min(Math.min(...cars.map((c) => c.d)) - Z_TRAIL, TRACK + 290 - Z_TRAIL - 120);
          this.camD += (target - this.camD) * Math.min(1, dt * 4);
          // latar bergeser ke arah berlawanan tikungan
          const seg = this.segAt(this.camD + Z_TRAIL);
          this.bgShift += (seg ? seg.curve : 0) * Math.max(...cars.map((c) => c.v)) * dt * 0.05;
        }
      }

      segAt(d) {
        return this.segs[Math.floor((d - SEG_FROM) / SEG)];
      }

      /** Proyeksikan titik jalan (d, lx) ke layar memakai potongan yang sudah digambar frame ini. */
      project(d, lx) {
        const seg = this.segAt(d);
        if (!seg || seg.frame !== this.frameN) return null;
        const t = clamp((d - (seg.i * SEG + SEG_FROM)) / SEG, 0, 1);
        const a = seg.s1;
        const b = seg.s2;
        const s = lerp(a.s, b.s, t);
        return { x: lerp(a.x, b.x, t) + s * lx * ROAD_HALF * (W / 2), y: lerp(a.y, b.y, t), s, z: lerp(a.z, b.z, t) };
      }

      // ---------- gambar jalan & posisi semua benda ----------
      layout(dt = 0) {
        this.frameN++;
        this.drawRoad();
        if (this.farHills) {
          this.farHills.tilePositionX = this.bgShift * 0.4;
          this.nearHills.tilePositionX = this.bgShift;
          // awan berarak pelan dan ikut bergeser sedikit saat menikung
          for (const c of this.clouds) {
            c.bx += dt * 14;
            const span = W + 600;
            c.x = ((((c.bx - this.bgShift * 0.2) % span) + span) % span) - 300;
          }
        }
        const depthOf = (z) => 90000 - z / 10;
        const place = (img, d, lx, worldW, lift = 0) => {
          const p = this.project(d, lx);
          if (!p || p.z < NEAR * 2) return img.setVisible(false), null;
          const px = p.s * worldW * (W / 2);
          if (px < 3) return img.setVisible(false), null;
          img.setVisible(true).setPosition(p.x, p.y - lift * p.s * (W / 2)).setDepth(depthOf(p.z));
          img.setScale(px / img.width);
          return p;
        };
        // istana
        place(this.castle, CASTLE_D, 0, ROAD_HALF * 2.5);
        // pemandangan
        for (const s of this.scenery) place(s.img, s.d, s.lx, s.w);
        // benda di jalan
        const now = performance.now() / 1000;
        for (const it of this.items) {
          if (!it.img.active || it.done) continue;
          // sudah dilewati semua kereta: buang (tidak menutupi layar di depan kamera)
          if (it.d < this.camD + Z_TRAIL - 160) {
            it.img.destroy();
            continue;
          }
          const bob = it.obs ? 0 : 60 + Math.sin(now * 3 + it.phase) * 25;
          const p = place(it.img, it.d, it.lx, it.w, bob);
          if (p && it.flat) it.img.setScale(it.img.scaleX, it.img.scaleX * 0.5);
          if (p && !it.obs) it.img.setAngle(Math.sin(now * 2.4 + it.phase) * 10);
        }
        this.items = this.items.filter((it) => it.img.active);
        // kereta
        for (const c of this.cars.values()) {
          const p = this.project(c.d, c.lx);
          if (!p) {
            c.setVisible(false);
            continue;
          }
          c.sc = (p.s * CAR_WORLD * (W / 2)) / CAR_TEX_W;
          c.setVisible(true).setPosition(p.x, p.y).setDepth(depthOf(p.z) + 1);
          c.x = p.x;
          c.y = p.y;
          // berputar (kena rintangan) = kereta tampak berbalik (lebar menyusut lalu kembali), bergoyang saat belok
          let sx = 1;
          if (c.spin > 0) {
            c.spin = Math.max(0, c.spin - dt * 1.1);
            sx = Math.cos((1 - c.spin) * Math.PI * 4);
            c.angle = 0;
          } else c.angle = c.steerS * 7;
          c.setScale(c.sc * (Math.abs(sx) < 0.15 ? 0.15 * Math.sign(sx || 1) : sx), c.sc);
          c.car.y = c.boostT > 0 ? Math.sin(performance.now() / 40) * 4 : 0;
          // kuda berlari & roda berputar mengikuti laju kereta (berhenti saat diam)
          const legs = c.car.anims;
          if (legs) {
            if (c.v > 30) {
              legs.timeScale = clamp(c.v / BASE_SPEED, 0.4, 1.8);
              if (legs.isPaused) legs.resume();
            } else if (!legs.isPaused) legs.pause();
          }
          const m = this.mini.get(c.pid);
          if (m) m.setPosition(this.miniX, 960 - (clamp(c.d, 0, TRACK) / TRACK) * 700);
        }
        if (this.running && !this.alin.busy && !this.doneSent) this.alinPose("run");
        else if (!this.running && !this.alin.busy && this.alin.texture.key === "alin-run") this.alinPose("idle");
      }

      drawRoad() {
        const g = this.road;
        g.clear();
        const camD = this.camD;
        const base = Math.max(0, Math.floor((camD - SEG_FROM) / SEG));
        const first = this.segs[base];
        if (!first) return;
        const pct = (camD - (base * SEG + SEG_FROM)) / SEG;
        let x = 0;
        let dx = -first.curve * pct;
        const HW = W / 2;
        const HH = H / 2;
        const finishIdx = Math.floor((TRACK - SEG_FROM) / SEG);
        const startIdx = Math.floor((0 - SEG_FROM) / SEG);
        let prev = null;
        // langit di belakang cakrawala sudah digambar; isi rumput dari cakrawala ke bawah dulu (warna kabut)
        g.fillStyle(mix(0x8fcf6a, SKY_HAZE, 0.55), 1).fillRect(0, HZ, W, H - HZ);
        // hitung proyeksi dari dekat ke jauh (tikungan bertambah sepanjang jalan)
        const strips = [];
        for (let n = 0; n < DRAW; n++) {
          const seg = this.segs[base + n];
          if (!seg) break;
          const z1 = seg.i * SEG + SEG_FROM - camD;
          const z2 = z1 + SEG;
          const proj = (z, ox) => {
            const zz = Math.max(z, NEAR);
            const s = CAM_DEPTH / zz;
            return { s, z: zz, x: HW + s * ox * HW, y: HZ + s * CAM_H * HH, w: s * ROAD_HALF * HW };
          };
          seg.s1 = prev && n > 0 ? prev : proj(z1, x);
          seg.s2 = proj(z2, x + dx);
          seg.frame = this.frameN;
          x += dx;
          dx += seg.curve;
          prev = seg.s2;
          if (z2 <= NEAR) continue;
          strips.push(seg);
        }
        // jauh ke dekat supaya garis tipis di kejauhan tertutup yang dekat
        for (let k = strips.length - 1; k >= 0; k--) {
          const seg = strips[k];
          const a = seg.s1;
          const b = seg.s2;
          if (a.y - b.y < 0.3 && k > 2) continue;
          const fog = clamp((b.z - 1500) / (DRAW * SEG - 1500), 0, 1) ** 1.3 * 0.75;
          const band = Math.floor(seg.i / 3) % 2;
          const grass = mix(band ? 0x9ad777 : 0x8ccd68, SKY_HAZE, fog);
          g.fillStyle(grass, 1).fillRect(0, b.y, W, a.y - b.y + 1);
          // tepi pelangi (warna berganti tiap 2 potongan)
          const rumble = mix(RAINBOW[Math.floor(seg.i / 2) % RAINBOW.length], SKY_HAZE, fog);
          this.quad(g, a.x, a.y, a.w * 1.14, b.x, b.y, b.w * 1.14, rumble);
          // jalan
          const road = mix(band ? 0xffe1ef : 0xffd2e7, SKY_HAZE, fog);
          this.quad(g, a.x, a.y, a.w, b.x, b.y, b.w, road);
          // garis lajur putus-putus
          if (seg.i % 4 < 2) {
            const lane = mix(0xffffff, SKY_HAZE, fog);
            for (const l of [-0.5, 0, 0.5]) this.quad(g, a.x + a.w * l, a.y, a.w * 0.025, b.x + b.w * l, b.y, b.w * 0.025, lane);
          }
          // garis start & finis kotak-kotak
          if (seg.i === startIdx || seg.i === finishIdx) {
            const cols = 12;
            for (let r = 0; r < 2; r++) {
              const t1 = r / 2;
              const t2 = (r + 1) / 2;
              const y1 = lerp(a.y, b.y, t1);
              const y2 = lerp(a.y, b.y, t2);
              const x1 = lerp(a.x, b.x, t1);
              const x2 = lerp(a.x, b.x, t2);
              const w1 = lerp(a.w, b.w, t1);
              const w2 = lerp(a.w, b.w, t2);
              for (let col = 0; col < cols; col++) {
                if ((col + r) % 2) continue;
                const u1 = -1 + (2 * col) / cols;
                const u2 = -1 + (2 * (col + 1)) / cols;
                g.fillStyle(0x2b2140, 1);
                g.fillTriangle(x1 + w1 * u1, y1, x1 + w1 * u2, y1, x2 + w2 * u2, y2);
                g.fillTriangle(x1 + w1 * u1, y1, x2 + w2 * u2, y2, x2 + w2 * u1, y2);
              }
            }
          }
        }
      }

      /** Trapesium dari dua garis tengah (x, y, setengah lebar). */
      quad(g, x1, y1, w1, x2, y2, w2, color) {
        g.fillStyle(color, 1);
        g.fillTriangle(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2);
        g.fillTriangle(x1 - w1, y1, x2 + w2, y2, x2 - w2, y2);
      }
    };
  }

  window.RaceGame = {
    preload() {
      loadPhaser().catch(() => {});
    },
    mount(parent, playerList, o) {
      opts = o || {};
      players = playerList.map((p) => ({ pid: p.pid, avatar: p.avatar, color: p.color, name: p.name }));
      if (game) {
        scene?.syncPlayers();
        return;
      }
      if (mounting) return mounting;
      mounting = loadPhaser().then(() => {
        game = new Phaser.Game({
          type: Phaser.AUTO,
          parent,
          width: W,
          height: H,
          backgroundColor: "#8fd3ff",
          scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
          render: { antialias: true },
          audio: { noAudio: true },
          scene: makeScene(),
        });
      });
      return mounting;
    },
    setPlayers(playerList) {
      players = playerList.map((p) => ({ pid: p.pid, avatar: p.avatar, color: p.color, name: p.name }));
      scene?.syncPlayers();
    },
    input(pid, x) {
      steer.set(pid, x);
    },
    magic(pid) {
      scene?.magic(pid);
    },
    start() {
      if (scene) scene.begin();
      else pendingStart = true;
    },
    stop() {
      pendingStart = false;
      scene?.halt();
    },
    debug() {
      if (!scene) return { scene: false, pendingStart };
      return { running: scene.running, t: Math.round((scene.t || 0) * 10) / 10, camD: Math.round(scene.camD), items: scene.items.length, objs: scene.children.length, fps: Math.round(scene.game.loop.actualFps), drawMs: Math.round((scene.cpuMs || 0) * 100) / 100, cars: [...scene.cars.values()].map((c) => ({ d: Math.round(c.d), lx: Math.round(c.lx * 100) / 100, fin: c.place, kaki: c.car.anims?.currentFrame?.index ?? null, tex: c.car.texture?.key })), alin: scene.alin?.anims.currentAnim?.key ?? null, alinMain: !!scene.alin?.anims.isPlaying };
    },
    destroy() {
      game?.destroy(true);
      game = null;
      scene = null;
      mounting = null;
      steer.clear();
    },
  };
})();
