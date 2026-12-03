// Joget Alin di TV: arena Phaser 1920x1080, panggung disko pseudo-3D. Lagu disintesis di sini (Web Audio, 100 BPM:
// kick, tepuk, hi-hat, bass, melodi C-G-Am-F) sehingga waktu tiap ketukan pasti. Not = nada melodi (rendah/tengah/tinggi
// -> jalur merah/kuning/biru) meluncur dari kejauhan ke garis ketuk. Pemain mengetuk tombol warna di HP (pesan "tap" dari
// server); dinilai di sini dengan jendela longgar ±0,3 dtk dan koreksi jeda HP->TV otomatis per pemain.
// Alin menari di samping: ganti pose tiap ketukan. Ramah anak: not terlewat tidak mengurangi apa pun.
// Lapor ke tv.js lewat opts.onCatch(pid, 1), opts.onSongEnd(), onReady(). Konteks audio dari opts.audio (tv.js).
(() => {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const W = 1920;
  const H = 1080;
  const HZ = 360;
  const F = 600;
  const px = (X, z) => W / 2 + (X * F) / z;
  const py = (z, h = 0) => HZ + ((1 - h) * F) / z;
  const depthOf = (z) => 100 - z * 6;

  const BPM = 100;
  const BEAT = 60 / BPM;
  const BAR = BEAT * 4;
  const LEAD = 2.0; // detik not terlihat sebelum sampai garis ketuk
  const Z_HIT = 1.45;
  const Z_FAR = 13;
  const LANE_X = [-0.75, 0, 0.75];
  const LANE_COLORS = [0xff5d73, 0xffc145, 0x4fb3ff];
  const WINDOW = 0.3; // jendela kena (detik)
  const GREAT = 0.12;
  const START_DELAY = 0.25; // detik dari start() sampai ketukan pertama
  const DOT_PX = 64;
  const DANCE = ["jump-1", "jump-2", "jump-3", "sorak", "senang", "tertawa", "melambai", "hati", "jempol"];
  const ALIN_H = 400;
  const code = (e) => Array.from(e).filter((c) => c !== "️").map((c) => c.codePointAt(0).toString(16)).join("-");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

  // ---------- lagu: akor per birama (I-V-vi-IV di C) dan melodi per birama [ketukan, midi] ----------
  const CHORDS = [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]]; // C, G, Am, F (nada dasar bass = [0])
  /** @type {[number, number][][]} */
  const MEL_A = [
    [[0, 72], [1, 76], [2, 79], [3, 76]],
    [[0, 74], [1, 71], [2, 67], [3, 71]],
    [[0, 72], [1, 69], [2, 76], [3, 72]],
    [[0, 69], [1, 72], [2, 77], [3, 74]],
  ];
  /** @type {[number, number][][]} */
  const MEL_B = [
    [[0, 79], [0.5, 79], [1, 76], [2, 72], [3, 76]],
    [[0, 74], [0.5, 74], [1, 79], [2, 67], [3, 71]],
    [[0, 76], [0.5, 76], [1, 72], [2, 69], [3, 72]],
    [[0, 77], [0.5, 77], [1, 74], [2, 72], [3, 67]],
  ];
  // bentuk lagu: 2 birama pembuka (tanpa melodi), bait, reff, bait, reff, penutup
  const FORM = ["intro", "intro", ..."AAAAAAAA", ..."BBBBBBBB", ..."AAAA", ..."BBB"];
  const lane = (m) => (m <= 69 ? 0 : m <= 74 ? 1 : 2);

  /** Daftar not: pada bait hanya ketukan 0 dan 2 tiap birama, pada reff setiap ketukan penuh. */
  function buildChart() {
    const notes = [];
    FORM.forEach((part, bar) => {
      if (part === "intro") return;
      const mel = (part === "A" ? MEL_A : MEL_B)[bar % 4];
      for (const [b, m] of mel) {
        if (b % 1) continue; // nada setengah ketukan hanya dimainkan, tidak jadi not
        if (part === "A" && b % 2) continue;
        notes.push({ t: bar * BAR + b * BEAT, lane: lane(m), hit: new Set(), shown: false, img: null, done: false });
      }
    });
    return notes;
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
  let mounting = null;
  let pendingStart = false;
  let opts = {};
  let players = [];

  // ---------- sintesis (dijadwalkan sedikit di depan waktu lagu) ----------
  /** @type {AudioContext | null} */
  let ac = null;
  let master = null;
  let noiseBuf = null;
  function audioReady() {
    ac = opts.audio && opts.audio.state === "running" ? opts.audio : null;
    if (!ac) return false;
    if (!master) {
      master = ac.createGain();
      master.gain.value = 0.55;
      master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } else master.gain.value = 0.55;
    return true;
  }
  function osc(type, freq, t, dur, vol, freqEnd) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  function noise(t, dur, vol, type, freq) {
    const s = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    s.buffer = noiseBuf;
    f.type = type;
    f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }
  /** Bunyikan satu ketukan (ke-`beat` sejak awal lagu) pada waktu audio `t`. */
  function playBeat(beat, t) {
    const bar = Math.floor(beat / 4);
    const b = beat % 4;
    const part = FORM[bar];
    if (!part) return;
    const chord = CHORDS[bar % 4];
    // drum
    if (b === 0 || b === 2) osc("sine", 150, t, 0.28, 0.9, 45);
    if (b === 1 || b === 3) noise(t, 0.16, 0.45, "bandpass", 1500);
    noise(t, 0.04, 0.12, "highpass", 7000);
    noise(t + BEAT / 2, 0.04, part === "B" ? 0.16 : 0.08, "highpass", 7000);
    // bass: nada dasar, oktaf naik di ketukan 3
    osc("triangle", mtof(chord[0] - 12 + (b === 2 ? 12 : 0)), t, BEAT * 0.9, 0.35);
    // akor lembut di awal birama
    if (b === 0) for (const m of chord) osc("sine", mtof(m + 12), t, BAR * 0.9, 0.05);
    if (part === "intro") return;
    const mel = (part === "A" ? MEL_A : MEL_B)[bar % 4];
    for (const [mb, m] of mel) {
      if (mb >= b && mb < b + 1) osc("square", mtof(m), t + (mb - b) * BEAT, BEAT * 0.45, 0.07);
    }
  }

  /**
   * @typedef {{ t: number, lane: number, hit: Set<string>, shown: boolean, img: Phaser.GameObjects.Image | null, done: boolean }} Note
   */

  function makeScene() {
    return class DanceScene extends Phaser.Scene {
      constructor() {
        super("dance");
      }

      preload() {
        for (const p of DANCE) this.load.image(`alin-${p}`, `${BASE}alin/${p}.webp`);
        this.load.image("alin-idle", `${BASE}alin/idle.webp`);
        AlinAnim.preload(this, ["idle", "joget", "sorak"]);
        for (const p of players) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 90, height: 90 });
      }

      create() {
        scene = this;
        /** @type {Record<string, any[]>} */
        this.pools = {};
        this.running = false;
        this.songT = -1;
        this.beatDone = -1;
        this.schedBeat = 0;
        /** @type {Note[]} */
        this.notes = [];
        /** @type {Map<string, {lat: number, chip: Phaser.GameObjects.Container}>} */
        this.dancers = new Map();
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
        // permata not (putih, diberi warna jalur): bola berkilau dengan tepi gelap
        tex("gem", 128, 128, () => {
          g.fillStyle(0xbdbdbd, 1).fillCircle(64, 64, 62);
          g.fillStyle(0xffffff, 1).fillCircle(60, 58, 52);
          g.fillStyle(0xffffff, 0.9).fillEllipse(44, 38, 34, 20);
        });
        tex("ring", 160, 160, () => g.lineStyle(10, 0xffffff, 1).strokeCircle(80, 80, 70));
        tex("beam", 200, 900, () => g.fillStyle(0xffffff, 0.18).fillTriangle(100, 0, 0, 900, 200, 900));
        g.destroy();
        if (!this.textures.exists("dance-sky")) {
          const t = this.textures.createCanvas("dance-sky", W, HZ + 2);
          const c = t.getContext();
          const grad = c.createLinearGradient(0, 0, 0, HZ);
          grad.addColorStop(0, "#3b2a78");
          grad.addColorStop(1, "#b05bd6");
          c.fillStyle = grad;
          c.fillRect(0, 0, W, HZ + 2);
          for (let i = 0; i < 90; i++) {
            c.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`;
            c.beginPath();
            c.arc(Math.random() * W, Math.random() * HZ * 0.9, 1 + Math.random() * 2.5, 0, Math.PI * 2);
            c.fill();
          }
          t.refresh();
        }
      }

      drawWorld() {
        this.add.image(0, 0, "dance-sky").setOrigin(0, 0).setDepth(0);
        // lampu sorot berayun
        this.beams = [0xff6fb5, 0x4fb3ff, 0xffc145, 0x7bd389].map((c, i) =>
          this.add.image(220 + i * 490, -20, "beam").setOrigin(0.5, 0).setTint(c).setDepth(1).setBlendMode(Phaser.BlendModes.ADD),
        );
        const g = this.add.graphics().setDepth(2);
        // lantai panggung: kotak-kotak berselang yang menyempit ke kejauhan
        g.fillStyle(0x2b1f4f, 1).fillRect(0, HZ, W, H - HZ);
        for (let z = 30, k = 0; z > 0.9; z /= 1.25, k++) {
          const y1 = py(z);
          const y2 = Math.min(H, py(z / 1.25));
          g.fillStyle(k % 2 ? 0x3a2a68 : 0x32245c, 1).fillRect(0, y1, W, y2 - y1);
        }
        // jalan not: tiga jalur berwarna
        const zn = Z_FAR;
        const zh = 1.05;
        const half = 0.36;
        LANE_X.forEach((X, i) => {
          g.fillStyle(LANE_COLORS[i], 0.16).fillPoints([{ x: px(X - half, zn), y: py(zn) }, { x: px(X + half, zn), y: py(zn) }, { x: px(X + half, zh), y: py(zh) }, { x: px(X - half, zh), y: py(zh) }], true);
        });
        g.lineStyle(4, 0xffffff, 0.35);
        for (const X of [-1.13, -0.38, 0.38, 1.13]) g.lineBetween(px(X, zn), py(zn), px(X, zh), py(zh));
        // garis ketuk: lingkaran tiap jalur (berdenyut tiap ketukan)
        this.hitRings = LANE_X.map((X, i) =>
          this.add.image(px(X, Z_HIT), py(Z_HIT), "ring").setTint(LANE_COLORS[i]).setDepth(40).setDisplaySize((0.5 * F) / Z_HIT, (0.5 * F) / Z_HIT * 0.5),
        );
        g.lineStyle(6, 0xffffff, 0.5).lineBetween(px(-1.2, Z_HIT), py(Z_HIT), px(1.2, Z_HIT), py(Z_HIT));
      }

      makeAlin() {
        // Alin menari di panggung kanan (ganti pose tiap ketukan)
        this.alinY = py(2.2);
        const a = this.add.sprite(px(2.55, 2.2), this.alinY, "alin-idle").setOrigin(0.5, 1).setDepth(depthOf(2.2));
        this.alin = a;
        this.alinPose("idle");
      }
      alinPose(pose) {
        const a = this.alin;
        if (AlinAnim.pose(this, a, pose, ALIN_H)) return; // pose diam beranimasi (napas & kedip)
        if (a.texture.key !== `alin-${pose}`) a.setTexture(`alin-${pose}`);
        const h = a.frame.realHeight || a.height;
        a.setScale(ALIN_H / h);
      }

      syncPlayers() {
        if (!this.dancers) return;
        const ids = new Set(players.map((p) => p.pid));
        for (const [pid, d] of this.dancers) {
          if (!ids.has(pid)) {
            d.chip.destroy();
            this.dancers.delete(pid);
          }
        }
        const missing = players.filter((p) => !this.textures.exists(`a-${code(p.avatar)}`));
        if (missing.length) {
          for (const p of missing) this.load.svg(`a-${code(p.avatar)}`, `${BASE}emoji/${code(p.avatar)}.svg`, { width: 90, height: 90 });
          this.load.once("complete", () => this.syncPlayers());
          this.load.start();
          return;
        }
        // barisan pemain di bawah garis ketuk
        const n = players.length;
        players.forEach((p, i) => {
          let d = this.dancers.get(p.pid);
          if (!d) {
            const color = Phaser.Display.Color.HexStringToColor(p.color).color;
            const chip = this.add.container(0, 0).setDepth(60);
            const g = this.add.graphics();
            g.fillStyle(color, 1).fillCircle(0, 0, 50);
            g.fillStyle(0xffffff, 1).fillCircle(0, 0, 42);
            chip.add([g, this.add.image(0, 0, `a-${code(p.avatar)}`).setDisplaySize(70, 70)]);
            d = { lat: 0.08, chip };
            this.dancers.set(p.pid, d);
          }
          d.chip.setPosition(W / 2 + (i - (n - 1) / 2) * 120, H - 62);
        });
      }

      begin() {
        this.notes = buildChart();
        this.running = true;
        this.beatDone = -1;
        this.schedBeat = 0;
        this.useAudio = audioReady();
        // waktu lagu dari jam audio (tepat); tanpa suara: jam halaman
        this.t0 = this.useAudio ? ac.currentTime + START_DELAY : performance.now() / 1000 + START_DELAY;
        this.ended = false;
      }

      halt() {
        this.running = false;
        if (master && ac) master.gain.setTargetAtTime(0, ac.currentTime, 0.1);
        for (const n of this.notes) n.img?.destroy();
        this.notes = [];
        this.alin.y = this.alinY;
        this.alinPose("sorak");
      }

      now() {
        return this.useAudio ? ac.currentTime : performance.now() / 1000;
      }

      tap(pid, laneIdx) {
        if (!this.running) return;
        const d = this.dancers.get(pid);
        if (!d) return;
        const t = this.now() - this.t0 - d.lat;
        let best = null;
        for (const n of this.notes) {
          if (n.lane !== laneIdx || n.hit.has(pid)) continue;
          const err = t - n.t;
          if (Math.abs(err) <= WINDOW && (!best || Math.abs(err) < Math.abs(best.err))) best = { n, err };
        }
        const ring = this.hitRings[laneIdx];
        if (!ring.getData("sx")) ring.setData({ sx: ring.scaleX, sy: ring.scaleY });
        ring.setScale(ring.getData("sx"), ring.getData("sy"));
        this.tweens.add({ targets: ring, scaleX: ring.getData("sx") * 1.15, scaleY: ring.getData("sy") * 1.15, duration: 70, yoyo: true });
        if (!best) return;
        best.n.hit.add(pid);
        // koreksi jeda HP->TV pemain ini pelan-pelan (dibatasi 0..0,25 dtk)
        d.lat = clamp(d.lat + best.err * 0.2, 0, 0.25);
        const color = LANE_COLORS[laneIdx];
        const x = px(LANE_X[laneIdx], Z_HIT);
        const y = py(Z_HIT);
        this.burst(x, y, color, 10);
        this.word(x, y - 110, Math.abs(best.err) < GREAT ? "Hebat!" : "Bagus!");
        this.tweens.add({ targets: d.chip, y: d.chip.y - 26, duration: 90, yoyo: true });
        if (best.n.img && !best.n.done) {
          best.n.done = true;
          const img = best.n.img;
          this.tweens.add({ targets: img, scale: img.scale * 1.6, alpha: 0, duration: 200, onComplete: () => img.setVisible(false) });
        }
        opts.onCatch?.(pid, 1);
      }

      take(key, make) {
        const list = (this.pools[key] ??= []);
        let o = list.find((x) => !x.visible);
        if (!o) list.push((o = make()));
        return o.setVisible(true).setAlpha(1);
      }
      burst(x, y, color, n) {
        for (let i = 0; i < n; i++) {
          const d = this.take("dot", () => this.add.image(0, 0, "dot"));
          d.setPosition(x, y).setScale((2 * (6 + Math.random() * 6)) / DOT_PX).setTint(color).setDepth(70);
          const a = Math.random() * Math.PI * 2;
          const r = 70 + Math.random() * 80;
          this.tweens.add({ targets: d, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, alpha: 0, scale: d.scale * 0.3, duration: 450, onComplete: () => d.setVisible(false) });
        }
      }
      word(x, y, text) {
        const t = this.take(`w-${text}`, () => this.add.text(0, 0, text, { fontFamily: "'Baloo 2', sans-serif", fontSize: "56px", fontStyle: "800", color: "#ffffff", stroke: "#2b2140", strokeThickness: 10 }).setOrigin(0.5));
        t.setPosition(x, y).setDepth(71);
        this.tweens.add({ targets: t, y: y - 70, alpha: 0, duration: 650, ease: "Cubic.easeOut", onComplete: () => t.setVisible(false) });
      }

      update() {
        const clock = performance.now() / 1000;
        this.beams.forEach((b, i) => (b.rotation = Math.sin(clock * 0.8 + i * 1.3) * 0.45));
        if (!this.running) return;
        const songT = this.now() - this.t0;
        // jadwalkan bunyi ketukan 0,35 dtk ke depan
        if (this.useAudio) {
          while (this.schedBeat * BEAT < songT + 0.35 && this.schedBeat < FORM.length * 4) {
            playBeat(this.schedBeat, this.t0 + this.schedBeat * BEAT);
            this.schedBeat++;
          }
        }
        // tiap ketukan: Alin ganti pose & melompat kecil, lingkaran ketuk berdenyut
        const beat = Math.floor(songT / BEAT);
        if (beat > this.beatDone && beat >= 0) {
          this.beatDone = beat;
          // Alin berjoget (animasi 30 frame, satu putaran = 4 ketukan; dimulai ulang tiap birama supaya tetap seirama)
          if (this.textures.exists("alin-joget")) {
            this.alinPose("joget");
            if (beat % 4 === 0) this.alin.play("alin-joget");
          } else {
            this.alinPose(DANCE[(beat * 5 + Math.floor(beat / 4)) % DANCE.length]);
            this.alin.setFlipX(Math.floor(beat / 2) % 2 === 1);
          }
          this.alin.y = this.alinY;
          this.tweens.add({ targets: this.alin, y: this.alinY - (beat % 2 ? 8 : 16), duration: BEAT * 300, yoyo: true, ease: "Quad.easeOut" });
          for (const r of this.hitRings) {
            r.setAlpha(1);
            this.tweens.add({ targets: r, alpha: 0.55, duration: BEAT * 800 });
          }
        }
        // not: muncul LEAD detik sebelum waktunya, meluncur dari jauh ke garis ketuk, lewat lalu memudar
        for (const n of this.notes) {
          const dt = n.t - songT;
          if (dt > LEAD || n.done && !n.img?.visible) continue;
          if (!n.img) n.img = this.add.image(0, 0, "gem").setTint(LANE_COLORS[n.lane]);
          if (n.done) continue;
          const z = Z_HIT + (dt / LEAD) * (Z_FAR - Z_HIT);
          if (z < 0.9) {
            n.done = true;
            n.img.setVisible(false);
            continue;
          }
          const size = (0.42 * F) / z;
          n.img.setPosition(px(LANE_X[n.lane], z), py(z, 0.12)).setDisplaySize(size, size).setDepth(depthOf(z) + 30).setAlpha(dt < -0.15 ? 0.5 : 1);
        }
        if (!this.ended && songT > FORM.length * BAR + 0.3) {
          this.ended = true;
          opts.onSongEnd?.();
        }
      }
    };
  }

  window.DanceGame = {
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
          backgroundColor: "#2b1f4f",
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
    input() {},
    /** Ketukan tombol warna dari HP (jalur 0 merah, 1 kuning, 2 biru). */
    tap(pid, laneIdx) {
      if ([0, 1, 2].includes(laneIdx)) scene?.tap(pid, laneIdx);
    },
    start() {
      if (scene) scene.begin();
      else pendingStart = true;
    },
    stop() {
      pendingStart = false;
      scene?.halt();
    },
    /** Panjang lagu (detik), untuk server/pengujian. */
    songSeconds: FORM.length * BAR,
    debug() {
      if (!scene) return { scene: false, pendingStart };
      const songT = scene.running ? scene.now() - scene.t0 : null;
      // not berikutnya (pengujian: mengetuk tepat waktu)
      const next = scene.notes.filter((n) => songT != null && n.t > songT - 0.05).slice(0, 3).map((n) => ({ t: Math.round((n.t - songT) * 1000), lane: n.lane }));
      return { running: scene.running, sound: !!scene.useAudio, songT, notes: scene.notes.length, hits: scene.notes.reduce((a, n) => a + n.hit.size, 0), next, lat: [...scene.dancers.values()].map((d) => Math.round(d.lat * 1000)), objs: scene.children.length, fps: Math.round(scene.game.loop.actualFps) };
    },
    destroy() {
      game?.destroy(true);
      game = null;
      scene = null;
      mounting = null;
    },
  };
})();
