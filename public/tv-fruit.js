// Tangkap Buah di TV: arena Phaser 1920x1080 (diskalakan ke layar). Buah jatuh, keranjang tiap pemain digerakkan
// oleh kemiringan HP (pesan "input" dari server, -1..1). Tangkapan dilaporkan ke server lewat opts.onCatch.
// Phaser dimuat hanya saat game ini dipilih (vendor/phaser.min.js, ±1 MB).
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const W = 1920;
  const H = 1080;
  const GROUND = 930; // garis rumput
  const BASKET_Y = 960;
  const BASKET_W = 190;
  const FRUITS = ["🍎", "🍌", "🍊", "🍉", "🍇", "🍓", "🍐", "🍑", "🍏", "🥭"];
  const GOLD = "🌟";
  // Alin berlari bolak-balik di bukit di belakang keranjang; melompat saat ada bintang emas tertangkap
  const ALIN_POSES = ["idle", "jump-3", "sorak"];
  // Siklus lari 16 frame (assets/alin/run-sheet.png -> alin/run-strip.webp, tools/potong_lari.py)
  const RUN_FW = 223;
  const RUN_FH = 250;
  const ALIN_FEET = GROUND - 40;
  const ALIN_H = 190;
  const code = (e) => Array.from(e).filter((c) => c !== "️").map((c) => c.codePointAt(0).toString(16)).join("-");

  // Phaser dimuat sekali untuk semua arena (Tangkap Buah, Balap Putri)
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
  let mounting = null; // satu-satunya proses pembuatan arena (Phaser dimuat sekali)
  let pendingStart = false; // "mulai" datang sebelum arena siap
  let opts = {};
  let players = []; // [{pid, avatar, color, name}]
  const targets = new Map(); // pid -> x -1..1

  function makeScene() {
    return class FruitScene extends Phaser.Scene {
      constructor() {
        super("fruit");
      }

      preload() {
        for (const e of [...FRUITS, GOLD]) this.load.svg(`f-${code(e)}`, `${BASE}emoji/${code(e)}.svg`, { width: 120, height: 120 });
        for (const p of ALIN_POSES) this.load.image(`alin-${p}`, `${BASE}alin/${p}.webp`);
        this.load.spritesheet("alin-run", `${BASE}alin/run-strip.webp`, { frameWidth: RUN_FW, frameHeight: RUN_FH });
        for (const p of players) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 110, height: 110 });
      }

      create() {
        scene = this;
        this.running = false;
        this.drawWorld();
        this.makeAlin();
        this.baskets = new Map();
        this.fruits = this.add.group();
        this.spawnIn = 0;
        this.elapsed = 0;
        this.syncPlayers();
        if (pendingStart) {
          pendingStart = false;
          this.begin();
        }
        opts.onReady?.();
      }

      drawWorld() {
        const g = this.add.graphics();
        // langit bergradasi
        g.fillGradientStyle(0x7cc8ff, 0x7cc8ff, 0xe4f6ff, 0xe4f6ff, 1);
        g.fillRect(0, 0, W, GROUND);
        // matahari
        g.fillStyle(0xffe27a, 1).fillCircle(1700, 150, 90);
        g.fillStyle(0xfff3b8, 0.5).fillCircle(1700, 150, 130);
        // bukit dan rumput
        g.fillStyle(0xa6dd82, 1).fillEllipse(350, GROUND + 20, 1100, 260);
        g.fillStyle(0x97d473, 1).fillEllipse(1550, GROUND + 30, 1200, 230);
        g.fillStyle(0x7cc85f, 1).fillRect(0, GROUND, W, H - GROUND);
        g.fillStyle(0x6ab650, 1).fillRect(0, GROUND, W, 14);
        // pohon di kiri-kanan
        for (const [x, s] of [[110, 1], [1810, 0.9]]) {
          g.fillStyle(0x8a5a32, 1).fillRect(x - 18 * s, GROUND - 230 * s, 36 * s, 240 * s);
          g.fillStyle(0x4fa646, 1).fillCircle(x, GROUND - 270 * s, 110 * s);
          g.fillStyle(0x5cb852, 1).fillCircle(x - 60 * s, GROUND - 220 * s, 80 * s).fillCircle(x + 65 * s, GROUND - 225 * s, 78 * s);
        }
        // awan berarak pelan
        this.clouds = [0, 1, 2].map((i) => {
          const c = this.add.graphics();
          c.fillStyle(0xffffff, 0.95).fillEllipse(0, 0, 220, 80).fillEllipse(-70, 10, 140, 70).fillEllipse(70, 12, 150, 66);
          c.setPosition(300 + i * 600, 160 + (i % 2) * 90);
          c.speed = 12 + i * 6;
          return c;
        });
      }

      makeAlin() {
        this.anims.create({ key: "alin-lari", frames: this.anims.generateFrameNumbers("alin-run", { start: 0, end: 15 }), frameRate: 18, repeat: -1 });
        const a = this.add.sprite(W * 0.3, ALIN_FEET, "alin-idle").setOrigin(0.5, 1);
        a.dir = 1;
        a.busy = false; // sedang melompat/bersorak
        this.alin = a;
        this.alinPose("idle");
        // napas kecil saat diam
        this.alinBob = this.tweens.add({ targets: a, scaleY: { from: a.scaleY, to: a.scaleY * 1.025 }, yoyo: true, repeat: -1, duration: 700, ease: "Sine.easeInOut" });
      }

      /** Ganti gambar Alin dengan tinggi tetap (tiap pose berbeda ukuran). */
      alinPose(pose) {
        const a = this.alin;
        if (pose === "run") {
          if (!a.anims.isPlaying) a.play("alin-lari");
          a.setScale((ALIN_H * 1.05) / RUN_FH);
          return;
        }
        a.anims.stop();
        if (a.texture.key !== `alin-${pose}`) a.setTexture(`alin-${pose}`);
        const h = a.frame.realHeight || a.height;
        a.setScale(ALIN_H / h);
      }

      alinJump() {
        const a = this.alin;
        if (!a || a.busy) return;
        a.busy = true;
        this.alinPose("jump-3");
        a.setFlipX(false);
        a.rotation = 0;
        this.tweens.add({
          targets: a, y: ALIN_FEET - 120, duration: 260, yoyo: true, ease: "Quad.easeOut",
          onComplete: () => {
            a.busy = false;
            a.y = ALIN_FEET;
          },
        });
      }

      updateAlin(dt) {
        const a = this.alin;
        if (!a || a.busy) return;
        if (!this.running) {
          if (a.texture.key !== "alin-idle" && a.texture.key !== "alin-sorak") this.alinPose("idle");
          a.setFlipX(false);
          a.rotation = 0;
          return;
        }
        this.alinPose("run");
        a.x += a.dir * 230 * dt;
        if (a.x > W - 300) a.dir = -1;
        if (a.x < 300) a.dir = 1;
        a.setFlipX(a.dir < 0); // gambar lari menghadap kanan
        a.y = ALIN_FEET;
        a.rotation = 0;
      }

      makeBasket(p, index, total) {
        const c = this.add.container(W / 2, BASKET_Y);
        const color = Phaser.Display.Color.HexStringToColor(p.color).color;
        const g = this.add.graphics();
        // badan keranjang (trapesium) + anyaman
        g.fillStyle(0xb5763a, 1).fillPoints([{ x: -BASKET_W / 2, y: -40 }, { x: BASKET_W / 2, y: -40 }, { x: BASKET_W / 2 - 22, y: 45 }, { x: -BASKET_W / 2 + 22, y: 45 }], true);
        g.lineStyle(5, 0x8f5a28, 1);
        for (let i = -3; i <= 3; i++) g.lineBetween(i * 26, -38, i * 22, 43);
        g.lineBetween(-BASKET_W / 2 + 10, 0, BASKET_W / 2 - 10, 0);
        // bibir keranjang berwarna pemain
        g.fillStyle(color, 1).fillRoundedRect(-BASKET_W / 2 - 10, -54, BASKET_W + 20, 26, 13);
        const avatar = this.add.image(0, -112, `a-${code(p.avatar)}`).setDisplaySize(96, 96);
        const name = this.add.text(0, 66, p.name, { fontFamily: "'Baloo 2', sans-serif", fontSize: "34px", fontStyle: "800", color: "#ffffff", stroke: "#2b2140", strokeThickness: 8 }).setOrigin(0.5, 0);
        c.add([g, avatar, name]);
        c.avatar = avatar;
        // sebar posisi awal supaya tidak bertumpuk
        const start = total > 1 ? -0.7 + (1.4 * index) / (total - 1) : 0;
        if (!targets.has(p.pid)) targets.set(p.pid, start);
        c.x = this.xFor(targets.get(p.pid));
        return c;
      }

      xFor(t) {
        const m = BASKET_W / 2 + 30;
        return m + ((t + 1) / 2) * (W - 2 * m);
      }

      syncPlayers() {
        if (!this.baskets) return;
        const ids = new Set(players.map((p) => p.pid));
        for (const [pid, b] of this.baskets) {
          if (!ids.has(pid)) {
            b.destroy();
            this.baskets.delete(pid);
          }
        }
        players.forEach((p, i) => {
          if (this.baskets.has(p.pid)) return;
          const key = `a-${code(p.avatar)}`;
          if (!this.textures.exists(key)) {
            this.load.svg(key, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 110, height: 110 });
            this.load.once("complete", () => this.syncPlayers());
            this.load.start();
            return;
          }
          this.baskets.set(p.pid, this.makeBasket(p, i, players.length));
        });
      }

      begin() {
        this.running = true;
        this.elapsed = 0;
        this.alinBob?.pause();
        if (this.alin) this.alin.y = ALIN_FEET;
        this.spawnIn = 600;
      }

      halt() {
        this.running = false;
        this.fruits.clear(true, true);
        if (this.alin) {
          this.alin.busy = false;
          this.alin.y = ALIN_FEET;
          this.alin.setFlipX(false);
          this.alin.rotation = 0;
          this.alinPose("sorak");
        }
      }

      spawn() {
        const gold = Math.random() < 0.07;
        const e = gold ? GOLD : FRUITS[Math.floor(Math.random() * FRUITS.length)];
        // 45%: dekat keranjang salah satu pemain (supaya Alin juga sering dapat), sisanya acak
        let x;
        const bs = [...this.baskets.values()];
        if (bs.length && Math.random() < 0.45) x = bs[Math.floor(Math.random() * bs.length)].x + (Math.random() - 0.5) * 420;
        else x = 140 + Math.random() * (W - 280);
        x = Phaser.Math.Clamp(x, 100, W - 100);
        const f = this.add.image(x, -70, `f-${code(e)}`).setDisplaySize(gold ? 120 : 104, gold ? 120 : 104);
        const t = this.elapsed / 60000;
        f.vy = (250 + 170 * t) * (0.85 + Math.random() * 0.3);
        f.spin = (Math.random() - 0.5) * 2.4;
        f.pts = gold ? 3 : 1;
        f.alive = true;
        if (gold) this.tweens.add({ targets: f, scale: { from: f.scale * 0.9, to: f.scale * 1.1 }, yoyo: true, repeat: -1, duration: 300 });
        this.fruits.add(f);
      }

      catchFruit(f, pid, basket) {
        f.alive = false;
        opts.onCatch?.(pid, f.pts);
        this.tweens.add({ targets: f, x: basket.x, y: BASKET_Y - 30, scale: 0.2, alpha: 0, duration: 180, onComplete: () => f.destroy() });
        this.tweens.add({ targets: basket, scaleX: 1.08, scaleY: 0.92, yoyo: true, duration: 90 });
        const txt = this.add.text(basket.x, BASKET_Y - 190, `+${f.pts}`, { fontFamily: "'Baloo 2', sans-serif", fontSize: f.pts > 1 ? "72px" : "56px", fontStyle: "800", color: f.pts > 1 ? "#ffc145" : "#ffffff", stroke: "#2b2140", strokeThickness: 10 }).setOrigin(0.5);
        this.tweens.add({ targets: txt, y: txt.y - 90, alpha: 0, duration: 800, ease: "Cubic.easeOut", onComplete: () => txt.destroy() });
        if (f.pts > 1) {
          this.burst(basket.x, BASKET_Y - 60, 0xffc145);
          this.alinJump();
        }
        else this.burst(basket.x, BASKET_Y - 60, 0xffffff, 6);
      }

      burst(x, y, color, n = 14) {
        for (let i = 0; i < n; i++) {
          const d = this.add.circle(x, y, 8 + Math.random() * 6, color, 1);
          const a = Math.random() * Math.PI * 2;
          const r = 80 + Math.random() * 90;
          this.tweens.add({ targets: d, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r - 40, alpha: 0, scale: 0.3, duration: 500 + Math.random() * 300, onComplete: () => d.destroy() });
        }
      }

      update() {
        // Waktu nyata (bukan per frame): di TV yang lambat buah tetap jatuh dengan kecepatan dan durasi yang benar
        const now = performance.now();
        const dtMs = Math.min(100, this.lastT ? now - this.lastT : 16);
        this.lastT = now;
        const dt = dtMs / 1000;
        for (const c of this.clouds) {
          c.x += c.speed * dt;
          if (c.x > W + 200) c.x = -200;
        }
        // keranjang mengejar posisi dari HP dengan halus
        for (const [pid, b] of this.baskets) {
          const tx = this.xFor(targets.get(pid) ?? 0);
          b.x += (tx - b.x) * Math.min(1, dt * 14);
        }
        this.updateAlin(dt);
        if (!this.running) return;
        this.elapsed += dtMs;
        this.spawnIn -= dtMs;
        if (this.spawnIn <= 0) {
          this.spawn();
          const t = this.elapsed / 60000;
          const crowd = 0.75 + 0.2 * Math.min(players.length, 6);
          this.spawnIn = ((1150 - 500 * t) / crowd) * (0.8 + Math.random() * 0.4);
        }
        for (const f of this.fruits.getChildren().slice()) {
          if (!f.alive) continue;
          f.y += f.vy * dt;
          f.rotation += f.spin * dt;
          // tertangkap: buah melewati bibir keranjang dan berada di atas keranjang
          if (f.y > BASKET_Y - 70 && f.y < BASKET_Y + 10) {
            let best = null;
            for (const [pid, b] of this.baskets) {
              const d = Math.abs(f.x - b.x);
              if (d < BASKET_W / 2 + 10 && (!best || d < best.d)) best = { pid, b, d };
            }
            if (best) {
              this.catchFruit(f, best.pid, best.b);
              continue;
            }
          }
          if (f.y > GROUND + 40) {
            // jatuh di rumput: memantul kecil lalu hilang (tidak ada hukuman)
            f.alive = false;
            this.tweens.add({ targets: f, y: GROUND + 10, alpha: 0, duration: 400, onComplete: () => f.destroy() });
          }
        }
      }
    };
  }

  window.FruitGame = {
    /** Mulai mengunduh Phaser di latar (dipanggil saat lobi tampil) supaya game siap lebih cepat. */
    preload() {
      loadPhaser().catch(() => {});
    },
    /** Siapkan arena untuk daftar pemain (dipanggil saat fase siap). */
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
        backgroundColor: "#bfe6ff",
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        render: { antialias: true },
        audio: { noAudio: true }, // suara dari Web Audio tv.js
        scene: makeScene(),
        });
      });
      return mounting;
    },
    setPlayers(playerList) {
      players = playerList.map((p) => ({ pid: p.pid, avatar: p.avatar, color: p.color, name: p.name }));
      scene?.syncPlayers();
    },
    /** Keadaan arena (untuk pemeriksaan). */
    debug() {
      return scene ? { running: scene.running, elapsed: Math.round(scene.elapsed), spawnIn: Math.round(scene.spawnIn), fruits: scene.fruits.getLength(), baskets: scene.baskets.size, pendingStart } : { scene: false, pendingStart };
    },
    input(pid, x) {
      targets.set(pid, x);
    },
    start() {
      if (scene) scene.begin();
      else pendingStart = true;
    },
    stop() {
      pendingStart = false;
      scene?.halt();
    },
    destroy() {
      game?.destroy(true);
      game = null;
      scene = null;
      mounting = null;
      targets.clear();
    },
  };
})();
