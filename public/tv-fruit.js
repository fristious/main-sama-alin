// Tangkap Buah di TV: arena Phaser 1920x1080 (diskalakan ke layar). Buah jatuh, keranjang tiap pemain digerakkan
// oleh kemiringan HP (pesan "input" dari server, -1..1). Tangkapan dilaporkan ke server lewat opts.onCatch.
// Phaser dimuat hanya saat game ini dipilih (vendor/phaser-4.2.1.min.js, ±1,4 MB).
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const W = 1920;
  const H = 1080;
  const GROUND = 930; // garis rumput (tempat buah jatuh)
  // Pseudo-3D: kebun berperspektif dari cakrawala HZ ke depan; baris pohon pada beberapa kedalaman bergeser
  // berbeda saat "kamera" ikut keranjang (paralaks). Buah membesar saat mendekat dan punya bayangan di tanah.
  const HZ = 430; // garis cakrawala
  const CAM_PAN = 70; // geseran kamera maksimum (px pada kedalaman 1)
  const BASKET_Y = 960;
  const BASKET_W = 190;
  const FRUITS = ["🍎", "🍌", "🍊", "🍉", "🍇", "🍓", "🍐", "🍑", "🍏", "🥭"];
  const GOLD = "🌟";
  // Alin berlari bolak-balik di bukit di belakang keranjang; melompat saat ada bintang emas tertangkap
  const ALIN_POSES = ["idle", "jump-3", "sorak"];
  // Siklus lari 30 frame gaya 3D (assets/alin/run-hijau.gif -> alin/lari-3d.webp, tools/kunci_hijau.py), grid 6x5
  const RUN_FW = 163;
  const RUN_FH = 300;
  const RUN_FRAMES = 30;
  const ALIN_FEET = 820; // Alin berlari di antara pohon baris tengah
  const ALIN_H = 165;
  const DOT_PX = 64; // ukuran tekstur titik percikan
  const code = (e) => Array.from(e).filter((c) => c !== "️").map((c) => c.codePointAt(0).toString(16)).join("-");

  // Phaser dimuat sekali untuk semua arena (Tangkap Buah, Balap Putri)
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
        AlinAnim.preload(this, ["idle", "sorak"]);
        this.load.spritesheet("alin-run", `${BASE}alin/lari-3d.webp`, { frameWidth: RUN_FW, frameHeight: RUN_FH });
        for (const p of players) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 110, height: 110 });
      }

      create() {
        /** @type {Record<string, (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[]>} objek pakai ulang (take/release) */
        this.pools = {};
        scene = this;
        this.running = false;
        this.camX = 0;
        this.makeTextures();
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
        // langit bergradasi + matahari (satu gambar statis)
        this.add.image(0, 0, "fruit-sky").setOrigin(0, 0).setDepth(0);
        // awan berarak pelan
        this.clouds = [0, 1, 2].map((i) => {
          const c = this.add.image(300 + i * 600, 120 + (i % 2) * 80, "fruit-cloud").setDepth(1);
          c.speed = 12 + i * 6;
          return c;
        });
        // lapisan dari jauh ke dekat: [kedalaman z, gambar]; posisi x = tengah + (x_dunia - kamera)/z
        this.layers = [];
        const layer = (z, depth) => {
          const c = this.add.container(W / 2, 0).setDepth(depth);
          c.z3 = z;
          this.layers.push(c);
          return c;
        };
        // bukit jauh di cakrawala
        const far = layer(8, 2);
        const fh = this.add.graphics();
        fh.fillStyle(0xbfe3a4, 1);
        for (let x = -1500; x <= 1500; x += 420) fh.fillEllipse(x, HZ + 20, 640, 190);
        far.add(fh);
        // tanah berperspektif: pita rumput makin tebal ke depan + alur kebun yang menyempit ke titik hilang
        this.ground = this.add.graphics().setDepth(3);
        // baris pohon buah (jauh -> dekat)
        const rows = [[5, 4], [3.2, 5], [2.1, 6]];
        rows.forEach(([z, d], r) => {
          const row = layer(z, d * 2);
          const y = HZ + 520 / z; // alas pohon di tanah pada kedalaman z
          for (let i = -7; i <= 7; i++) {
            if (r === 2 && Math.abs(i) < 3) continue; // baris dekat: tengah kosong supaya buah & keranjang jelas
            const x = (i * 520 + (r % 2) * 260) / z;
            row.add(this.add.image(x, y, "orchard-tree").setOrigin(0.5, 1).setScale(1.15 / z + 0.05));
          }
        });
        this.drawGround(0);
      }

      /** Tanah berperspektif digambar ulang saat kamera bergeser (beberapa trapesium saja). */
      drawGround(camX) {
        const g = this.ground;
        g.clear();
        g.fillStyle(0x8fd06c, 1).fillRect(0, HZ, W, H - HZ);
        // pita rumput: tepi pita pada kedalaman z -> y = HZ + 520/z
        for (let z = 12, k = 0; z > 0.45; z /= 1.32, k++) {
          const y1 = HZ + 520 / z;
          const y2 = Math.min(H, HZ + 520 / (z / 1.32));
          if (k % 2) g.fillStyle(0x84c862, 1).fillRect(0, y1, W, y2 - y1);
        }
        // alur kebun: garis dari titik hilang ke depan (ikut geseran kamera di depan, tetap di titik hilang)
        g.lineStyle(10, 0x78bb58, 0.55);
        for (let i = -6; i <= 6; i++) {
          const xw = i * 520 - camX * 6;
          g.lineBetween(W / 2 + xw / 40, HZ + 2, W / 2 + xw / 0.5, HZ + 520 / 0.5);
        }
        // kabut tipis di cakrawala
        g.fillGradientStyle(0xe4f6ff, 0xe4f6ff, 0x8fd06c, 0x8fd06c, 0.9, 0.9, 0, 0).fillRect(0, HZ, W, 60);
      }

      makeTextures() {
        // titik percikan putih (diwarnai tint saat dipakai)
        if (!this.textures.exists("dot")) {
          const d = this.make.graphics({}, false);
          d.fillStyle(0xffffff, 1).fillCircle(DOT_PX / 2, DOT_PX / 2, DOT_PX / 2 - 1);
          d.generateTexture("dot", DOT_PX, DOT_PX);
          d.destroy();
        }
        skyTexture(this, "fruit-sky", W, HZ + 2, "#7cc8ff", "#e4f6ff", [1650, 140, 130, 90], 0.5);
        if (!this.textures.exists("fruit-cloud")) {
          // 3 elips; titik (150, 50) tekstur = pusat awan (origin 0.5)
          const c = this.make.graphics({}, false);
          c.fillStyle(0xffffff, 0.95).fillEllipse(150, 50, 220, 80).fillEllipse(80, 60, 140, 70).fillEllipse(220, 62, 150, 66);
          c.generateTexture("fruit-cloud", 300, 100);
          c.destroy();
        }
        if (this.textures.exists("orchard-tree")) return;
        const g = this.make.graphics({}, false);
        g.fillStyle(0x000000, 0.12).fillEllipse(150, 372, 200, 26);
        g.fillStyle(0x8a5a32, 1).fillRect(134, 220, 32, 152);
        g.fillStyle(0x4fa646, 1).fillCircle(150, 160, 118);
        g.fillStyle(0x5cb852, 1).fillCircle(95, 190, 70).fillCircle(210, 185, 72).fillCircle(150, 95, 70);
        for (const [x, y, c] of [[90, 150, 0xff6b6b], [170, 110, 0xffa94d], [210, 200, 0xff6b6b], [130, 220, 0xffe066], [200, 140, 0xff8fc4], [110, 90, 0xffa94d]]) g.fillStyle(c, 1).fillCircle(x, y, 15);
        g.generateTexture("orchard-tree", 300, 380);
        g.clear();
        g.fillStyle(0x2b2140, 1).fillEllipse(60, 20, 120, 40);
        g.generateTexture("shadow", 120, 40);
        g.destroy();
      }

      makeAlin() {
        this.anims.create({ key: "alin-lari", frames: this.anims.generateFrameNumbers("alin-run", { start: 0, end: RUN_FRAMES - 1 }), frameRate: 15, repeat: -1 });
        const a = this.add.sprite(W * 0.3, ALIN_FEET, "alin-idle").setOrigin(0.5, 1).setDepth(11);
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
          a.alinPose = "run";
          // ganti ke lari juga bila animasi lain (mis. diam) sedang berjalan
          if (a.anims.currentAnim?.key !== "alin-lari" || !a.anims.isPlaying) a.play("alin-lari");
          a.setScale((ALIN_H * 1.05) / RUN_FH);
          return;
        }
        if (AlinAnim.pose(this, a, pose, ALIN_H)) return; // pose diam beranimasi (napas & kedip)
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
          if (a.alinPose !== "idle" && a.alinPose !== "sorak") this.alinPose("idle");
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
        const c = this.add.container(W / 2, BASKET_Y).setDepth(20);
        const color = Phaser.Display.Color.HexStringToColor(p.color).color;
        const g = this.add.graphics();
        const hw = BASKET_W / 2;
        // bayangan di tanah
        g.fillStyle(0x2b2140, 0.18).fillEllipse(0, 52, BASKET_W + 30, 34);
        // badan keranjang (trapesium) dengan sisi kiri lebih terang, kanan lebih gelap = tampak bulat
        g.fillStyle(0xb5763a, 1).fillPoints([{ x: -hw, y: -40 }, { x: hw, y: -40 }, { x: hw - 22, y: 45 }, { x: -hw + 22, y: 45 }], true);
        g.fillStyle(0xcf9150, 1).fillPoints([{ x: -hw, y: -40 }, { x: -hw * 0.35, y: -40 }, { x: -hw * 0.35 + 8, y: 45 }, { x: -hw + 22, y: 45 }], true);
        g.fillStyle(0x93592a, 1).fillPoints([{ x: hw * 0.55, y: -40 }, { x: hw, y: -40 }, { x: hw - 22, y: 45 }, { x: hw * 0.55 - 6, y: 45 }], true);
        g.fillStyle(0xa8682f, 1).fillEllipse(0, 45, BASKET_W - 44, 18);
        g.lineStyle(5, 0x8f5a28, 0.9);
        for (let i = -3; i <= 3; i++) g.lineBetween(i * 26, -34, i * 22, 50);
        g.lineBetween(-hw + 10, 2, hw - 10, 2);
        // mulut keranjang: lubang gelap (tampak dari atas sedikit) + bibir berwarna pemain
        g.fillStyle(color, 1).fillEllipse(0, -42, BASKET_W + 24, 46);
        g.fillStyle(0x5e3816, 1).fillEllipse(0, -44, BASKET_W - 6, 28);
        g.fillStyle(0x7a4a20, 1).fillEllipse(0, -38, BASKET_W - 40, 14);
        g.fillStyle(0xffffff, 0.35).fillEllipse(-hw * 0.45, -56, 50, 10);
        const avatar = this.add.image(0, -118, `a-${code(p.avatar)}`).setDisplaySize(96, 96);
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
        for (const f of /** @type {Phaser.GameObjects.Image[]} */ (this.fruits.getChildren())) f.shadow?.destroy();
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
        const f = this.add.image(x, -70, `f-${code(e)}`).setDisplaySize(gold ? 120 : 104, gold ? 120 : 104).setDepth(25);
        // ukuran penuh saat sampai keranjang; mulai lebih kecil (datang dari kejauhan)
        f.full = f.scale;
        f.setScale(f.full * 0.55);
        f.shadow = this.add.image(x, GROUND + 50, "shadow").setDepth(15).setAlpha(0).setScale(0.3);
        const t = this.elapsed / 60000;
        f.vy = (250 + 170 * t) * (0.85 + Math.random() * 0.3);
        f.spin = (Math.random() - 0.5) * 2.4;
        f.pts = gold ? 3 : 1;
        f.alive = true;
        f.pulse = gold;
        this.fruits.add(f);
      }

      catchFruit(f, pid, basket) {
        f.alive = false;
        f.shadow.destroy();
        opts.onCatch?.(pid, f.pts);
        this.tweens.add({ targets: f, x: basket.x, y: BASKET_Y - 30, scale: 0.2, alpha: 0, duration: 180, onComplete: () => f.destroy() });
        this.tweens.add({ targets: basket, scaleX: 1.08, scaleY: 0.92, yoyo: true, duration: 90 });
        this.points(basket.x, BASKET_Y - 210, f.pts, f.pts > 1 ? 72 : 56, 30);
        if (f.pts > 1) {
          this.burst(basket.x, BASKET_Y - 60, 0xffc145);
          this.alinJump();
        }
        else this.burst(basket.x, BASKET_Y - 60, 0xffffff, 6);
      }

      burst(x, y, color, n = 14) {
        for (let i = 0; i < n; i++) {
          const d = this.dot(x, y, 8 + Math.random() * 6, color, 30);
          const a = Math.random() * Math.PI * 2;
          const r = 80 + Math.random() * 90;
          this.tweens.add({ targets: d, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r - 40, alpha: 0, scale: d.scale * 0.3, duration: 500 + Math.random() * 300, onComplete: () => this.release(d) });
        }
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
        let sum = 0;
        for (const [pid, b] of this.baskets) {
          const t = targets.get(pid) ?? 0;
          sum += t;
          const tx = this.xFor(t);
          b.x += (tx - b.x) * Math.min(1, dt * 14);
          // keranjang sedikit miring ke arah gerak (terasa berat & bulat)
          b.angle = Phaser.Math.Clamp((tx - b.x) * 0.05, -8, 8);
        }
        // kamera ikut rata-rata keranjang pelan-pelan: lapisan dekat bergeser lebih jauh dari yang jauh
        const camT = this.baskets.size ? (sum / this.baskets.size) * CAM_PAN : 0;
        const camX = this.camX + (camT - this.camX) * Math.min(1, dt * 1.5);
        if (Math.abs(camX - this.camX) > 0.05) {
          this.camX = camX;
          for (const l of this.layers) l.x = W / 2 - (camX * 3) / l.z3;
          this.drawGround(camX);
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
        for (const f of /** @type {Phaser.GameObjects.Image[]} */ (this.fruits.getChildren().slice())) {
          if (!f.alive) continue;
          f.y += f.vy * dt;
          f.rotation += f.spin * dt;
          // makin dekat ke tanah: makin besar, bayangan makin jelas
          const k = Phaser.Math.Clamp((f.y + 70) / (BASKET_Y + 10), 0, 1);
          const pulse = f.pulse ? 1 + Math.sin(this.elapsed / 50) * 0.08 : 1;
          f.setScale(f.full * (0.55 + 0.45 * k) * pulse);
          f.shadow.setPosition(f.x, GROUND + 50).setAlpha(0.05 + 0.3 * k).setScale(0.35 + 0.75 * k, 0.35 + 0.6 * k);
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
            f.shadow.destroy();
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
      return scene ? { running: scene.running, elapsed: Math.round(scene.elapsed), spawnIn: Math.round(scene.spawnIn), fruits: scene.fruits.getLength(), baskets: scene.baskets.size, objs: scene.children.length, pendingStart } : { scene: false, pendingStart };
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
