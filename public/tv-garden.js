// Kebun Alin di TV (main bersama): arena Phaser 1920x1080, petak kebun pseudo-3D. Pemain menanam benih (pesan "plant" dari
// server) dan menyiram dengan menggoyang HP (pesan "input" 0..1, sama dengan Tangkap Buah). Penyiram tiap pemain melayang ke
// tanamannya sendiri; tanaman tumbuh (gundukan -> tunas -> kuncup -> mekar). Mekar = +1 untuk penanamnya, kupu-kupu/lebah
// berdatangan. Semua bersama mengisi bilah "kebun penuh"; bila penuh, pelangi muncul (opts.onFull) dan semua dapat bonus.
// Ramah anak: menyiram tanpa menanam = benih ditanam otomatis; tidak ada tanaman layu.
// Lapor ke tv.js lewat opts.onCatch(pid, 1), onFull(), onReady().
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const W = 1920;
  const H = 1080;
  const HZ = 420;
  const F = 600;
  const px = (X, z) => W / 2 + (X * F) / z;
  const py = (z, h = 0) => HZ + ((1 - h) * F) / z;
  const depthOf = (z) => 100 - z * 8;

  const ROW_Z = [1.9, 2.5, 3.2, 4.1, 5.2]; // baris petak (dekat -> jauh)
  const PLOT_X = 1.6; // petak X -1.6..1.6
  const PER_ROW = 7;
  const SEEDS = { matahari: "🌻", tulip: "🌷", stroberi: "🍓" };
  // kepala bunga di TV: emoji 🌻/🌷 sudah membawa batang & daun sendiri (bertabrakan dengan batang yang digambar),
  // jadi kepala matahari & tulip digambar sendiri; stroberi tetap emoji
  const HEAD = { matahari: "head-matahari", tulip: "head-tulip", stroberi: `e-${"🍓".codePointAt(0).toString(16)}` };
  const SEED_IDS = Object.keys(SEEDS);
  const STEM = 0.5; // tinggi batang mekar (satuan dunia)
  const FLOWER = 0.36; // ukuran bunga mekar
  const GROW_MAIN = 0.45; // pertumbuhan/dtk tanaman yang sedang disiram (siraman penuh ±2,2 dtk sampai mekar)
  const GROW_SIDE = 0.08; // tanaman lain milik pemain yang sama ikut tumbuh pelan
  const GATE = 0.12;
  const STALE_MS = 700;
  const MAX_GROWING = 3; // tanaman belum mekar per pemain (supaya tidak hanya menanam terus)
  const AUTO_PLANT_MS = 1200;
  const MAX_FLIERS = 10;
  const DOT_PX = 64;
  const ALIN_POSES = ["idle", "senang", "jump-3", "sorak", "kagum"];
  const ALIN_X = -2.15;
  const ALIN_Z = 1.7;
  const ALIN_H = 270;
  const code = (e) => Array.from(e).filter((c) => c !== "️").map((c) => c.codePointAt(0).toString(16)).join("-");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (t) => 1 - (1 - t) * (1 - t);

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
  let players = [];
  const levels = new Map(); // pid -> {v, at}
  let targetOverride = null; // hanya untuk pengujian: debug({target})

  /**
   * @typedef {{ X: number, z: number, plant: Plant | null }} Spot
   * @typedef {{ spot: Spot, pid: string, seed: string, g: number, shown: number, bloomed: boolean, born: number,
   *   mound: Phaser.GameObjects.Image, stem: Phaser.GameObjects.Image, leaves: Phaser.GameObjects.Image,
   *   bud: Phaser.GameObjects.Image, flower: Phaser.GameObjects.Image }} Plant
   * @typedef {{ pid: string, home: number, color: number, can: Phaser.GameObjects.Container, x: number, y: number,
   *   tilt: number, v: number, dropIn: number, lastAuto: number }} Gardener
   * @typedef {{ img: Phaser.GameObjects.Image, X: number, z: number, h: number, tx: number, tz: number, th: number,
   *   t: number, phase: number }} Flier
   */

  function makeScene() {
    return class GardenScene extends Phaser.Scene {
      constructor() {
        super("garden");
      }

      preload() {
        for (const e of ["🍓", "🦋", "🐝", "🌼"]) this.load.svg(`e-${code(e)}`, `${BASE}emoji/${code(e)}.svg`, { width: 160, height: 160 });
        for (const p of ALIN_POSES) this.load.image(`alin-${p}`, `${BASE}alin/${p}.webp`);
        AlinAnim.preload(this, ["idle", "sorak", "senang"]);
        for (const p of players) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 80, height: 80 });
      }

      create() {
        scene = this;
        /** @type {Record<string, any[]>} */
        this.pools = {};
        this.running = false;
        this.clock = 0;
        this.blooms = 0;
        this.full = false;
        /** @type {Spot[]} */
        this.spots = [];
        ROW_Z.forEach((z) => {
          for (let i = 0; i < PER_ROW; i++) this.spots.push({ X: -PLOT_X + (2 * PLOT_X * (i + 0.5)) / PER_ROW, z, plant: null });
        });
        /** @type {Plant[]} */
        this.plants = [];
        /** @type {Map<string, Gardener>} */
        this.gardeners = new Map();
        /** @type {Flier[]} */
        this.fliers = [];
        this.makeTextures();
        this.drawWorld();
        this.makeHud();
        this.makeAlin();
        this.syncPlayers();
        if (pendingStart) {
          pendingStart = false;
          this.begin();
        }
        opts.onReady?.();
      }

      get target() {
        return targetOverride ?? clamp(6 + 5 * players.length, 10, 30);
      }

      makeTextures() {
        const g = this.make.graphics({}, false);
        const tex = (key, w, h, draw) => {
          if (this.textures.exists(key)) return;
          g.clear();
          draw();
          g.generateTexture(key, w, h);
        };
        tex("dot", DOT_PX, DOT_PX, () => g.fillStyle(0xffffff, 1).fillCircle(DOT_PX / 2, DOT_PX / 2, DOT_PX / 2 - 1));
        tex("cloud", 300, 100, () => g.fillStyle(0xffffff, 0.95).fillEllipse(150, 50, 220, 80).fillEllipse(80, 60, 140, 70).fillEllipse(220, 62, 150, 66));
        tex("tree", 300, 380, () => {
          g.fillStyle(0x000000, 0.12).fillEllipse(150, 372, 200, 26);
          g.fillStyle(0x8a5a32, 1).fillRect(134, 220, 32, 152);
          g.fillStyle(0x4fa646, 1).fillCircle(150, 160, 118);
          g.fillStyle(0x5cb852, 1).fillCircle(95, 190, 70).fillCircle(210, 185, 72).fillCircle(150, 95, 70);
        });
        // gundukan tanah tempat benih (alas = tepi bawah tekstur)
        tex("mound", 160, 60, () => {
          g.fillStyle(0x6b4423, 1).fillEllipse(80, 38, 156, 44);
          g.fillStyle(0x8a5a32, 1).fillEllipse(80, 30, 120, 30);
          g.fillStyle(0xa9713f, 1).fillEllipse(68, 24, 50, 10);
        });
        tex("stem", 16, 100, () => g.fillStyle(0x3f9b3a, 1).fillRoundedRect(3, 0, 10, 100, 5));
        // dua daun (alas = tengah bawah)
        tex("leaves", 160, 80, () => {
          g.fillStyle(0x58b947, 1);
          g.fillEllipse(50, 48, 86, 34).fillEllipse(110, 48, 86, 34);
          g.fillStyle(0x4aa63b, 1).fillEllipse(56, 52, 60, 12).fillEllipse(104, 52, 60, 12);
          g.fillStyle(0x3f9b3a, 1).fillRect(74, 50, 12, 30);
        });
        tex("bud", 60, 70, () => {
          g.fillStyle(0x58b947, 1).fillEllipse(30, 42, 44, 50);
          g.fillStyle(0xff8fab, 1).fillEllipse(30, 22, 22, 26);
          g.fillStyle(0x58b947, 1).fillTriangle(10, 40, 30, 14, 22, 44).fillTriangle(50, 40, 30, 14, 38, 44);
        });
        // kepala bunga matahari: 14 kelopak kuning + tengah cokelat berbintik
        tex("head-matahari", 160, 160, () => {
          for (let i = 0; i < 14; i++) {
            const a = (i * Math.PI * 2) / 14;
            g.fillStyle(i % 2 ? 0xffc145 : 0xffd43b, 1);
            g.fillEllipse(80 + Math.cos(a) * 46, 80 + Math.sin(a) * 46, 44, 44);
          }
          g.fillStyle(0x7a4a20, 1).fillCircle(80, 80, 36);
          g.fillStyle(0x5e3816, 1);
          for (let i = 0; i < 10; i++) g.fillCircle(80 + Math.cos(i * 2.4) * (8 + (i % 3) * 8), 80 + Math.sin(i * 2.4) * (8 + (i % 3) * 8), 4);
          g.fillStyle(0xffffff, 0.25).fillEllipse(68, 66, 22, 12);
        });
        // kepala tulip: tiga kelopak membentuk cawan
        tex("head-tulip", 160, 160, () => {
          g.fillStyle(0xe8457a, 1).fillEllipse(54, 84, 62, 100).fillEllipse(106, 84, 62, 100);
          g.fillStyle(0xff6f9e, 1).fillEllipse(80, 88, 66, 110);
          g.fillStyle(0xff6f9e, 1).fillTriangle(24, 60, 46, 20, 60, 70).fillTriangle(136, 60, 114, 20, 100, 70);
          g.fillStyle(0xffffff, 0.3).fillEllipse(70, 70, 14, 40);
        });
        // penyiram: badan + corong ke kiri (ujung corong di (8, 40))
        tex("can", 220, 160, () => {
          g.fillStyle(0xffffff, 1);
          g.fillPoints([{ x: 8, y: 34 }, { x: 22, y: 26 }, { x: 96, y: 92 }, { x: 84, y: 112 }], true); // corong
          g.fillRect(0, 26, 28, 18);
          g.fillRoundedRect(80, 50, 120, 100, 18); // badan
          g.lineStyle(14, 0xffffff, 1);
          g.beginPath();
          g.arc(140, 54, 44, Math.PI, 0);
          g.strokePath(); // pegangan
          g.fillStyle(0xd6d6d6, 1).fillRect(170, 56, 26, 90);
          g.fillStyle(0xe8e8e8, 1).fillRect(86, 120, 110, 12);
        });
        g.destroy();
        if (!this.textures.exists("garden-sky")) {
          const t = this.textures.createCanvas("garden-sky", W, HZ + 2);
          const c = t.getContext();
          const grad = c.createLinearGradient(0, 0, 0, HZ);
          grad.addColorStop(0, "#7fc6ff");
          grad.addColorStop(1, "#fff4e0");
          c.fillStyle = grad;
          c.fillRect(0, 0, W, HZ + 2);
          c.fillStyle = "rgba(255, 243, 184, 0.5)";
          c.beginPath();
          c.arc(1500, 120, 120, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = "#ffe27a";
          c.beginPath();
          c.arc(1500, 120, 82, 0, Math.PI * 2);
          c.fill();
          t.refresh();
        }
      }

      drawWorld() {
        this.add.image(0, 0, "garden-sky").setOrigin(0, 0).setDepth(0);
        this.clouds = [0, 1, 2].map((i) => this.add.image(300 + i * 640, 120 + (i % 2) * 90, "cloud").setDepth(1).setScale(1 - i * 0.12));
        // pelangi melengkung di belakang bukit (kaki-kakinya tertutup bukit), muncul saat kebun penuh
        const rb = this.add.graphics().setDepth(1.5).setAlpha(0);
        [0xff6b6b, 0xffa94d, 0xffe066, 0x69db7c, 0x4dabf7, 0x9775fa].forEach((c, i) => {
          rb.lineStyle(30, c, 1);
          rb.beginPath();
          rb.arc(W / 2, HZ + 80, 660 - i * 30, Math.PI, 0);
          rb.strokePath();
        });
        this.rainbow = rb;
        const g = this.add.graphics().setDepth(2);
        g.fillStyle(0xc9e8b0, 1);
        for (let x = -200; x <= W + 200; x += 360) g.fillEllipse(x, HZ + 30, 560, 180);
        g.fillStyle(0x9bd77a, 1).fillRect(0, HZ, W, H - HZ);
        for (let z = 14, k = 0; z > 0.9; z /= 1.3, k++) {
          const y1 = py(z);
          const y2 = Math.min(H, py(z / 1.3));
          if (k % 2) g.fillStyle(0x92cf72, 1).fillRect(0, y1, W, y2 - y1);
        }
        g.fillGradientStyle(0xfff4e0, 0xfff4e0, 0x9bd77a, 0x9bd77a, 0.9, 0.9, 0, 0).fillRect(0, HZ, W, 50);
        // petak tanah (trapesium berperspektif) + alur tiap baris
        const z0 = ROW_Z[0] - 0.35;
        const z1 = ROW_Z[ROW_Z.length - 1] + 0.6;
        const X = PLOT_X + 0.3;
        g.fillStyle(0x8a5a32, 1).fillPoints([{ x: px(-X, z0), y: py(z0) }, { x: px(X, z0), y: py(z0) }, { x: px(X, z1), y: py(z1) }, { x: px(-X, z1), y: py(z1) }], true);
        g.fillStyle(0x7a4e2a, 1);
        for (const z of ROW_Z) {
          const h = 26 / z;
          g.fillPoints([{ x: px(-X + 0.1, z) , y: py(z) - h }, { x: px(X - 0.1, z), y: py(z) - h }, { x: px(X - 0.1, z), y: py(z) + h }, { x: px(-X + 0.1, z), y: py(z) + h }], true);
        }
        // pagar kayu kecil di tepi depan petak
        g.lineStyle(10, 0xc58a52, 1).lineBetween(px(-X, z0), py(z0) - 30, px(X, z0), py(z0) - 30);
        for (let i = 0; i <= 12; i++) {
          const xx = px(-X + (2 * X * i) / 12, z0);
          g.fillStyle(0xd99a5e, 1).fillRect(xx - 7, py(z0) - 60, 14, 64);
        }
        for (const [Xt, z] of [[-3.8, 9], [3.6, 8], [-3.4, 6.2], [3.3, 5.2], [3.4, 3.4]]) {
          this.add.image(px(Xt, z), py(z), "tree").setOrigin(0.5, 1).setScale(1.9 / z).setDepth(depthOf(z));
        }
      }

      // ---------- bilah "kebun penuh" (atas tengah) ----------
      makeHud() {
        this.hud = this.add.graphics().setDepth(99);
        this.hudIcon = this.add.image(W / 2 - 330, 70, `e-${code("🌼")}`).setDisplaySize(84, 84).setDepth(99.2);
        this.hudText = this.add.text(W / 2 + 300, 70, "", { fontFamily: "'Baloo 2', sans-serif", fontSize: "44px", fontStyle: "800", color: "#2b2140" }).setOrigin(0.5).setDepth(99.2);
        this.drawHud();
      }
      drawHud() {
        const g = this.hud;
        const w = 520;
        const x0 = W / 2 - 280;
        const k = clamp(this.blooms / this.target, 0, 1);
        g.clear();
        g.fillStyle(0xffffff, 1).fillRoundedRect(W / 2 - 390, 24, 780, 92, 46);
        g.fillStyle(0xf1e6d6, 1).fillRoundedRect(x0, 52, w, 36, 18);
        if (k > 0) g.fillStyle(this.full ? 0xffc145 : 0x4fbf73, 1).fillRoundedRect(x0, 52, Math.max(36, w * k), 36, 18);
        this.hudText.setText(`${Math.min(this.blooms, this.target)}/${this.target}`);
      }

      makeAlin() {
        const a = this.add.sprite(px(ALIN_X, ALIN_Z), py(ALIN_Z), "alin-idle").setOrigin(0.5, 1).setDepth(depthOf(ALIN_Z));
        this.alin = a;
        this.alinBusy = false;
        this.cheerAt = 0;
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
      alinCheer(big) {
        if (this.alinBusy || (!big && this.clock - this.cheerAt < 1.5)) return;
        this.cheerAt = this.clock;
        this.alinBusy = true;
        const a = this.alin;
        const y0 = py(ALIN_Z);
        this.alinPose(big ? "jump-3" : "senang");
        this.tweens.add({
          targets: a, y: y0 - (big ? 130 : 30), duration: big ? 260 : 150, yoyo: true, repeat: big ? 2 : 0, ease: "Quad.easeOut",
          onComplete: () => {
            a.y = y0;
            this.time.delayedCall(big ? 400 : 500, () => {
              this.alinBusy = false;
              this.alinPose(this.full ? "sorak" : this.running ? "kagum" : "idle");
            });
          },
        });
      }

      // ---------- pemain: penyiram berlogo hewan ----------
      syncPlayers() {
        if (!this.gardeners) return;
        const ids = new Set(players.map((p) => p.pid));
        for (const [pid, gd] of this.gardeners) {
          if (!ids.has(pid)) {
            gd.can.destroy();
            this.gardeners.delete(pid);
          }
        }
        const missing = players.filter((p) => !this.textures.exists(`a-${code(p.avatar)}`));
        if (missing.length) {
          for (const p of missing) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 80, height: 80 });
          this.load.once("complete", () => this.syncPlayers());
          this.load.start();
          return;
        }
        const n = players.length;
        players.forEach((p, i) => {
          const home = n > 1 ? -1.3 + (2.6 * i) / (n - 1) : 0;
          let gd = this.gardeners.get(p.pid);
          if (!gd) {
            const color = Phaser.Display.Color.HexStringToColor(p.color).color;
            const can = this.add.container(0, 0).setDepth(97);
            const body = this.add.image(0, 0, "can").setOrigin(8 / 220, 40 / 160).setTint(color);
            const badge = this.add.image(140, 100 - 40, `a-${code(p.avatar)}`).setDisplaySize(70, 70);
            can.add([body, badge]);
            const sx = px(home, ROW_Z[0] - 0.2);
            const sy = py(ROW_Z[0] - 0.2, 1.05);
            gd = { pid: p.pid, home, color, can, x: sx, y: sy, tilt: 0, v: 0, dropIn: 0, lastAuto: -9 };
            can.setPosition(sx, sy);
            this.gardeners.set(p.pid, gd);
          }
          gd.home = home;
        });
      }

      begin() {
        this.running = true;
        this.alinBusy = false;
        this.alin.y = py(ALIN_Z);
        this.alinPose("kagum");
        levels.clear();
      }

      halt() {
        this.running = false;
        this.alinBusy = false;
        this.alin.y = py(ALIN_Z);
        this.alinPose("sorak");
        for (const gd of this.gardeners.values()) gd.v = 0;
      }

      // ---------- menanam ----------
      plant(pid, seed) {
        if (!this.running || !this.gardeners.has(pid)) return false;
        if (this.plants.filter((p) => p.pid === pid && !p.bloomed).length >= MAX_GROWING) return false;
        // petak kosong: baris depan lebih dulu, acak di antara 6 terdepan
        const empty = this.spots.filter((s) => !s.plant).sort((a, b) => a.z - b.z);
        if (!empty.length) return false;
        const spot = empty[Math.floor(Math.random() * Math.min(6, empty.length))];
        if (!SEEDS[seed]) seed = SEED_IDS[Math.floor(Math.random() * SEED_IDS.length)];
        const z = spot.z;
        const d = depthOf(z);
        const x = px(spot.X, z);
        const y = py(z);
        const s = 1 / z;
        /** @type {Plant} */
        const pl = {
          spot, pid, seed, g: 0.02, shown: -1, bloomed: false, born: this.clock,
          mound: this.add.image(x, y + 6 * s, "mound").setOrigin(0.5, 0.85).setDisplaySize((0.36 * F) / z, (0.135 * F) / z).setDepth(d),
          stem: this.add.image(x, y, "stem").setOrigin(0.5, 1).setDepth(d + 0.01).setVisible(false),
          leaves: this.add.image(x, y, "leaves").setOrigin(0.5, 1).setDepth(d + 0.02).setVisible(false),
          bud: this.add.image(x, y, "bud").setOrigin(0.5, 0.7).setDepth(d + 0.03).setVisible(false),
          flower: this.add.image(x, y, HEAD[seed]).setOrigin(0.5, seed === "tulip" ? 0.75 : 0.5).setDepth(d + 0.04).setVisible(false),
        };
        spot.plant = pl;
        this.plants.push(pl);
        // gundukan muncul memantul + percikan tanah
        const m = pl.mound;
        const full = m.scaleY;
        m.setScale(m.scaleX, 0.01);
        this.tweens.add({ targets: m, scaleY: full, duration: 300, ease: "Back.easeOut" });
        this.burst(x, y - 10 * s * 6, 0x8a5a32, 6, 30 / z + 10);
        return true;
      }

      /** Gambar ulang tanaman sesuai pertumbuhannya (hanya bila berubah). @param {Plant} p */
      drawPlant(p) {
        const sway = Math.sin(this.clock * 1.6 + p.spot.X * 3) * 0.05;
        if (p.bloomed) {
          p.flower.setRotation(sway);
          p.stem.setRotation(sway * 0.4);
          return;
        }
        if (Math.abs(p.g - p.shown) < 0.004) return;
        p.shown = p.g;
        const z = p.spot.z;
        const x = px(p.spot.X, z);
        const y = py(z);
        const sc = F / z;
        const g = p.g;
        const stemH = STEM * sc * ease(clamp((g - 0.2) / 0.8, 0, 1));
        p.stem.setVisible(g > 0.2).setPosition(x, y).setDisplaySize(0.04 * sc, Math.max(1, stemH));
        const lv = g < 0.2 ? 0 : 0.45 + 0.55 * clamp((g - 0.2) / 0.5, 0, 1);
        p.leaves.setVisible(g > 0.12).setPosition(x, y - stemH * 0.35).setDisplaySize(0.3 * sc * Math.max(lv, 0.35), 0.15 * sc * Math.max(lv, 0.35));
        const bk = clamp((g - 0.55) / 0.45, 0, 1);
        p.bud.setVisible(g > 0.55).setPosition(x, y - stemH).setDisplaySize(0.13 * sc * (0.5 + bk * 0.5), 0.15 * sc * (0.5 + bk * 0.5));
        p.flower.setPosition(x, y - stemH);
      }

      /** @param {Plant} p */
      bloom(p) {
        p.bloomed = true;
        p.g = 1;
        p.bud.setVisible(false);
        const z = p.spot.z;
        const size = (FLOWER * F) / z;
        p.flower.setVisible(true).setDisplaySize(1, 1);
        this.tweens.add({ targets: p.flower, displayWidth: size, displayHeight: size, duration: 420, ease: "Back.easeOut" });
        this.burst(p.flower.x, p.flower.y, 0xffe066, 10, size * 0.5);
        this.points(p.flower.x, p.flower.y - size * 0.7);
        opts.onCatch?.(p.pid, 1);
        this.blooms++;
        this.drawHud();
        this.alinCheer(false);
        if (this.blooms % 2 === 1) this.addFlier(p);
        if (!this.full && this.blooms >= this.target) this.gardenFull();
      }

      gardenFull() {
        this.full = true;
        this.drawHud();
        this.tweens.add({ targets: this.rainbow, alpha: 0.85, duration: 1500 });
        for (let i = 0; i < 4; i++) this.time.delayedCall(i * 250, () => this.addFlier(this.plants[Math.floor(Math.random() * this.plants.length)]));
        this.alinBusy = false;
        this.alinCheer(true);
        opts.onFull?.();
      }

      // ---------- kupu-kupu & lebah ----------
      /** @param {Plant | undefined} near */
      addFlier(near) {
        if (this.fliers.length >= MAX_FLIERS) return;
        const e = Math.random() < 0.6 ? "🦋" : "🐝";
        const fromLeft = Math.random() < 0.5;
        const img = this.add.image(0, 0, `e-${code(e)}`);
        const f = { img, X: fromLeft ? -4 : 4, z: 3, h: 1.3, tx: 0, tz: 3, th: 0.8, t: 0, phase: Math.random() * 6 };
        this.pickFlierTarget(f, near);
        this.fliers.push(f);
      }
      /** @param {Flier} f @param {Plant} [near] */
      pickFlierTarget(f, near) {
        const bloomed = this.plants.filter((p) => p.bloomed);
        const p = near?.bloomed ? near : bloomed[Math.floor(Math.random() * bloomed.length)];
        if (!p) return;
        f.tx = p.spot.X;
        f.tz = p.spot.z;
        f.th = STEM + FLOWER * 0.6;
        f.t = 0;
      }

      // ---------- percikan & angka ----------
      /** @returns {any} objek dari kolam pakai ulang */
      take(key, make) {
        const list = (this.pools[key] ??= []);
        let o = list.find((x) => !x.visible);
        if (!o) list.push((o = make()));
        return o.setVisible(true).setAlpha(1);
      }
      burst(x, y, color, n, spread) {
        for (let i = 0; i < n; i++) {
          const d = this.take("dot", () => this.add.image(0, 0, "dot"));
          d.setPosition(x, y).setScale((2 * (5 + Math.random() * 5)) / DOT_PX).setTint(color).setDepth(96);
          const a = Math.random() * Math.PI * 2;
          const r = spread + Math.random() * 50;
          this.tweens.add({ targets: d, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r - 30, alpha: 0, scale: d.scale * 0.3, duration: 450 + Math.random() * 250, onComplete: () => d.setVisible(false) });
        }
      }
      points(x, y) {
        const t = this.take("pt", () => this.add.text(0, 0, "+1", { fontFamily: "'Baloo 2', sans-serif", fontSize: "56px", fontStyle: "800", color: "#ffffff", stroke: "#2b2140", strokeThickness: 10 }).setOrigin(0.5));
        t.setPosition(x, y).setDepth(98);
        this.tweens.add({ targets: t, y: y - 80, alpha: 0, duration: 800, ease: "Cubic.easeOut", onComplete: () => t.setVisible(false) });
      }
      /** Tetes air dari corong penyiram ke tanaman. */
      drop(x, y, toY) {
        const d = this.take("drop", () => this.add.image(0, 0, "dot"));
        d.setPosition(x + (Math.random() - 0.5) * 16, y).setScale(14 / DOT_PX, 22 / DOT_PX).setTint(0x4fb3ff).setDepth(96.5);
        this.tweens.add({ targets: d, y: toY, duration: Math.max(150, (toY - y) * 1.6), ease: "Quad.easeIn", onComplete: () => d.setVisible(false) });
      }

      // ---------- tiap frame ----------
      update() {
        const now = performance.now();
        const dtMs = Math.min(100, this.lastT ? now - this.lastT : 16);
        this.lastT = now;
        const dt = dtMs / 1000;
        this.clock += dt;
        for (const c of this.clouds) {
          c.x += 14 * dt;
          if (c.x > W + 200) c.x = -200;
        }
        for (const gd of this.gardeners.values()) this.updateGardener(gd, now, dt);
        for (const p of this.plants) this.drawPlant(p);
        for (const f of this.fliers) {
          f.t += dt;
          const k = Math.min(1, dt * 1.2);
          f.X += (f.tx - f.X) * k;
          f.z += (f.tz - f.z) * k;
          f.h += (f.th - f.h) * k;
          const flutter = Math.sin(this.clock * 9 + f.phase) * 0.06;
          const x = px(f.X + Math.sin(this.clock * 1.7 + f.phase) * 0.15, f.z);
          const y = py(f.z, f.h + flutter + 0.05);
          const s = (0.22 * F) / f.z;
          f.img.setPosition(x, y).setDisplaySize(s * (0.8 + Math.abs(Math.sin(this.clock * 14 + f.phase)) * 0.2), s).setDepth(depthOf(f.z) + 0.2);
          if (f.t > 3 + (f.phase % 2)) this.pickFlierTarget(f);
        }
      }

      /** @param {Gardener} gd */
      updateGardener(gd, now, dt) {
        const l = levels.get(gd.pid);
        const raw = l && now - l.at < STALE_MS ? l.v : 0;
        gd.v += ((raw > GATE ? raw : 0) - gd.v) * Math.min(1, dt * 10);
        let target = null;
        if (this.running) {
          const mine = this.plants.filter((p) => p.pid === gd.pid && !p.bloomed);
          target = mine[0] ?? null;
          // menyiram tanpa tanaman: benih ditanam sendiri (Alin cukup menggoyang HP)
          if (!target && gd.v > 0.3 && this.clock - gd.lastAuto > AUTO_PLANT_MS / 1000) {
            gd.lastAuto = this.clock;
            this.plant(gd.pid, null);
          }
          if (target && gd.v > GATE) {
            target.g = Math.min(1, target.g + gd.v * GROW_MAIN * dt);
            for (const o of mine) if (o !== target) o.g = Math.min(0.95, o.g + gd.v * GROW_SIDE * dt);
            if (target.g >= 1) this.bloom(target);
          }
        }
        // penyiram melayang ke atas tanaman sasaran (atau ke tempatnya bila tidak ada)
        let tx;
        let ty;
        let topY;
        if (target) {
          const z = target.spot.z;
          const stemH = STEM * (F / z) * ease(clamp((target.g - 0.2) / 0.8, 0, 1));
          topY = py(z) - stemH;
          tx = px(target.spot.X, z) + 6;
          ty = topY - 150 - 160 / z;
        } else {
          tx = px(gd.home, ROW_Z[0] - 0.2);
          ty = py(ROW_Z[0] - 0.2, 1.05);
          topY = null;
        }
        const k = Math.min(1, dt * 4);
        gd.x += (tx - gd.x) * k;
        gd.y += (ty - gd.y) * k;
        const tilt = gd.v > GATE ? -0.55 : 0;
        gd.tilt += (tilt - gd.tilt) * Math.min(1, dt * 8);
        gd.can.setPosition(gd.x, gd.y + Math.sin(this.clock * 2 + gd.home) * 6).setRotation(gd.tilt);
        if (gd.v > GATE && topY != null && Math.abs(tx - gd.x) < 40) {
          gd.dropIn -= dt * (8 + 22 * gd.v);
          while (gd.dropIn <= 0) {
            gd.dropIn += 1;
            this.drop(gd.can.x, gd.can.y + 10, topY - 4);
          }
        }
      }
    };
  }

  window.GardenGame = {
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
          backgroundColor: "#9bd77a",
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
    /** Kerasnya siraman 0..1 (goyang HP / tekan-tahan). */
    input(pid, x) {
      levels.set(pid, { v: clamp(Number(x) || 0, 0, 1), at: performance.now() });
    },
    plant(pid, seed) {
      return scene ? scene.plant(pid, seed) : false;
    },
    start() {
      if (scene) scene.begin();
      else pendingStart = true;
    },
    stop() {
      pendingStart = false;
      scene?.halt();
    },
    /** Keadaan arena; `set.target` (pengujian) mengganti target kebun penuh. */
    debug(set) {
      if (set && "target" in set) targetOverride = set.target;
      if (!scene) return { scene: false, pendingStart };
      return { running: scene.running, blooms: scene.blooms, target: scene.target, full: scene.full, plants: scene.plants.length, fliers: scene.fliers.length, objs: scene.children.length, fps: Math.round(scene.game.loop.actualFps) };
    },
    destroy() {
      game?.destroy(true);
      game = null;
      scene = null;
      mounting = null;
      levels.clear();
    },
  };
})();
