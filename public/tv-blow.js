// Tiup Gelembung di TV: arena Phaser 1920x1080, taman pseudo-3D. Tiap pemain memegang tongkat gelembung; kerasnya tiupan
// ke mikrofon HP (pesan "input" 0..1 dari server, sama dengan masukan Tangkap Buah) membuat gelembungnya membesar. Saat penuh
// gelembung lepas, melayang naik menjauh ke langit, lalu pecah. Tiap gelembung lepas +1, gelembung emas berbintang +3.
// Ramah anak: tiupan lemah tetap membesarkan (lebih pelan), gelembung tidak pernah mengecil atau pecah sebelum lepas.
// Lapor ke tv.js lewat opts.onCatch(pid, pts), onReady().
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const W = 1920;
  const H = 1080;
  const HZ = 420;
  const F = 600;
  const px = (X, z) => W / 2 + (X * F) / z;
  const py = (z, h = 0) => HZ + ((1 - h) * F) / z;
  const depthOf = (z) => 100 - z * 8;

  const PLAYER_Z = 1.12;
  const PLAYER_SPAN = 1.35;
  const GROW = 0.8; // bagian gelembung per detik pada tiupan penuh (penuh ±1,3 dtk)
  const GATE = 0.08; // tiupan di bawah ini dianggap diam
  const STALE_MS = 700; // HP tidak mengirim selama ini = berhenti meniup (sambungan putus)
  const R_MIN = 16; // jari-jari gelembung baru (px)
  const R_MAX = 92; // jari-jari saat lepas
  const GOLD_CHANCE = 0.12;
  const MAX_FLOAT = 50; // batas gelembung melayang (TV lemah)
  const TEX = 160;
  const DOT_PX = 64;
  const RING = { x: 74, y: -168, r: 20 }; // mulut tongkat relatif ke kaki pemain
  const ALIN_POSES = ["idle", "kagum", "jump-3", "sorak"];
  // Alin menonton dari tengah belakang (tidak tertutup tongkat pemain; gelembung melayang lewat di depannya)
  const ALIN_X = 0;
  const ALIN_Z = 3.3;
  const ALIN_H = 210;
  const STAR = "🌟";
  const code = (e) => Array.from(e).filter((c) => c !== "️").map((c) => c.codePointAt(0).toString(16)).join("-");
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
  let players = [];
  const levels = new Map(); // pid -> {v, at}

  /**
   * @typedef {{ pid: string, X: number, s: number, gold: boolean, box: Phaser.GameObjects.Container,
   *   bub: Phaser.GameObjects.Image, star: Phaser.GameObjects.Image, blow: number }} Blower
   * @typedef {{ X: number, z: number, h: number, r: number, age: number, life: number, sway: number,
   *   img: Phaser.GameObjects.Image, star: Phaser.GameObjects.Image | null }} Floater
   */

  function makeScene() {
    return class BlowScene extends Phaser.Scene {
      constructor() {
        super("blow");
      }

      preload() {
        this.load.svg(`e-${code(STAR)}`, `${BASE}emoji/${code(STAR)}.svg`, { width: 96, height: 96 });
        for (const p of ALIN_POSES) this.load.image(`alin-${p}`, `${BASE}alin/${p}.webp`);
        AlinAnim.preload(this, ["idle", "sorak"]);
        for (const p of players) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 120, height: 120 });
      }

      create() {
        scene = this;
        /** @type {Record<string, Phaser.GameObjects.Image[]>} */
        this.pools = {};
        this.running = false;
        this.clock = 0;
        /** @type {Map<string, Blower>} */
        this.blowers = new Map();
        /** @type {Floater[]} */
        this.floaters = [];
        this.cheerAt = 0;
        this.makeTextures();
        this.drawWorld();
        this.makeAlin();
        this.syncPlayers();
        if (pendingStart) {
          pendingStart = false;
          this.begin();
        }
        opts.onReady?.();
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
        g.destroy();
        // gelembung: hampir bening, tepi pelangi, kilap (Canvas 2D: gradasi radial)
        const bubble = (key, rim, tint) => {
          if (this.textures.exists(key)) return;
          const t = this.textures.createCanvas(key, TEX, TEX);
          const c = t.getContext();
          const m = TEX / 2;
          const r = m - 3;
          const grad = c.createRadialGradient(m, m, r * 0.55, m, m, r);
          grad.addColorStop(0, `rgba(${tint}, 0.06)`);
          grad.addColorStop(0.8, `rgba(${tint}, 0.22)`);
          grad.addColorStop(1, "rgba(255, 255, 255, 0.75)");
          c.fillStyle = grad;
          c.beginPath();
          c.arc(m, m, r, 0, Math.PI * 2);
          c.fill();
          c.lineWidth = 6;
          rim.forEach((col, i) => {
            c.strokeStyle = col;
            c.beginPath();
            c.arc(m, m, r - 4, (i * Math.PI * 2) / rim.length, ((i + 1) * Math.PI * 2) / rim.length + 0.05);
            c.stroke();
          });
          c.fillStyle = "rgba(255, 255, 255, 0.9)";
          c.beginPath();
          c.ellipse(m - r * 0.38, m - r * 0.42, r * 0.22, r * 0.12, -0.7, 0, Math.PI * 2);
          c.fill();
          c.beginPath();
          c.ellipse(m + r * 0.42, m + r * 0.45, r * 0.08, r * 0.05, -0.7, 0, Math.PI * 2);
          c.fill();
          t.refresh();
        };
        bubble("bubble", ["rgba(255,143,171,0.55)", "rgba(255,212,59,0.5)", "rgba(140,233,154,0.5)", "rgba(116,192,252,0.55)", "rgba(177,151,252,0.55)"], "190, 225, 255");
        bubble("bubble-gold", ["rgba(255,193,69,0.85)", "rgba(255,236,153,0.8)", "rgba(255,169,77,0.85)", "rgba(255,224,102,0.8)"], "255, 214, 102");
        if (!this.textures.exists("blow-sky")) {
          const t = this.textures.createCanvas("blow-sky", W, HZ + 2);
          const c = t.getContext();
          const grad = c.createLinearGradient(0, 0, 0, HZ);
          grad.addColorStop(0, "#8ecbff");
          grad.addColorStop(1, "#fdf1ff");
          c.fillStyle = grad;
          c.fillRect(0, 0, W, HZ + 2);
          c.fillStyle = "rgba(255, 243, 184, 0.5)";
          c.beginPath();
          c.arc(1650, 120, 120, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = "#ffe27a";
          c.beginPath();
          c.arc(1650, 120, 82, 0, Math.PI * 2);
          c.fill();
          t.refresh();
        }
      }

      drawWorld() {
        this.add.image(0, 0, "blow-sky").setOrigin(0, 0).setDepth(0);
        this.clouds = [0, 1, 2].map((i) => this.add.image(300 + i * 640, 120 + (i % 2) * 90, "cloud").setDepth(1).setScale(1 - i * 0.12));
        const g = this.add.graphics().setDepth(2);
        g.fillStyle(0xc9e8b0, 1);
        for (let x = -200; x <= W + 200; x += 360) g.fillEllipse(x, HZ + 30, 560, 180);
        g.fillStyle(0x9bd77a, 1).fillRect(0, HZ, W, H - HZ);
        for (let z = 14, k = 0; z > 0.9; z /= 1.3, k++) {
          const y1 = py(z);
          const y2 = Math.min(H, py(z / 1.3));
          if (k % 2) g.fillStyle(0x92cf72, 1).fillRect(0, y1, W, y2 - y1);
        }
        g.fillGradientStyle(0xfdf1ff, 0xfdf1ff, 0x9bd77a, 0x9bd77a, 0.9, 0.9, 0, 0).fillRect(0, HZ, W, 50);
        // bunga kecil tersebar di rumput (lebih kecil di kejauhan); acak tetap supaya sama tiap kali
        let seed = 7;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        const cols = [0xffffff, 0xffd43b, 0xff8fab, 0xb197fc];
        for (let i = 0; i < 140; i++) {
          const z = 1.3 + rnd() * 9;
          const X = (rnd() - 0.5) * 2.2 * z;
          const r = 22 / z;
          g.fillStyle(cols[i % cols.length], 1).fillCircle(px(X, z), py(z), r);
          g.fillStyle(0xffc145, 1).fillCircle(px(X, z), py(z), r * 0.4);
        }
        for (const [X, z] of [[-3.8, 9], [3.6, 8], [-3.4, 6], [3.3, 5], [-3.0, 3.8], [3.3, 3.2]]) {
          this.add.image(px(X, z), py(z), "tree").setOrigin(0.5, 1).setScale(1.9 / z).setDepth(depthOf(z));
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

      alinCheer(big) {
        const now = this.clock;
        if (this.alinBusy || (!big && now - this.cheerAt < 1.5)) return;
        this.cheerAt = now;
        this.alinBusy = true;
        const a = this.alin;
        const y0 = py(ALIN_Z);
        if (big) this.alinPose("jump-3");
        this.tweens.add({
          targets: a, y: y0 - (big ? 130 : 30), duration: big ? 260 : 150, yoyo: true, ease: "Quad.easeOut",
          onComplete: () => {
            a.y = y0;
            this.time.delayedCall(big ? 300 : 100, () => {
              this.alinBusy = false;
              if (this.running) this.alinPose("kagum");
            });
          },
        });
      }

      syncPlayers() {
        if (!this.blowers) return;
        const ids = new Set(players.map((p) => p.pid));
        for (const [pid, b] of this.blowers) {
          if (!ids.has(pid)) {
            b.box.destroy();
            b.bub.destroy();
            b.star.destroy();
            this.blowers.delete(pid);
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
          let b = this.blowers.get(p.pid);
          if (!b) {
            const color = Phaser.Display.Color.HexStringToColor(p.color).color;
            const box = this.add.container(0, 0).setDepth(depthOf(PLAYER_Z));
            const g = this.add.graphics();
            g.fillStyle(0x2b2140, 0.2).fillEllipse(0, 6, 150, 40);
            g.fillStyle(color, 1).fillEllipse(0, 0, 130, 34);
            // tongkat gelembung: gagang + cincin berwarna pemain
            g.lineStyle(9, 0x8a5a32, 1).lineBetween(46, -40, RING.x - 4, RING.y + RING.r);
            g.lineStyle(8, color, 1).strokeCircle(RING.x, RING.y, RING.r);
            g.lineStyle(3, 0xffffff, 0.8).strokeCircle(RING.x, RING.y, RING.r - 1);
            const avatar = this.add.image(0, -62, `a-${code(p.avatar)}`).setDisplaySize(112, 112);
            const name = this.add.text(0, 26, p.name, { fontFamily: "'Baloo 2', sans-serif", fontSize: "30px", fontStyle: "800", color: "#ffffff", stroke: "#2b2140", strokeThickness: 8 }).setOrigin(0.5, 0);
            box.add([g, avatar, name]);
            const bub = this.add.image(0, 0, "bubble").setDepth(depthOf(PLAYER_Z) + 0.5);
            const star = this.add.image(0, 0, `e-${code(STAR)}`).setDepth(depthOf(PLAYER_Z) + 0.6).setVisible(false);
            b = { pid: p.pid, X, s: 0, gold: false, box, bub, star, blow: 0 };
            this.blowers.set(p.pid, b);
          }
          b.X = X;
          b.box.setPosition(px(X, PLAYER_Z), py(PLAYER_Z) - 20);
          this.drawForming(b);
        });
      }

      /** Gelembung yang sedang ditiup: menempel di atas cincin tongkat, bergoyang saat ditiup. @param {Blower} b */
      drawForming(b) {
        const r = R_MIN + (R_MAX - R_MIN) * b.s;
        const cx = b.box.x + RING.x + b.blow * 6 * Math.sin(this.clock * 9);
        const cy = b.box.y + RING.y - r + RING.r * 0.6;
        const wob = 1 + Math.sin(this.clock * 16) * 0.05 * b.blow;
        b.bub.setTexture(b.gold ? "bubble-gold" : "bubble").setPosition(cx, cy).setDisplaySize(r * 2 * wob, (r * 2) / wob);
        b.star.setVisible(b.gold).setPosition(cx, cy).setDisplaySize(r * 0.9, r * 0.9);
      }

      begin() {
        this.running = true;
        this.alinBusy = false;
        this.alin.y = py(ALIN_Z);
        this.alinPose("kagum");
        for (const b of this.blowers.values()) {
          b.s = 0;
          b.gold = false;
        }
        levels.clear();
      }

      halt() {
        this.running = false;
        // gelembung yang belum penuh ikut lepas (tanpa bintang) supaya tidak ada yang hilang begitu saja
        for (const b of this.blowers.values()) {
          if (b.s > 0.15) this.release(b, false);
          b.s = 0;
          b.gold = false;
          b.blow = 0;
          this.drawForming(b);
        }
        this.alinBusy = false;
        this.alin.y = py(ALIN_Z);
        this.alinPose("sorak");
      }

      /** Gelembung penuh lepas dari tongkat dan melayang. @param {Blower} b */
      release(b, score = true) {
        const r = R_MIN + (R_MAX - R_MIN) * b.s;
        const x = b.bub.x;
        const y = b.bub.y;
        const z = PLAYER_Z;
        // posisi dunia dari posisi layar (pada jarak barisan pemain)
        const X = ((x - W / 2) * z) / F;
        const h = 1 - ((y - HZ) * z) / F;
        if (this.floaters.length >= MAX_FLOAT) this.pop(this.floaters.shift(), false);
        const img = this.add.image(x, y, b.gold ? "bubble-gold" : "bubble");
        const star = b.gold ? this.add.image(x, y, `e-${code(STAR)}`) : null;
        this.floaters.push({ X, z, h, r: (r * z) / F, age: 0, life: 6 + Math.random() * 2.5, sway: Math.random() * 6, img, star });
        if (score) {
          opts.onCatch?.(b.pid, b.gold ? 3 : 1);
          this.alinCheer(b.gold);
          if (b.gold) this.burst(x, y, 0xffc145, 16);
        }
        b.s = 0;
        b.gold = Math.random() < GOLD_CHANCE;
      }

      /** @param {Floater} f */
      pop(f, sparkle = true) {
        if (sparkle) this.burst(f.img.x, f.img.y, 0xffffff, 7, f.img.displayWidth / 2);
        f.img.destroy();
        f.star?.destroy();
      }

      take(key, make) {
        const list = (this.pools[key] ??= []);
        let o = list.find((x) => !x.visible);
        if (!o) list.push((o = make()));
        return o.setVisible(true).setAlpha(1);
      }
      burst(x, y, color, n = 10, spread = 60) {
        for (let i = 0; i < n; i++) {
          const d = this.take("dot", () => this.add.image(0, 0, "dot"));
          d.setPosition(x, y).setScale((2 * (5 + Math.random() * 5)) / DOT_PX).setTint(color).setDepth(95);
          const a = Math.random() * Math.PI * 2;
          const r = spread + Math.random() * 60;
          this.tweens.add({ targets: d, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, alpha: 0, scale: d.scale * 0.3, duration: 450 + Math.random() * 250, onComplete: () => d.setVisible(false) });
        }
      }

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
        for (const b of this.blowers.values()) {
          const l = levels.get(b.pid);
          const v = l && now - l.at < STALE_MS ? l.v : 0;
          b.blow += ((v > GATE ? v : 0) - b.blow) * Math.min(1, dt * 12);
          if (this.running && b.blow > GATE) {
            b.s += b.blow * GROW * dt;
            if (b.s >= 1) this.release(b);
          }
          this.drawForming(b);
        }
        // gelembung melayang: naik, menjauh, bergoyang ditiup angin; pecah saat waktunya habis
        const keep = [];
        for (const f of this.floaters) {
          f.age += dt;
          f.h += 0.32 * dt;
          f.z += 0.5 * dt;
          f.X += Math.sin(f.age * 1.3 + f.sway) * 0.25 * dt;
          const x = px(f.X, f.z);
          const y = py(f.z, f.h);
          const d = (2 * f.r * F) / f.z;
          f.img.setPosition(x, y).setDisplaySize(d * (1 + Math.sin(f.age * 5) * 0.03), d).setDepth(depthOf(f.z) + 0.5);
          f.star?.setPosition(x, y).setDisplaySize(d * 0.45, d * 0.45).setDepth(depthOf(f.z) + 0.6);
          if (f.age > f.life || y < -d) this.pop(f, y > 0);
          else keep.push(f);
        }
        this.floaters = keep;
      }
    };
  }

  window.BlowGame = {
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
    /** Kerasnya tiupan 0..1 dari HP. */
    input(pid, x) {
      levels.set(pid, { v: clamp(Number(x) || 0, 0, 1), at: performance.now() });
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
      return { running: scene.running, clock: Math.round(scene.clock * 10) / 10, floaters: scene.floaters.length, objs: scene.children.length, fps: Math.round(scene.game.loop.actualFps), blowers: [...scene.blowers.values()].map((b) => ({ s: Math.round(b.s * 100) / 100, blow: Math.round(b.blow * 100) / 100, gold: b.gold })) };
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
