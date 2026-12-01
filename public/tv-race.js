// Balap Putri di TV: arena Phaser 1920x1080. Jalan pelangi bergulir ke atas menuju istana; tiap pemain punya kereta
// kencana yang melaju sendiri dan dibelokkan dengan setir HP (pesan "input" -1..1 = kecepatan belok).
// Ramah anak: tidak ada tabrakan antar kereta, rintangan hanya memperlambat sebentar, yang tertinggal dipercepat,
// semua pasti sampai istana. Lapor ke tv.js lewat opts.onCatch(pid, pts), onFinish(pid, place), onAllDone().
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const W = 1920;
  const H = 1080;
  const ROAD_L = 430;
  const ROAD_R = 1490;
  const Y0 = 720; // posisi layar untuk jarak kamera
  const TRACK = 34000; // panjang jalan (±63 dtk pada kecepatan dasar)
  const BASE_SPEED = 540; // px/dtk
  const STEER_SPEED = 950; // px/dtk saat setir penuh
  const MAX_GAP = 720; // jarak terjauh pemain terakhir di belakang yang terdepan
  const CAR_W = 150;

  // ---- Ganti gambar dengan sprite: isi path (relatif ke public/), mis. "race/kereta.webp". null = digambar kode. ----
  // kereta: tampak belakang, menghadap atas, ±300x340, warna dasar putih/terang (diberi warna pemain lewat tint).
  // putri: kepala/badan putri yang duduk di kereta (±200x200); bila diisi, hewan pemain tampil kecil di sampingnya.
  // istana: gerbang istana selebar jalan (±1200x700). latar: ubin latar 1920x1024 yang bisa diulang vertikal.
  const SPRITES = { kereta: null, putri: null, istana: null, latar: null };

  const ITEM = {
    star: { emoji: "⭐", pts: 1, size: 96 },
    heart: { emoji: "💖", pts: 1, size: 96 },
    crown: { emoji: "👑", pts: 3, size: 120 },
  };
  const MEDALS = ["🥇", "🥈", "🥉", "🏅"];
  const RUN_FW = 223;
  const RUN_FH = 250;
  const code = (e) => Array.from(e).filter((c) => c !== "️").map((c) => c.codePointAt(0).toString(16)).join("-");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function loadPhaser() {
    if (window.Phaser) return Promise.resolve();
    if (!window.__phaserLoading) {
      window.__phaserLoading = new Promise((ok, fail) => {
        const s = document.createElement("script");
        s.src = `${BASE}vendor/phaser.min.js`;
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
  const steer = new Map(); // pid -> -1..1

  function makeScene() {
    return class RaceScene extends Phaser.Scene {
      constructor() {
        super("race");
      }

      preload() {
        const emojis = [...Object.values(ITEM).map((i) => i.emoji), ...MEDALS, "🏰", "✨", "👑"];
        for (const e of emojis) this.load.svg(`e-${code(e)}`, `${BASE}emoji/${code(e)}.svg`, { width: 128, height: 128 });
        for (const p of players) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 110, height: 110 });
        for (const pose of ["idle", "jump-3", "sorak"]) this.load.image(`alin-${pose}`, `${BASE}alin/${pose}.webp`);
        this.load.spritesheet("alin-run", `${BASE}alin/run-strip.webp`, { frameWidth: RUN_FW, frameHeight: RUN_FH });
        for (const [k, path] of Object.entries(SPRITES)) if (path) this.load.image(`sp-${k}`, `${BASE}${path}`);
      }

      create() {
        scene = this;
        this.running = false;
        this.camD = 0;
        this.makeTextures();
        this.bg = this.add.tileSprite(0, 0, W, H, SPRITES.latar ? "sp-latar" : "bg").setOrigin(0, 0);
        this.startLine = this.add.image(W / 2, 0, "checker").setDepth(1);
        this.finishLine = this.add.image(W / 2, 0, "checker").setDepth(1);
        this.castle = this.add.image(W / 2, 0, SPRITES.istana ? "sp-istana" : "castle").setOrigin(0.5, 1).setDepth(2);
        if (SPRITES.istana) this.castle.setDisplaySize(ROAD_R - ROAD_L + 160, (ROAD_R - ROAD_L + 160) * (this.castle.height / this.castle.width));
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
        const g = this.make.graphics({ add: false });
        if (!SPRITES.latar && !this.textures.exists("bg")) {
          const TH = 1024;
          g.fillStyle(0x93d46f, 1).fillRect(0, 0, W, TH);
          // rumput bertekstur + bunga kecil
          for (let i = 0; i < 260; i++) {
            const x = Math.random() < 0.5 ? Math.random() * (ROAD_L - 60) : ROAD_R + 60 + Math.random() * (W - ROAD_R - 60);
            const y = Math.random() * TH;
            if (i % 3) g.fillStyle(0x84c862, 1).fillEllipse(x, y, 26, 10);
            else {
              const c = [0xff8fc4, 0xfff27a, 0xffffff, 0xc9a6ff][i % 4];
              g.fillStyle(c, 1).fillCircle(x, y, 7).fillStyle(0xffd34d, 1).fillCircle(x, y, 3);
            }
          }
          // pohon permen kapas di kiri-kanan
          for (const [x, y, s] of [[170, 140, 1], [300, 620, 0.8], [1700, 360, 1], [1790, 860, 0.85], [110, 900, 0.7]]) {
            g.fillStyle(0x000000, 0.1).fillEllipse(x + 10, y + 70 * s, 150 * s, 40 * s);
            g.fillStyle(0xb07b4f, 1).fillRect(x - 10 * s, y, 20 * s, 70 * s);
            g.fillStyle(0xffa8d6, 1).fillCircle(x, y - 20 * s, 72 * s);
            g.fillStyle(0xffc4e4, 1).fillCircle(x - 30 * s, y - 40 * s, 40 * s);
          }
          // tepi pelangi
          const rainbow = [0xff6b6b, 0xffa94d, 0xffe066, 0x69db7c, 0x4dabf7, 0x9775fa];
          rainbow.forEach((c, i) => {
            g.fillStyle(c, 1).fillRect(ROAD_L - 60 + i * 10, 0, 10, TH);
            g.fillStyle(c, 1).fillRect(ROAD_R + 50 - i * 10, 0, 10, TH);
          });
          // jalan
          g.fillStyle(0xffe1ef, 1).fillRect(ROAD_L, 0, ROAD_R - ROAD_L, TH);
          g.fillStyle(0xffd2e7, 1);
          for (let y = 0; y < TH; y += 128) g.fillRect(ROAD_L, y, ROAD_R - ROAD_L, 64);
          // garis lajur putus-putus berbentuk hati kecil
          const lanes = 4;
          for (let l = 1; l < lanes; l++) {
            const x = ROAD_L + ((ROAD_R - ROAD_L) * l) / lanes;
            for (let y = 32; y < TH; y += 128) {
              g.fillStyle(0xffffff, 0.9).fillCircle(x - 9, y, 11).fillCircle(x + 9, y, 11);
              g.fillTriangle(x - 20, y + 4, x + 20, y + 4, x, y + 28);
            }
          }
          g.generateTexture("bg", W, TH);
          g.clear();
        }
        if (!this.textures.exists("checker")) {
          const cw = ROAD_R - ROAD_L;
          for (let x = 0, i = 0; x < cw; x += 40, i++) {
            g.fillStyle(i % 2 ? 0xffffff : 0x2b2140, 1).fillRect(x, 0, 40, 30);
            g.fillStyle(i % 2 ? 0x2b2140 : 0xffffff, 1).fillRect(x, 30, 40, 30);
          }
          g.generateTexture("checker", cw, 60);
          g.clear();
        }
        if (!SPRITES.istana && !this.textures.exists("castle")) {
          const cw = 1200;
          const ch = 700;
          const wall = 0xffc2de;
          const dark = 0xf59ac4;
          const roof = 0xa685ff;
          // menara: [x tengah, lebar, tinggi]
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
          // gerbang
          g.fillStyle(0x6e5aa8, 1).fillRoundedRect(cw / 2 - 150, ch - 260, 300, 260, { tl: 150, tr: 150, bl: 0, br: 0 });
          g.fillStyle(0xffe066, 1).fillCircle(cw / 2, ch - 300, 30);
          // bendera
          for (const [x, h, w] of [[110, 560, 170], [cw - 110, 560, 170], [cw / 2, 660, 220]]) {
            const top = ch - h - w * 0.95;
            g.fillStyle(0x8f6a4a, 1).fillRect(x - 3, top - 70, 6, 70);
            g.fillStyle(0xff6fb5, 1).fillTriangle(x + 3, top - 70, x + 3, top - 36, x + 60, top - 53);
          }
          g.generateTexture("castle", cw, ch);
          g.clear();
        }
        if (!this.textures.exists("mud")) {
          g.fillStyle(0x8a5a3c, 1).fillEllipse(80, 50, 160, 84);
          g.fillStyle(0x9c6a48, 1).fillEllipse(70, 44, 110, 50);
          g.fillStyle(0xb88560, 0.8).fillCircle(50, 38, 9).fillCircle(104, 58, 7);
          g.generateTexture("mud", 160, 100);
          g.clear();
        }
        if (!this.textures.exists("bush")) {
          g.fillStyle(0x000000, 0.12).fillEllipse(80, 108, 150, 34);
          g.fillStyle(0x4fae4a, 1).fillCircle(50, 66, 42).fillCircle(110, 66, 42).fillCircle(80, 40, 44);
          for (const [x, y] of [[44, 50], [86, 26], [118, 58], [72, 74], [102, 88]]) g.fillStyle(0xff8fc4, 1).fillCircle(x, y, 11).fillStyle(0xfff27a, 1).fillCircle(x, y, 4);
          g.generateTexture("bush", 160, 126);
          g.clear();
        }
        g.destroy();
      }

      /** Tekstur kereta per warna pemain (bila tidak pakai sprite). */
      carTexture(color) {
        const key = `car-${color}`;
        if (this.textures.exists(key)) return key;
        const c = Phaser.Display.Color.HexStringToColor(color).color;
        const g = this.make.graphics({ add: false });
        const w = 170;
        const h = 190;
        g.fillStyle(0x000000, 0.18).fillEllipse(w / 2, h - 14, 170, 36);
        // roda
        for (const x of [16, w - 16]) {
          g.fillStyle(0x6e4b2a, 1).fillRoundedRect(x - 16, 98, 32, 78, 14);
          g.fillStyle(0xffd34d, 1).fillRoundedRect(x - 6, 104, 12, 66, 6);
        }
        // badan bulat
        g.fillStyle(c, 1).fillRoundedRect(26, 40, w - 52, 136, 56);
        g.fillStyle(0xffffff, 0.28).fillRoundedRect(38, 50, 30, 100, 15);
        // hiasan emas
        g.lineStyle(7, 0xffd34d, 1).strokeRoundedRect(26, 40, w - 52, 136, 56);
        g.fillStyle(0xffd34d, 1).fillRect(26, 150, w - 52, 10);
        // jendela belakang (tempat putri)
        g.fillStyle(0xfff6e9, 1).fillRoundedRect(50, 58, w - 100, 70, 30);
        // mahkota kecil di atap
        g.fillStyle(0xffd34d, 1).fillTriangle(62, 40, 74, 14, 86, 40).fillTriangle(78, 40, 85, 4, 92, 40).fillTriangle(84, 40, 96, 14, 108, 40);
        g.generateTexture(key, w, h);
        g.destroy();
        return key;
      }

      makeCar(p, i, n) {
        const c = this.add.container(0, 0).setDepth(5);
        const body = SPRITES.kereta
          ? this.add.image(0, 0, "sp-kereta").setTint(Phaser.Display.Color.HexStringToColor(p.color).color)
          : this.add.image(0, 0, this.carTexture(p.color));
        body.setDisplaySize(CAR_W + 20, (CAR_W + 20) * (body.height / body.width));
        const parts = [body];
        if (SPRITES.putri) {
          parts.push(this.add.image(0, -40, "sp-putri").setDisplaySize(96, 96));
          parts.push(this.add.image(58, -76, `a-${code(p.avatar)}`).setDisplaySize(52, 52));
        } else {
          parts.push(this.add.image(0, -36, `a-${code(p.avatar)}`).setDisplaySize(78, 78));
          parts.push(this.add.image(0, -86, `e-${code("👑")}`).setDisplaySize(48, 48));
        }
        const name = this.add.text(0, 92, p.name, { fontFamily: "'Baloo 2', sans-serif", fontSize: "32px", fontStyle: "800", color: "#ffffff", stroke: "#2b2140", strokeThickness: 8 }).setOrigin(0.5, 0);
        parts.push(name);
        c.add(parts);
        c.car = body;
        c.medal = null;
        // keadaan balapan
        c.pid = p.pid;
        c.lane = n > 1 ? -0.75 + (1.5 * i) / (n - 1) : 0;
        this.resetCar(c);
        return c;
      }

      resetCar(c) {
        c.d = 0;
        c.px = W / 2 + c.lane * ((ROAD_R - ROAD_L) / 2 - 90);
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
          if (!this.textures.exists(key)) {
            this.load.svg(key, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 110, height: 110 });
            this.load.once("complete", () => this.syncPlayers());
            this.load.start();
            return;
          }
          const car = this.makeCar(p, i, players.length);
          // pemain baru di tengah balapan: muncul di belakang pemain terakhir
          if (this.running) car.d = Math.max(0, Math.min(...[...this.cars.values()].map((o) => o.d)) - 200);
          this.cars.set(p.pid, car);
          this.mini.set(p.pid, this.add.image(0, 0, key).setDisplaySize(54, 54).setDepth(20));
        });
      }

      makeAlin() {
        if (!this.anims.exists("alin-lari")) this.anims.create({ key: "alin-lari", frames: this.anims.generateFrameNumbers("alin-run", { start: 0, end: 15 }), frameRate: 18, repeat: -1 });
        this.alin = this.add.sprite(215, H - 30, "alin-idle").setOrigin(0.5, 1).setDepth(15);
        this.alin.busy = false;
        this.alinPose("idle");
      }

      alinPose(pose) {
        const a = this.alin;
        if (pose === "run") {
          if (!a.anims.isPlaying) a.play("alin-lari");
          a.setScale(230 / RUN_FH);
          return;
        }
        a.anims.stop();
        a.setTexture(`alin-${pose}`);
        a.setScale(220 / (a.frame.realHeight || a.height));
      }

      alinJump() {
        const a = this.alin;
        if (a.busy) return;
        a.busy = true;
        this.alinPose("jump-3");
        this.tweens.add({ targets: a, y: H - 150, duration: 260, yoyo: true, ease: "Quad.easeOut", onComplete: () => ((a.busy = false), (a.y = H - 30)) });
      }

      makeMinimap() {
        const x = 1770;
        const g = this.add.graphics().setDepth(19);
        g.fillStyle(0xffffff, 0.75).fillRoundedRect(x - 14, 200, 28, 760, 14);
        g.fillStyle(0xff8fc4, 1).fillRoundedRect(x - 6, 210, 12, 740, 6);
        this.add.image(x, 160, `e-${code("🏰")}`).setDisplaySize(90, 90).setDepth(19);
        this.mini = new Map();
        this.miniX = x;
      }

      // ---------- alur ----------
      begin() {
        this.running = true;
        this.t = 0;
        this.placeN = 0;
        this.doneSent = false;
        this.camD = 0;
        this.nextRow = 900;
        for (const it of this.items) it.img.destroy();
        this.items = [];
        let i = 0;
        for (const c of this.cars.values()) {
          c.lane = this.cars.size > 1 ? -0.75 + (1.5 * i++) / (this.cars.size - 1) : 0;
          this.resetCar(c);
        }
        this.alin.busy = false;
        this.alin.y = H - 30;
      }

      halt() {
        this.running = false;
        for (const it of this.items) it.img.destroy();
        this.items = [];
        this.alin.busy = false;
        this.alin.y = H - 30;
        this.alinPose("sorak");
      }

      magic(pid) {
        const c = this.cars.get(pid);
        if (!c || !this.running) return;
        c.boostT = Math.max(c.boostT, 3);
        c.slowT = 0;
        c.spin = 0;
        this.burst(c.x, c.y, [0xff8fc4, 0xffe066, 0x9775fa, 0x4dabf7], 26);
        const sp = this.add.image(c.x, c.y - 60, `e-${code("✨")}`).setDisplaySize(150, 150).setDepth(12);
        this.tweens.add({ targets: sp, y: sp.y - 140, alpha: 0, scale: sp.scale * 1.6, duration: 900, onComplete: () => sp.destroy() });
        // hujan bintang di depan semua kereta
        for (const o of this.cars.values()) {
          if (o.finished) continue;
          for (let k = 0; k < 3; k++) this.addItem("star", clamp(o.px + (k - 1) * 150, ROAD_L + 70, ROAD_R - 70), Math.min(TRACK - 200, o.d + 420 + k * 170));
        }
      }

      // ---------- benda di jalan ----------
      addItem(kind, x, d) {
        const isObs = kind === "mud" || kind === "bush";
        const img = isObs ? this.add.image(x, 0, kind).setDepth(3) : this.add.image(x, 0, `e-${code(ITEM[kind].emoji)}`).setDisplaySize(ITEM[kind].size, ITEM[kind].size).setDepth(4);
        if (kind === "crown") this.tweens.add({ targets: img, scale: { from: img.scale * 0.9, to: img.scale * 1.12 }, yoyo: true, repeat: -1, duration: 320 });
        else if (!isObs) this.tweens.add({ targets: img, angle: { from: -8, to: 8 }, yoyo: true, repeat: -1, duration: 600 + Math.random() * 300 });
        this.items.push({ kind, x, d, img, alive: true, obs: isObs });
      }

      spawnRows() {
        const cars = [...this.cars.values()];
        while (this.nextRow < this.camD + 1400 && this.nextRow < TRACK - 400) {
          const d = this.nextRow;
          this.nextRow += 230 + Math.random() * 140;
          const near = () => {
            // separuh benda muncul di jalur salah satu pemain (supaya Alin juga sering dapat)
            if (cars.length && Math.random() < 0.5) return clamp(cars[Math.floor(Math.random() * cars.length)].px + (Math.random() - 0.5) * 260, ROAD_L + 70, ROAD_R - 70);
            return ROAD_L + 70 + Math.random() * (ROAD_R - ROAD_L - 140);
          };
          const r = Math.random();
          if (r < 0.14 && d > 2500) {
            // rintangan tidak pernah tepat di depan semua pemain: cukup lebar jalan untuk menghindar
            this.addItem(Math.random() < 0.6 ? "mud" : "bush", ROAD_L + 90 + Math.random() * (ROAD_R - ROAD_L - 180), d);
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
          // rintangan: berputar lucu dan melambat sebentar (tanpa hukuman bintang)
          c.slowT = 1.1;
          c.spin = 1;
          c.safeT = 2;
          opts.onBump?.(c.pid);
          this.tweens.add({ targets: it.img, alpha: 0.35, duration: 300 });
          this.burst(c.x, c.y + 20, it.kind === "mud" ? [0x8a5a3c, 0xb88560] : [0x4fae4a, 0xff8fc4], 10);
          return;
        }
        const pts = ITEM[it.kind].pts;
        opts.onCatch?.(c.pid, pts);
        this.tweens.add({ targets: it.img, x: c.x, y: c.y - 30, scale: 0.15, alpha: 0, duration: 200, onComplete: () => it.img.destroy() });
        const txt = this.add.text(c.x, c.y - 150, `+${pts}`, { fontFamily: "'Baloo 2', sans-serif", fontSize: pts > 1 ? "72px" : "56px", fontStyle: "800", color: pts > 1 ? "#ffc145" : "#ffffff", stroke: "#2b2140", strokeThickness: 10 }).setOrigin(0.5).setDepth(12);
        this.tweens.add({ targets: txt, y: txt.y - 90, alpha: 0, duration: 800, ease: "Cubic.easeOut", onComplete: () => txt.destroy() });
        if (it.kind === "crown") {
          c.boostT = Math.max(c.boostT, 2.2);
          this.burst(c.x, c.y, [0xffc145, 0xffffff], 18);
          this.alinJump();
        } else this.burst(c.x, c.y - 20, [0xffffff], 6);
      }

      burst(x, y, colors, n = 14) {
        for (let i = 0; i < n; i++) {
          const d = this.add.circle(x, y, 8 + Math.random() * 7, colors[i % colors.length], 1).setDepth(11);
          const a = Math.random() * Math.PI * 2;
          const r = 80 + Math.random() * 100;
          this.tweens.add({ targets: d, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r - 40, alpha: 0, scale: 0.3, duration: 500 + Math.random() * 300, onComplete: () => d.destroy() });
        }
      }

      trail(c) {
        const colors = [0xff6b6b, 0xffa94d, 0xffe066, 0x69db7c, 0x4dabf7, 0x9775fa];
        const d = this.add.circle(c.x + (Math.random() - 0.5) * 60, c.y + 80, 14, colors[Math.floor(Math.random() * colors.length)], 0.9).setDepth(4);
        this.tweens.add({ targets: d, y: d.y + 120, alpha: 0, scale: 0.3, duration: 500, onComplete: () => d.destroy() });
      }

      finishCar(c) {
        c.finished = true;
        c.place = ++this.placeN;
        opts.onFinish?.(c.pid, c.place);
        c.medal = this.add.image(0, -150, `e-${code(MEDALS[Math.min(c.place, 4) - 1])}`).setDisplaySize(90, 90);
        c.add(c.medal);
        this.tweens.add({ targets: c.medal, y: -170, yoyo: true, repeat: -1, duration: 420, ease: "Sine.easeInOut" });
        this.burst(c.x, c.y - 40, [0xff8fc4, 0xffe066, 0x4dabf7, 0x69db7c], 24);
        if (c.place === 1) this.alinJump();
      }

      // ---------- tiap frame ----------
      update() {
        // Waktu nyata dalam langkah kecil: di TV yang lambat (fps rendah) balapan tetap berjalan dengan kecepatan
        // yang sama dan bintang/rintangan tidak terlewati di antara dua frame.
        const now = performance.now();
        const dt = Math.min(0.5, this.lastT ? (now - this.lastT) / 1000 : 0.016);
        this.lastT = now;
        const n = Math.max(1, Math.ceil(dt / 0.04));
        for (let i = 0; i < n; i++) this.step(dt / n);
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
            if (!c.finished) c.px = clamp(c.px + c.steerS * STEER_SPEED * dt, ROAD_L + 75, ROAD_R - 75);
            else c.px += (W / 2 + (c.place % 2 ? -1 : 1) * Math.min(c.place - 1, 4) * 90 - c.px) * Math.min(1, dt * 2);
            if (!c.finished && c.d >= TRACK) this.finishCar(c);
            if (c.boostT > 0 && (c.trailT -= dt) <= 0) {
              c.trailT = 0.04;
              this.trail(c);
            }
          }
          const done = cars.length && cars.every((c) => c.finished);
          if (done && !this.doneSent) {
            this.doneSent = true;
            this.alinPose("sorak");
            this.time.delayedCall(2500, () => opts.onAllDone?.());
          }
        }
        // kamera: semua kereta tetap di layar, istana berhenti di atas
        const ds = cars.map((c) => c.d);
        if (ds.length) {
          const maxD = Math.max(...ds);
          const minD = Math.min(...ds);
          const target = clamp((maxD + minD) / 2, maxD - 470, minD + 250);
          this.camD += (Math.min(target, TRACK + 150) - this.camD) * Math.min(1, dt * 4);
        }
        this.layout(dt);
        if (this.running && !this.alin.busy && !this.doneSent) this.alinPose("run");
        else if (!this.running && !this.alin.busy && this.alin.texture.key === "alin-run") this.alinPose("idle");
      }

      /** Posisi layar dari jarak dunia. */
      layout(dt = 0) {
        const sy = (d) => Y0 - (d - this.camD);
        this.bg.tilePositionY = -this.camD;
        this.startLine.y = sy(0);
        this.finishLine.y = sy(TRACK);
        this.castle.y = sy(TRACK + 330);
        for (const c of this.cars.values()) {
          c.x = c.px;
          c.y = sy(c.d);
          if (c.spin > 0) {
            c.spin = Math.max(0, c.spin - dt * 1.1);
            c.angle = (1 - c.spin) * 360;
          } else c.angle = c.steerS * 14;
          c.car.y = c.boostT > 0 ? Math.sin(performance.now() / 40) * 3 : 0;
          const m = this.mini.get(c.pid);
          if (m) m.setPosition(this.miniX, 940 - (clamp(c.d, 0, TRACK) / TRACK) * 720);
        }
        for (const it of this.items) {
          if (!it.img.active) continue;
          it.img.y = sy(it.d);
          if (it.alive) {
            for (const c of this.cars.values()) {
              if (c.finished || (it.obs && c.safeT > 0)) continue;
              if (Math.abs(it.x - c.px) < (it.obs ? 95 : 90) && Math.abs(it.d - c.d) < 70) {
                this.collect(it, c);
                break;
              }
            }
          }
          if (it.img.y > H + 150) it.img.destroy();
        }
        this.items = this.items.filter((it) => it.img.active);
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
          backgroundColor: "#93d46f",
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
      return { running: scene.running, t: Math.round((scene.t || 0) * 10) / 10, camD: Math.round(scene.camD), items: scene.items.length, cars: [...scene.cars.values()].map((c) => ({ d: Math.round(c.d), x: Math.round(c.px), fin: c.place })) };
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
