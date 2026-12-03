// Lempar Bola di TV: arena Phaser 1920x1080, lapangan pseudo-3D. Ember berisi hewan berdiri di tiga jarak dan bergeser
// pelan; sesekali bintang emas melayang. Tiap pemain berdiri di depan dengan bola berwarna miliknya. HP mengirim lemparan
// (arah -1..1, kekuatan 0..1; pesan "throw" dari server), TV menerbangkan bola melengkung ke lapangan.
// Ramah anak: bantuan bidik (lemparan yang cukup dekat dibelokkan masuk ember), meleset hanya memantul tanpa hukuman.
// Lapor ke tv.js lewat opts.onCatch(pid, pts), onBump(pid) (meleset), onReady().
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const W = 1920;
  const H = 1080;
  // ---- proyeksi: titik dunia (X kiri-kanan, z jarak, h tinggi) -> layar. Kamera setinggi 1 satuan. ----
  const HZ = 420; // cakrawala
  const F = 600; // px per satuan pada jarak 1
  const px = (X, z) => W / 2 + (X * F) / z;
  const py = (z, h = 0) => HZ + ((1 - h) * F) / z;
  const depthOf = (z) => 100 - z * 8; // makin dekat makin di depan

  const PLAYER_Z = 1.12; // barisan pemain (tepi bawah layar)
  const PLAYER_SPAN = 1.3; // pemain tersebar X -1.3..1.3
  const HAND_H = 0.32; // tinggi bola saat dilempar
  const Z_MIN = 1.7; // jarak jatuh lemparan terlemah
  const Z_MAX = 6.3; // jarak jatuh lemparan terkuat
  const AIM_SLOPE = 1.5; // arah 1 = bergeser 1,5 satuan ke samping per satuan jarak
  const BALL_W = 0.3; // garis tengah bola (satuan dunia)
  const BUCKET_W = 0.8; // lebar ember (satuan dunia)
  const RIM_H = 0.42; // tinggi bibir ember
  const COOLDOWN_MS = 450; // jeda lemparan per pemain (HP juga menahan)
  const TEX_BALL = 128;
  const TEX_BUCKET = 240; // lebar tekstur ember
  const DOT_PX = 64;
  // ember: [jarak, posisi tengah, simpangan, kecepatan, fase, bintang]. Disusun berselang supaya tidak saling menutupi:
  // dekat di kiri-kanan, tengah di tengah, jauh di antaranya. Ember sebaris bergerak serempak (tidak bertabrakan).
  /** @type {[number, number, number, number, number, number][]} */
  const ROWS = [
    [2.4, -2.0, 0.25, 0.5, 0, 1],
    [2.4, 2.0, 0.25, 0.5, 2.2, 1],
    [3.7, -0.62, 0.2, 0.42, 1, 1],
    [3.7, 0.62, 0.2, 0.42, 1, 1],
    [5.8, -2.6, 0.3, 0.3, 0.5, 2],
    [5.8, 2.6, 0.3, 0.3, 0.5, 2],
  ];
  const BUCKET_COLORS = [0xff8fab, 0x74c0fc, 0x8ce99a, 0xffd43b, 0xb197fc, 0xffa94d];
  const ANIMALS = ["🐱", "🐶", "🐰", "🐸", "🐵", "🐼", "🐻", "🐥", "🦊"];
  const GOLD = "🌟";
  const GOLD_H = 1.75; // tinggi bintang emas (di atas cakrawala, jelas terlihat di langit)
  const GOLD_W = 0.85;
  const ALIN_POSES = ["idle", "jump-3", "sorak", "senang"];
  const ALIN_X = 2.55;
  const ALIN_Z = 1.95;
  const ALIN_H = 250;
  const code = (e) => Array.from(e).filter((c) => c !== "️").map((c) => c.codePointAt(0).toString(16)).join("-");
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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

  let game = null;
  let scene = null;
  let mounting = null;
  let pendingStart = false;
  let opts = {};
  let players = []; // [{pid, avatar, color, name}]

  /**
   * @typedef {{ z: number, base: number, amp: number, spd: number, phase: number, pts: number, color: number,
   *   back: Phaser.GameObjects.Image, front: Phaser.GameObjects.Image, animal: Phaser.GameObjects.Image, emoji: string,
   *   pop: number, wob: number }} Bucket
   * @typedef {{ X: number, z: number, h: number, born: number, life: number, alive: boolean,
   *   img: Phaser.GameObjects.Image, line: Phaser.GameObjects.Graphics }} Gold
   * @typedef {{ pid: string, X0: number, z0: number, h0: number, XL: number, zL: number, hL: number, T: number, t: number,
   *   peak: number, target: Bucket | Gold | null, img: Phaser.GameObjects.Image, shadow: Phaser.GameObjects.Image,
   *   stage: "fly" | "bounce" | "done", spin: number }} Ball
   * @typedef {{ pid: string, X: number, color: number, box: Phaser.GameObjects.Container,
   *   held: Phaser.GameObjects.Image, last: number }} Thrower
   */

  function makeScene() {
    return class ThrowScene extends Phaser.Scene {
      constructor() {
        super("throw");
      }

      preload() {
        for (const e of [...ANIMALS, GOLD]) this.load.svg(`e-${code(e)}`, `${BASE}emoji/${code(e)}.svg`, { width: 160, height: 160 });
        for (const p of ALIN_POSES) this.load.image(`alin-${p}`, `${BASE}alin/${p}.webp`);
        AlinAnim.preload(this, ["idle", "sorak", "senang"]);
        for (const p of players) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 120, height: 120 });
      }

      create() {
        scene = this;
        /** @type {Record<string, (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[]>} */
        this.pools = {};
        this.running = false;
        this.clock = 0; // detik sejak arena dibuat (gerak ember)
        this.elapsed = 0; // ms sejak mulai main
        this.goldIn = 9000;
        /** @type {Ball[]} */
        this.balls = [];
        /** @type {Gold | null} */
        this.gold = null;
        /** @type {Map<string, Thrower>} */
        this.throwers = new Map();
        this.makeTextures();
        this.drawWorld();
        this.makeBuckets();
        this.makeAlin();
        this.syncPlayers();
        if (pendingStart) {
          pendingStart = false;
          this.begin();
        }
        opts.onReady?.();
      }

      // ---------- tekstur (digambar sekali; abu-abu/putih supaya bisa diberi warna lewat tint) ----------
      makeTextures() {
        const g = this.make.graphics({}, false);
        const tex = (key, w, h, draw) => {
          if (this.textures.exists(key)) return;
          g.clear();
          draw();
          g.generateTexture(key, w, h);
        };
        tex("dot", DOT_PX, DOT_PX, () => g.fillStyle(0xffffff, 1).fillCircle(DOT_PX / 2, DOT_PX / 2, DOT_PX / 2 - 1));
        tex("shadow", 120, 40, () => g.fillStyle(0x2b2140, 1).fillEllipse(60, 20, 118, 38));
        // bola: putih bersisi gelap + kilap + garis lengkung (tampak bulat setelah diberi warna pemain)
        const R = TEX_BALL / 2;
        tex("ball", TEX_BALL, TEX_BALL, () => {
          g.fillStyle(0xb8b8b8, 1).fillCircle(R, R, R - 2);
          g.fillStyle(0xffffff, 1).fillCircle(R - 6, R - 6, R - 12);
          g.lineStyle(7, 0x9a9a9a, 1);
          g.beginPath();
          g.arc(R - 70, R, 78, -0.75, 0.75);
          g.strokePath();
          g.beginPath();
          g.arc(R + 70, R, 78, Math.PI - 0.75, Math.PI + 0.75);
          g.strokePath();
          g.fillStyle(0xffffff, 0.9).fillEllipse(R - 22, R - 26, 30, 18);
        });
        // ember: bagian belakang (bibir + lubang) dan depan (badan yang menutup bagian bawah hewan)
        const BW = TEX_BUCKET;
        const BH = 230;
        const cy = 48; // pusat elips mulut ember
        const rx = BW / 2 - 6;
        const ry = 36;
        tex("bucket-back", BW, BH, () => {
          g.fillStyle(0xffffff, 1).fillEllipse(BW / 2, cy, rx * 2, ry * 2);
          g.fillStyle(0x4a4a4a, 1).fillEllipse(BW / 2, cy + 2, rx * 2 - 28, ry * 2 - 18);
          g.fillStyle(0x6a6a6a, 1).fillEllipse(BW / 2, cy + 8, rx * 2 - 60, ry * 2 - 40);
        });
        tex("bucket-front", BW, BH, () => {
          // badan: sisi atas mengikuti lengkung bawah mulut, menyempit ke alas
          const pts = [];
          for (let i = 0; i <= 16; i++) {
            const a = (Math.PI * i) / 16;
            pts.push({ x: BW / 2 + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
          }
          const bottom = BH - 14;
          pts.push({ x: BW / 2 - rx + 26, y: bottom }, { x: BW / 2 + rx - 26, y: bottom });
          // urutan: lengkung dari kanan ke kiri, lalu alas kiri ke kanan
          const poly = [...pts.slice(0, 17), pts[17], pts[18]];
          g.fillStyle(0xffffff, 1).fillPoints(poly, true);
          // alas bulat
          g.fillEllipse(BW / 2, bottom, (rx - 26) * 2, 26);
          // sisi kanan lebih gelap (tampak bulat), pita hiasan
          g.fillStyle(0xd2d2d2, 1).fillPoints([{ x: BW / 2 + rx * 0.45, y: cy + ry * 0.9 }, { x: BW / 2 + rx, y: cy }, { x: BW / 2 + rx - 26, y: bottom }, { x: BW / 2 + rx * 0.4 - 10, y: bottom + 10 }], true);
          g.fillStyle(0xe8e8e8, 1).fillRect(BW / 2 - rx + 14, cy + 80, rx * 2 - 28, 26);
          g.lineStyle(8, 0xffffff, 1);
          g.beginPath();
          g.arc(BW / 2, cy, rx, 0.05, Math.PI - 0.05);
          g.strokePath();
          g.fillStyle(0xffffff, 0.55).fillEllipse(BW / 2 - rx * 0.55, cy + 95, 22, 90);
        });
        tex("tree", 300, 380, () => {
          g.fillStyle(0x000000, 0.12).fillEllipse(150, 372, 200, 26);
          g.fillStyle(0x8a5a32, 1).fillRect(134, 220, 32, 152);
          g.fillStyle(0x4fa646, 1).fillCircle(150, 160, 118);
          g.fillStyle(0x5cb852, 1).fillCircle(95, 190, 70).fillCircle(210, 185, 72).fillCircle(150, 95, 70);
        });
        tex("cloud", 300, 100, () => g.fillStyle(0xffffff, 0.95).fillEllipse(150, 50, 220, 80).fillEllipse(80, 60, 140, 70).fillEllipse(220, 62, 150, 66));
        tex("fence", 200, 90, () => {
          g.fillStyle(0xffffff, 1);
          for (let i = 0; i < 4; i++) g.fillRect(14 + i * 48, 14, 26, 76).fillTriangle(14 + i * 48, 14, 40 + i * 48, 14, 27 + i * 48, 0);
          g.fillRect(0, 34, 200, 12).fillRect(0, 64, 200, 12);
        });
        g.destroy();
        if (!this.textures.exists("throw-sky")) {
          const t = this.textures.createCanvas("throw-sky", W, HZ + 2);
          const c = t.getContext();
          const grad = c.createLinearGradient(0, 0, 0, HZ);
          grad.addColorStop(0, "#74c4ff");
          grad.addColorStop(1, "#e6f7ff");
          c.fillStyle = grad;
          c.fillRect(0, 0, W, HZ + 2);
          c.fillStyle = "rgba(255, 243, 184, 0.5)";
          c.beginPath();
          c.arc(260, 130, 120, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = "#ffe27a";
          c.beginPath();
          c.arc(260, 130, 82, 0, Math.PI * 2);
          c.fill();
          t.refresh();
        }
      }

      drawWorld() {
        this.add.image(0, 0, "throw-sky").setOrigin(0, 0).setDepth(0);
        this.clouds = [0, 1, 2].map((i) => this.add.image(400 + i * 620, 110 + (i % 2) * 90, "cloud").setDepth(1).setScale(1 - i * 0.12));
        const g = this.add.graphics().setDepth(2);
        // bukit jauh
        g.fillStyle(0xbfe3a4, 1);
        for (let x = -200; x <= W + 200; x += 380) g.fillEllipse(x, HZ + 30, 600, 170);
        // rumput: pita berselang pada jarak z (makin dekat makin tebal)
        g.fillStyle(0x8fd06c, 1).fillRect(0, HZ, W, H - HZ);
        for (let z = 14, k = 0; z > 0.9; z /= 1.28, k++) {
          const y1 = py(z);
          const y2 = Math.min(H, py(z / 1.28));
          if (k % 2) g.fillStyle(0x86c864, 1).fillRect(0, y1, W, y2 - y1);
        }
        // garis lapangan: tepi kiri-kanan menuju titik hilang + garis lempar di depan pemain
        g.lineStyle(8, 0xffffff, 0.55);
        for (const X of [-2.4, 2.4]) g.lineBetween(px(X, 1), py(1), px(X, 14), py(14));
        g.lineBetween(px(-2.4, 1.45), py(1.45), px(2.4, 1.45), py(1.45));
        // lingkaran sasaran di rumput tiap baris ember (petunjuk jarak)
        g.lineStyle(5, 0xffffff, 0.35);
        for (const z of [2.4, 3.7, 5.8]) g.strokeEllipse(W / 2, py(z), (4.6 * F) / z, 70 / z);
        // kabut tipis di cakrawala
        g.fillGradientStyle(0xe6f7ff, 0xe6f7ff, 0x8fd06c, 0x8fd06c, 0.9, 0.9, 0, 0).fillRect(0, HZ, W, 50);
        // pagar di belakang lapangan dan pohon di kiri-kanan (dari jauh ke dekat)
        const fz = 8.5;
        const fw = (0.9 * F) / fz;
        for (let X = -6; X <= 6; X += 0.9) this.add.image(px(X, fz), py(fz), "fence").setOrigin(0.5, 1).setDisplaySize(fw + 1, (0.4 * F) / fz).setDepth(depthOf(fz));
        for (const [X, z] of [[-3.6, 9], [3.9, 8], [-3.3, 6], [3.4, 5.2], [-3.2, 4], [3.6, 3.4], [-3.6, 2.7]]) {
          this.add.image(px(X, z), py(z), "tree").setOrigin(0.5, 1).setScale(1.9 / z).setDepth(depthOf(z));
        }
      }

      makeBuckets() {
        /** @type {Bucket[]} */
        this.buckets = ROWS.map(([z, base, amp, spd, phase, pts], i) => {
          const color = BUCKET_COLORS[i % BUCKET_COLORS.length];
          const d = depthOf(z);
          const emoji = ANIMALS[i % ANIMALS.length];
          return {
            z, base, amp, spd, pts, color, emoji, phase, pop: 0, wob: 0,
            back: this.add.image(0, 0, "bucket-back").setOrigin(0.5, 1).setTint(color).setDepth(d),
            animal: this.add.image(0, 0, `e-${code(emoji)}`).setDepth(d + 0.1),
            front: this.add.image(0, 0, "bucket-front").setOrigin(0.5, 1).setTint(color).setDepth(d + 0.2),
          };
        });
        this.placeBuckets();
      }

      /** Posisi X ember pada waktu (detik) tertentu. @param {Bucket} b */
      bucketX(b, t) {
        return b.base + b.amp * Math.sin(t * b.spd * Math.PI * 2 * 0.5 + b.phase);
      }

      placeBuckets() {
        for (const b of this.buckets) {
          const X = this.bucketX(b, this.clock);
          const s = (BUCKET_W * F) / b.z / TEX_BUCKET;
          const x = px(X, b.z);
          const y = py(b.z);
          const wob = Math.sin(b.wob * 30) * b.wob * 0.25;
          b.back.setPosition(x, y).setScale(s).setRotation(wob);
          b.front.setPosition(x, y).setScale(s).setRotation(wob);
          // hewan mengintip dari mulut ember; melompat keluar saat kena
          const hop = Math.sin(b.pop * Math.PI) * 150;
          b.animal.setPosition(x, y - (230 - 30 + hop) * s).setScale(s * 1.05).setRotation(wob * 2);
        }
      }

      makeAlin() {
        const a = this.add.sprite(px(ALIN_X, ALIN_Z), py(ALIN_Z), "alin-idle").setOrigin(0.5, 1).setDepth(depthOf(ALIN_Z));
        this.alin = a;
        this.alinBusy = false;
        this.alinPose("idle");
        this.tweens.add({ targets: a, scaleY: { from: a.scaleY, to: a.scaleY * 1.025 }, yoyo: true, repeat: -1, duration: 700, ease: "Sine.easeInOut" });
      }

      alinPose(pose) {
        const a = this.alin;
        if (AlinAnim.pose(this, a, pose, ALIN_H)) return; // pose diam beranimasi (napas & kedip)
        if (a.texture.key !== `alin-${pose}`) a.setTexture(`alin-${pose}`);
        const h = a.frame.realHeight || a.height;
        a.setScale(ALIN_H / h);
      }

      /** Alin ikut senang: melompat (bintang emas) atau tersenyum sebentar. */
      alinCheer(big) {
        if (this.alinBusy) return;
        this.alinBusy = true;
        const a = this.alin;
        const y0 = py(ALIN_Z);
        this.alinPose(big ? "jump-3" : "senang");
        this.tweens.add({
          targets: a, y: y0 - (big ? 130 : 40), duration: big ? 260 : 160, yoyo: true, ease: "Quad.easeOut",
          onComplete: () => {
            a.y = y0;
            this.time.delayedCall(big ? 300 : 500, () => {
              this.alinBusy = false;
              if (this.running) this.alinPose("idle");
            });
          },
        });
      }

      // ---------- pemain ----------
      syncPlayers() {
        if (!this.throwers) return;
        const ids = new Set(players.map((p) => p.pid));
        for (const [pid, t] of this.throwers) {
          if (!ids.has(pid)) {
            t.box.destroy();
            this.throwers.delete(pid);
          }
        }
        const missing = players.filter((p) => !this.textures.exists(`a-${code(p.avatar)}`));
        if (missing.length) {
          for (const p of missing) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 120, height: 120 });
          this.load.once("complete", () => this.syncPlayers());
          this.load.start();
          return;
        }
        const n = players.length;
        players.forEach((p, i) => {
          const X = n > 1 ? -PLAYER_SPAN + (2 * PLAYER_SPAN * i) / (n - 1) : 0;
          let t = this.throwers.get(p.pid);
          if (!t) {
            const color = Phaser.Display.Color.HexStringToColor(p.color).color;
            const box = this.add.container(0, 0).setDepth(depthOf(PLAYER_Z));
            const ring = this.add.graphics();
            ring.fillStyle(0x2b2140, 0.2).fillEllipse(0, 6, 150, 40);
            ring.fillStyle(color, 1).fillEllipse(0, 0, 130, 34);
            const avatar = this.add.image(0, -62, `a-${code(p.avatar)}`).setDisplaySize(112, 112);
            const held = this.add.image(58, -112, "ball").setTint(color).setDisplaySize(58, 58);
            const name = this.add.text(0, 26, p.name, { fontFamily: "'Baloo 2', sans-serif", fontSize: "30px", fontStyle: "800", color: "#ffffff", stroke: "#2b2140", strokeThickness: 8 }).setOrigin(0.5, 0);
            box.add([ring, avatar, held, name]);
            t = { pid: p.pid, X, color, box, held, last: 0 };
            this.throwers.set(p.pid, t);
          }
          t.X = X;
          t.box.setPosition(px(X, PLAYER_Z), py(PLAYER_Z) - 20);
        });
      }

      begin() {
        this.running = true;
        this.elapsed = 0;
        this.goldIn = 8000;
        this.alinBusy = false;
        this.alin.y = py(ALIN_Z);
        this.alinPose("idle");
      }

      halt() {
        this.running = false;
        for (const b of this.balls) {
          b.img.destroy();
          b.shadow.destroy();
        }
        this.balls = [];
        if (this.gold) this.removeGold();
        this.alinBusy = false;
        this.alin.y = py(ALIN_Z);
        this.alinPose("sorak");
      }

      // ---------- lemparan ----------
      throwBall(pid, aim, power) {
        if (!this.running) return;
        const t = this.throwers.get(pid);
        const now = performance.now();
        if (!t || now - t.last < COOLDOWN_MS) return;
        t.last = now;
        aim = clamp(Number(aim) || 0, -1, 1);
        power = clamp(Number(power) || 0, 0, 1);
        const z0 = PLAYER_Z + 0.05;
        let zL = lerp(Z_MIN, Z_MAX, power);
        let XL = t.X + aim * AIM_SLOPE * (zL - z0);
        let hL = 0;
        let T = 0.75 + 0.45 * power;
        // bantuan bidik: cari sasaran terdekat (posisi saat bola tiba); cukup dekat = bola dibelokkan masuk
        /** @type {Bucket | Gold | null} */
        let target = null;
        let goldPicked = false;
        let best = 1;
        const arrive = this.clock + T;
        if (this.gold?.alive) {
          const g = this.gold;
          const gx = this.goldX(g, arrive);
          const d = Math.hypot((XL - gx) / 0.85, (zL - g.z) / 1.5);
          if (d < best) {
            best = d;
            target = g;
            goldPicked = true;
          }
        }
        for (const b of this.buckets) {
          const bx = this.bucketX(b, arrive);
          const d = Math.hypot((XL - bx) / 0.62, (zL - b.z) / (0.22 * b.z + 0.3));
          if (!goldPicked && d < best) {
            best = d;
            target = b;
          }
        }
        if (goldPicked) {
          const g = /** @type {Gold} */ (target);
          zL = g.z;
          XL = this.goldX(g, arrive);
          hL = g.h;
        } else if (target) {
          const b = /** @type {Bucket} */ (target);
          // waktu terbang dihitung ulang untuk jarak ember, lalu posisi ember pada saat itu
          T = 0.75 + 0.45 * clamp((b.z - Z_MIN) / (Z_MAX - Z_MIN), 0, 1);
          zL = b.z;
          XL = this.bucketX(b, this.clock + T);
          hL = RIM_H;
        }
        const img = this.add.image(0, 0, "ball").setTint(t.color);
        const shadow = this.add.image(0, 0, "shadow").setAlpha(0.2);
        this.balls.push({ pid, X0: t.X, z0, h0: HAND_H, XL, zL, hL, T, t: 0, peak: 0.45 + 0.75 * power, target, img, shadow, stage: "fly", spin: (Math.random() - 0.5) * 12 });
        // pelempar: melompat kecil, bola di tangan hilang lalu muncul lagi
        this.tweens.add({ targets: t.box, y: t.box.y - 26, duration: 110, yoyo: true, ease: "Quad.easeOut" });
        t.held.setVisible(false);
        this.time.delayedCall(COOLDOWN_MS, () => {
          t.held.setVisible(true).setScale(0.01);
          this.tweens.add({ targets: t.held, scale: 58 / TEX_BALL, duration: 160, ease: "Back.easeOut" });
        });
      }

      /** @param {Ball} b */
      drawBall(b, X, z, h) {
        const s = (BALL_W * F) / z / TEX_BALL;
        b.img.setPosition(px(X, z), py(z, h)).setScale(s).setDepth(depthOf(z) + 0.15);
        b.shadow.setPosition(px(X, z), py(z)).setScale((s * TEX_BALL) / 120, (s * TEX_BALL) / 120).setAlpha(clamp(0.28 - h * 0.15, 0.05, 0.28)).setDepth(depthOf(z) - 0.05);
      }

      /** @param {Ball} b */
      updateBall(b, dt) {
        b.t += dt;
        if (b.stage === "fly") {
          const u = Math.min(1, b.t / b.T);
          const X = lerp(b.X0, b.XL, u);
          const z = lerp(b.z0, b.zL, u);
          const h = lerp(b.h0, b.hL, u) + 4 * b.peak * u * (1 - u);
          b.img.rotation += b.spin * dt;
          this.drawBall(b, X, z, h);
          if (u >= 1) this.land(b);
        } else if (b.stage === "bounce") {
          // meleset: memantul kecil ke depan lalu memudar
          const u = Math.min(1, b.t / 0.5);
          const z = b.zL + 0.7 * u;
          const h = 0.22 * 4 * u * (1 - u);
          this.drawBall(b, b.XL, z, h);
          b.img.setAlpha(1 - u * u);
          b.shadow.setAlpha((1 - u) * 0.2);
          if (u >= 1) b.stage = "done";
        }
      }

      /** @param {Ball} b */
      land(b) {
        const tg = b.target;
        if (tg && tg === this.gold && this.gold.alive) {
          this.hitGold(b);
          b.stage = "done";
          return;
        }
        if (tg && "front" in tg) {
          this.hitBucket(b, tg);
          b.stage = "done";
          return;
        }
        b.stage = "bounce";
        b.t = 0;
        opts.onBump?.(b.pid);
      }

      /** @param {Ball} ball @param {Bucket} bk */
      hitBucket(ball, bk) {
        const s = (BUCKET_W * F) / bk.z / TEX_BUCKET;
        const x = bk.front.x;
        const y = bk.front.y;
        // bola masuk ember: mengecil ke mulut ember
        ball.shadow.destroy();
        const img = ball.img;
        img.setDepth(bk.animal.depth - 0.05);
        this.tweens.add({ targets: img, y: y - 170 * s, scale: img.scale * 0.5, alpha: 0, duration: 200, onComplete: () => img.destroy() });
        bk.wob = 1;
        this.tweens.add({ targets: bk, wob: 0, duration: 600 });
        bk.pop = 0;
        this.tweens.add({
          targets: bk, pop: 1, duration: 650, ease: "Sine.easeInOut",
          onComplete: () => {
            // kadang hewan lain yang muncul berikutnya
            if (Math.random() < 0.5) {
              bk.emoji = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
              bk.animal.setTexture(`e-${code(bk.emoji)}`);
            }
          },
        });
        this.points(x, y - 330 * s - 40, bk.pts);
        this.burst(x, y - 200 * s, bk.pts > 1 ? 0xffc145 : 0xffffff, bk.pts > 1 ? 14 : 8);
        this.alinCheer(false);
        opts.onCatch?.(ball.pid, bk.pts);
      }

      // ---------- bintang emas ----------
      /** @param {Gold} g */
      goldX(g, t) {
        return g.X + Math.sin((t - g.born) * 0.9) * 0.6;
      }

      spawnGold() {
        const X = (Math.random() - 0.5) * 2;
        const z = 4.2 + Math.random() * 0.8;
        const img = this.add.image(0, 0, `e-${code(GOLD)}`).setDepth(depthOf(z) + 0.3);
        const line = this.add.graphics().setDepth(depthOf(z) + 0.25);
        this.gold = { X, z, h: GOLD_H, born: this.clock, life: 7, alive: true, img, line };
        img.setScale(0.01);
        this.tweens.add({ targets: img, scale: (GOLD_W * F) / z / 160, duration: 400, ease: "Back.easeOut" });
      }

      updateGold() {
        const g = this.gold;
        if (!g) return;
        const age = this.clock - g.born;
        const bob = Math.sin(age * 3) * 0.06;
        const X = this.goldX(g, this.clock);
        const x = px(X, g.z);
        const y = py(g.z, g.h + bob);
        g.img.setPosition(x, y).setRotation(Math.sin(age * 2) * 0.15);
        // tali ke tanah supaya terlihat jaraknya
        g.line.clear().lineStyle(3, 0xffffff, 0.7).lineBetween(x, y + 40, x + Math.sin(age * 2) * 10, py(g.z));
        if (g.alive && age > g.life) {
          // tidak tertangkap: terbang ke atas, tanpa hukuman
          g.alive = false;
          this.tweens.add({ targets: g.img, y: -120, alpha: 0, duration: 1400, ease: "Quad.easeIn", onComplete: () => this.removeGold() });
        }
      }

      /** @param {Ball} ball */
      hitGold(ball) {
        const g = this.gold;
        ball.img.destroy();
        ball.shadow.destroy();
        g.alive = false;
        this.burst(g.img.x, g.img.y, 0xffc145, 22);
        this.points(g.img.x, g.img.y - 60, 3);
        this.alinCheer(true);
        opts.onCatch?.(ball.pid, 3);
        this.tweens.add({ targets: g.img, scale: g.img.scale * 1.8, alpha: 0, duration: 260, onComplete: () => this.removeGold() });
      }

      removeGold() {
        if (!this.gold) return;
        this.gold.img.destroy();
        this.gold.line.destroy();
        this.gold = null;
        this.goldIn = 9000 + Math.random() * 5000;
      }

      // ---------- percikan & angka (objek pakai ulang) ----------
      take(key, make) {
        const list = (this.pools[key] ??= []);
        let o = list.find((x) => !x.visible);
        if (!o) list.push((o = make()));
        return o.setVisible(true).setAlpha(1);
      }
      release(o) {
        o.setVisible(false);
      }
      burst(x, y, color, n = 12) {
        for (let i = 0; i < n; i++) {
          const d = /** @type {Phaser.GameObjects.Image} */ (this.take("dot", () => this.add.image(0, 0, "dot")));
          d.setPosition(x, y).setScale((2 * (7 + Math.random() * 6)) / DOT_PX).setTint(color).setDepth(95);
          const a = Math.random() * Math.PI * 2;
          const r = 70 + Math.random() * 90;
          this.tweens.add({ targets: d, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r - 40, alpha: 0, scale: d.scale * 0.3, duration: 500 + Math.random() * 300, onComplete: () => this.release(d) });
        }
      }
      points(x, y, pts) {
        const t = /** @type {Phaser.GameObjects.Text} */ (
          this.take(`pt${pts}`, () =>
            this.add.text(0, 0, `+${pts}`, { fontFamily: "'Baloo 2', sans-serif", fontSize: `${pts > 1 ? 76 : 60}px`, fontStyle: "800", color: pts > 1 ? "#ffc145" : "#ffffff", stroke: "#2b2140", strokeThickness: 10 }).setOrigin(0.5),
          )
        );
        t.setPosition(x, y).setDepth(96);
        this.tweens.add({ targets: t, y: y - 90, alpha: 0, duration: 850, ease: "Cubic.easeOut", onComplete: () => this.release(t) });
      }

      update() {
        // waktu nyata: di TV lambat bola tetap terbang dengan kecepatan yang benar
        const now = performance.now();
        const dtMs = Math.min(100, this.lastT ? now - this.lastT : 16);
        this.lastT = now;
        const dt = dtMs / 1000;
        this.clock += dt;
        for (const c of this.clouds) {
          c.x += 14 * dt;
          if (c.x > W + 200) c.x = -200;
        }
        this.placeBuckets();
        this.updateGold();
        if (this.running) {
          this.elapsed += dtMs;
          if (!this.gold) {
            this.goldIn -= dtMs;
            if (this.goldIn <= 0) this.spawnGold();
          }
        }
        for (const b of this.balls) this.updateBall(b, dt);
        if (this.balls.some((b) => b.stage === "done")) {
          for (const b of this.balls) {
            if (b.stage !== "done") continue;
            if (b.img.active) b.img.destroy();
            if (b.shadow.active) b.shadow.destroy();
          }
          this.balls = this.balls.filter((b) => b.stage !== "done");
        }
      }
    };
  }

  window.ThrowGame = {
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
          backgroundColor: "#8fd06c",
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
    input() {}, // tidak dipakai (lemparan lewat throwBall)
    throwBall(pid, aim, power) {
      scene?.throwBall(pid, aim, power);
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
      return { running: scene.running, clock: Math.round(scene.clock * 10) / 10, balls: scene.balls.length, gold: !!scene.gold, throwers: scene.throwers.size, objs: scene.children.length, fps: Math.round(scene.game.loop.actualFps) };
    },
    destroy() {
      game?.destroy(true);
      game = null;
      scene = null;
      mounting = null;
    },
  };
})();
