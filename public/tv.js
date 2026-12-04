// Layar TV: membuat ruang, menampilkan lobi/permainan, memutar suara. Remote TV: OK = mulai/main lagi & nyalakan suara.
(() => {
  /** Elemen menurut id (jenisnya beragam: input, canvas, img, tombol). @param {string} id @returns {any} */
  const $ = (id) => document.getElementById(id);
  // Jalur dasar (mis. "/alin/" di fristious.my.id, "/" di jaringan rumah): semua alamat relatif terhadapnya.
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const screens = ["lobby", "intro", "play", "fruit", "race", "throw", "blow", "garden", "memory", "dance", "paint", "statue", "puzzle", "write", "end"];
  let ws = null;
  let state = null;
  let lastPhase = null;
  let lastRound = null;

  // ---------- suara ----------
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = AC ? new AC() : null;
  const sounds = {};
  function unlock() {
    if (ctx && ctx.state !== "running") ctx.resume();
    $("sound-hint").classList.add("hidden");
  }
  // Petunjuk "tekan OK untuk suara" hanya di lobi, supaya tidak menutupi permainan.
  function checkSound() {
    const need = !splashOn && ctx && ctx.state !== "running" && (!state || state.phase === "lobby");
    $("sound-hint").classList.toggle("hidden", !need);
  }
  async function load(name) {
    if (!ctx || sounds[name]) return sounds[name];
    const buf = await fetch(`${BASE}sounds/${name}.m4a`).then((r) => r.arrayBuffer());
    sounds[name] = await ctx.decodeAudioData(buf);
    return sounds[name];
  }
  async function playSample(name, { gain = 1, max = 3.5 } = {}) {
    if (!ctx || !name) return;
    try {
      const b = await load(name);
      const s = ctx.createBufferSource();
      const g = ctx.createGain();
      s.buffer = b;
      g.gain.value = gain;
      s.connect(g).connect(ctx.destination);
      s.start();
      const end = Math.min(b.duration, max);
      g.gain.setValueAtTime(gain, ctx.currentTime + end - 0.3);
      g.gain.linearRampToValueAtTime(0, ctx.currentTime + end);
      s.stop(ctx.currentTime + end);
    } catch (e) {
      /* suara gagal dimuat: permainan tetap jalan */
    }
  }
  // Nada sintetis kecil: lonceng, fanfare, tik
  /** @param {number} freq @param {number} t0 @param {number} dur @param {OscillatorType} [type] @param {number} [vol] */
  function tone(freq, t0, dur, type = "sine", vol = 0.25) {
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ctx.currentTime + t0);
    g.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + t0);
    o.stop(ctx.currentTime + t0 + dur + 0.05);
  }
  const sfx = {
    join: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.25, "triangle")),
    tick: () => tone(880, 0, 0.12, "square", 0.08),
    go: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.35, "triangle", 0.3)),
    answered: () => tone(1200, 0, 0.1, "sine", 0.12),
    reveal: () => [784, 988, 1175].forEach((f, i) => tone(f, i * 0.09, 0.3, "sine", 0.25)),
    end: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.14, 0.4, "triangle", 0.3)),
    catch1: () => [880, 1320].forEach((f, i) => tone(f, i * 0.05, 0.12, "triangle", 0.18)),
    catch3: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.06, 0.2, "triangle", 0.25)),
    // Balap Putri: rintangan (boing turun), sihir (kilau naik), sampai istana (lonceng)
    bump: () => [440, 330, 247].forEach((f, i) => tone(f, i * 0.07, 0.16, "sine", 0.22)),
    magic: () => [1047, 1319, 1568, 2093, 2637].forEach((f, i) => tone(f, i * 0.05, 0.25, "sine", 0.16)),
    finish: () => [784, 1047, 1319, 1568].forEach((f, i) => tone(f, i * 0.11, 0.5, "triangle", 0.28)),
    // Lempar Bola: wus (nada turun cepat), meleset (pluk lembut)
    whoosh: () => [700, 520, 380].forEach((f, i) => tone(f, i * 0.04, 0.1, "sine", 0.08)),
    miss: () => [392, 330].forEach((f, i) => tone(f, i * 0.08, 0.14, "sine", 0.12)),
    // Kebun Alin: menanam (pluk naik)
    plant: () => [330, 494].forEach((f, i) => tone(f, i * 0.06, 0.12, "triangle", 0.14)),
  };

  // ---------- suara Alin: rekaman per balon kata (public/sounds/alin/, sumber assets/suara-alin/) ----------
  const VOICE = {
    "Halo! Ayo main sama Alin!": "01-halo",
    "Yeay! Pilih game di HP ya": "02-pilih-game",
    "Hewan apa ya?": "03-hewan-apa",
    "Suara siapa ya?": "04-suara-siapa",
    "Yeay, betul!": "05-betul",
    "Ups! Coba lagi ya": "06-ups",
    "Ayo kita hitung!": "07-ayo-hitung",
    "Huruf apa ya?": "08-huruf-apa",
    "Pintar!": "09-pintar",
    "Hore, ada teman baru!": "10-teman-baru",
    "Siap? Satu, dua, tiga… Ayo!": "11-siap",
    "Wah, bintang emas!": "12-bintang",
    "Hebat semua!": "13-hebat",
    "Main lagi yuk!": "14-main-lagi",
    "Ayo tangkap buahnya!": "15-tangkap",
    // rekaman 16-41 (DAFTAR REKAMAN.txt di NAS); selama filenya belum ada, balon kata tampil tanpa suara
    "Ayo cari pasangannya!": "16-cari-pasangan",
    "Hmm… belum sama": "17-belum-sama",
    "Ayo menggambar!": "18-menggambar",
    "Wah, bagus semua!": "19-bagus-semua",
    "Ayo balapan ke istana!": "20-balapan",
    "Ayo lempar bolanya!": "21-lempar",
    "Ayo tiup gelembungnya!": "22-tiup",
    "Ayo berkebun bersama!": "23-berkebun",
    "Ayo joget sama Alin!": "24-joget-alin",
    "Ayo joget!": "25-joget",
    "Diam! Jadi patung!": "26-diam",
    "Hebat, semua jadi patung!": "27-semua-patung",
    "Hihi, ada yang goyang!": "28-ada-goyang",
    "Mana yang beda?": "29-mana-beda",
    "Yang ini terbalik!": "30-terbalik",
    "Yang ini miring!": "31-miring",
    "Yang ini menghadap ke arah lain!": "32-hadap-lain",
    "Yang ini lebih besar!": "33-lebih-besar",
    "Yang ini lebih kecil!": "34-lebih-kecil",
    "Yang ini warnanya beda!": "35-warna-beda",
    "Yang ini gambarnya beda!": "36-gambar-beda",
    "Ayo susun bersama!": "37-susun",
    "Alin bantu ya!": "38-alin-bantu",
    "Ayo tulis hurufnya!": "39-tulis-huruf",
    "Ayo tulis angkanya!": "40-tulis-angka",
    "Tulisannya bagus!": "41-tulisan-bagus",
  };
  let voiceSrc = null;
  /** Putar satu rekaman Alin (yang sebelumnya dihentikan supaya tidak bertumpuk). Hasil: durasi detik (0 bila tidak diputar). */
  async function alinVoice(file) {
    if (!ctx || !file || ctx.state !== "running") return 0;
    try {
      const b = await load(`alin/${file}`);
      if (voiceSrc) {
        try {
          voiceSrc.stop();
        } catch {}
      }
      const s = ctx.createBufferSource();
      const g = ctx.createGain();
      s.buffer = b;
      g.gain.value = 1.1;
      s.connect(g).connect(ctx.destination);
      s.start();
      voiceSrc = s;
      return b.duration;
    } catch {
      return 0;
    }
  }
  /**
   * Isi balon kata; bila teksnya berubah Alin mengucapkannya (voice:false = hanya tulisan).
   * Hasil: janji yang selesai saat rekaman mulai diputar (durasi detik; 0 bila tidak ada suara).
   */
  function bubble(el, text, { voice = true } = {}) {
    if (el.textContent === text && el.dataset.said) return Promise.resolve(0);
    el.textContent = text;
    el.dataset.said = "1";
    return voice ? alinVoice(VOICE[text]) : Promise.resolve(0);
  }
  // ---------- layar pembuka: gambar diam -> OK -> video logo bersuara -> lobi ----------
  const splash = $("splash");
  let splashOn = !!splash;
  let splashVideo = false; // video sedang diputar (OK berikutnya = lewati)
  /** Tombol OK / ketuk di layar pembuka. */
  function pressSplash() {
    if (!splashOn) return;
    if (splashVideo || matchMedia("(prefers-reduced-motion: reduce)").matches) return closeSplash(true);
    unlock(); // tombol pertama: suara menyala (Web Audio) dan video boleh bersuara
    const v = $("splash-video");
    splashVideo = true;
    splash.classList.add("playing");
    const done = () => splashOn && closeSplash(true);
    v.onended = done;
    v.onerror = done;
    v.muted = false;
    v.currentTime = 0;
    Promise.resolve(v.play()).catch(done); // gagal diputar (codec/izin): langsung ke lobi
    setTimeout(done, ((Number.isFinite(v.duration) ? v.duration : 10) + 2) * 1000); // jaring pengaman bila "ended" tak datang
  }
  /** Tutup layar pembuka. withSound: tombol ditekan -> suara menyala dan Alin menyapa di lobi. */
  function closeSplash(withSound) {
    if (!splashOn) return;
    splashOn = false;
    splash.classList.add("out");
    setTimeout(() => {
      $("splash-video").pause();
      splash.remove();
    }, 700);
    if (!withSound) return checkSound();
    unlock();
    Promise.resolve(ctx?.resume()).then(() => {
      delete $("lobby-bubble").dataset.said;
      setTimeout(lobbyBubble, 500);
    });
  }
  splash?.addEventListener("click", pressSplash);

  let joinHold = 0; // selama "Hore, ada teman baru!" balon lobi tidak diganti
  let pilihSaid = false; // "Pilih game di HP" cukup diucapkan sekali per kunjungan lobi
  let starVoiceAt = 0;
  function lobbyBubble() {
    if (!state || state.phase !== "lobby" || Date.now() < joinHold) return;
    const n = state.players.length;
    const text = n ? "Yeay! Pilih game di HP ya" : "Halo! Ayo main sama Alin!";
    // Selama layar pembuka: tulisan saja; sapaan bersuara setelah OK (closeSplash)
    if (splashOn) {
      $("lobby-bubble").textContent = text;
      return;
    }
    const voice = !n || !pilihSaid;
    if (n && voice && $("lobby-bubble").textContent !== text) pilihSaid = true;
    bubble($("lobby-bubble"), text, { voice });
  }

  // ---------- koneksi ----------
  function connect() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const saved = sessionStorage.getItem("msa-room") || "";
    ws = new WebSocket(`${proto}://${location.host}${BASE}ws?role=tv&room=${saved}`);
    ws.onopen = () => $("conn").classList.add("hidden");
    ws.onmessage = (e) => onMsg(JSON.parse(e.data));
    ws.onclose = () => {
      $("conn").classList.remove("hidden");
      setTimeout(connect, 2000);
    };
  }
  const send = (m) => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));

  function onMsg(m) {
    if (m.t === "room") {
      sessionStorage.setItem("msa-room", m.code);
      $("qr").src = BASE + m.qr;
      $("code").textContent = m.code;
      $("join-url").textContent = m.joinUrl.replace(/^https?:\/\//, "").replace(/\/\?r=.*$/, "");
    } else if (m.t === "state") {
      state = m;
      // TV dimuat ulang di tengah permainan: langsung ke permainan tanpa layar pembuka
      if (splashOn && m.phase !== "lobby") closeSplash(false);
      render();
    } else if (m.t === "event") onEvent(m.ev);
    else if (m.t === "input") arenaEngine()?.input(m.pid, m.x);
    else if (m.t === "wiggle") statueWiggle(m.pid, m.x);
    else if (m.t === "throw" && window.ThrowGame) {
      ThrowGame.throwBall(m.pid, m.aim, m.power);
      sfx.whoosh();
    } else if (m.t === "ink") (state?.gameId === "tulis-huruf" ? writeInk(m) : paintInk(m));
    else if (m.t === "clear") (state?.gameId === "tulis-huruf" ? writeClear(m.pid) : paintClear(m.pid));
    else if (m.t === "tap" && window.DanceGame) {
      DanceGame.tap(m.pid, m.lane);
    } else if (m.t === "plant" && window.GardenGame) {
      if (GardenGame.plant(m.pid, m.seed)) sfx.plant();
    } else if (m.t === "magic" && window.RaceGame) {
      RaceGame.magic(m.pid);
      sfx.magic();
    }
  }

  function onEvent(e) {
    if (e.t === "joined") {
      sfx.join();
      // Alin melompat senang menyambut pemain baru
      const a = $("lobby-alin");
      setAlin(a, "jump-3");
      joinHold = Date.now() + 2600;
      bubble($("lobby-bubble"), "Hore, ada teman baru!");
      setTimeout(lobbyBubble, 2700);
      clearTimeout(onEvent.alinT);
      onEvent.alinT = setTimeout(() => setAlin(a, "melambai-anim"), 1400);
    }
    else if (e.t === "caught-moving") statueCaught(e.pid);
    else if (e.t === "placed") puzzlePlaced(e.pid, e.piece);
    else if (e.t === "letter") sfx.go();
    else if (e.t === "traced") {
      playSample("sfx/benar", { gain: 0.8 });
      confetti(30);
    } else if (e.t === "letters-shown" && e.any) sfx.reveal();
    else if (e.t === "puzzle-start") sfx.go();
    else if (e.t === "puzzle-done") {
      playSample("sfx/benar", { gain: 0.9 });
      confetti(120);
    }
    else if (e.t === "statue-result") statueResult(e);
    else if (e.t === "answered") sfx.answered();
    else if (e.t === "flip") {
      sfx.answered();
      if (e.sound) setTimeout(() => playSample(e.sound, { gain: 0.8, max: 1.6 }), 250);
    } else if (e.t === "match") {
      setTimeout(() => {
        playSample("sfx/benar", { gain: 0.9 });
        confetti(50);
        setAlin($("mem-alin-img"), "tepuk-anim");
        bubble($("mem-bubble"), "Yeay, betul!");
      }, 450);
    } else if (e.t === "miss") {
      setTimeout(() => {
        sfx.miss();
        setAlin($("mem-alin-img"), "bingung");
        bubble($("mem-bubble"), "Hmm… belum sama");
      }, 450);
    } else if (e.t === "turn") sfx.join();
    else if (e.t === "theme") sfx.go();
    else if (e.t === "gallery") {
      sfx.reveal();
      confetti(80);
    }
    else if (e.t === "play") {
      if (e.kind === "dengar" && e.sound) {
        // Alin bertanya dulu ("Suara siapa ya?"), baru suara hewannya (dua kali)
        alinVoice(VOICE["Suara siapa ya?"]).then((d) => {
          const t0 = d ? d * 1000 + 300 : 0;
          setTimeout(() => state && state.phase === "question" && playSample(e.sound, { gain: 1.2 }), t0);
          setTimeout(() => state && state.phase === "question" && playSample(e.sound, { gain: 1.2 }), t0 + 4200);
        });
      } else if (e.sound) setTimeout(() => state && state.phase === "question" && playSample(e.sound, { gain: 0.9, max: 2.5 }), 3000);
      else sfx.tick();
    } else if (e.t === "reveal") {
      // Ada yang benar: bunyi benar + konfeti; tidak ada: bunyi salah yang lembut
      playSample(e.correct > 0 ? "sfx/benar" : "sfx/salah", { gain: e.correct > 0 ? 0.9 : 0.7 });
      if (e.correct > 0) confetti(60);
    } else if (e.t === "end") {
      sfx.end();
      confetti(220);
      // "Hebat semua!" lalu "Main lagi yuk!"
      const eb = $("end-bubble");
      eb.textContent = "";
      delete eb.dataset.said;
      setTimeout(() => {
        if (!state || state.phase !== "end") return;
        bubble(eb, "Hebat semua!");
        setTimeout(() => state && state.phase === "end" && bubble(eb, "Main lagi yuk!"), 3200);
      }, 1100);
    }
  }
  onEvent.alinT = 0; // penunda lambaian Alin di lobi

  // ---------- tampilan ----------
  function show(id) {
    for (const s of screens) $(s).classList.toggle("active", s === id);
  }

  function pcard(p, extra = "") {
    const d = document.createElement("div");
    d.className = `pcard${p.online ? "" : " off"}`;
    d.style.setProperty("--c", p.color);
    d.innerHTML = `<span class="emoji">${emo(p.avatar)}</span><div class="name"></div>${extra}`;
    d.querySelector(".name").textContent = p.name;
    return d;
  }

  function render() {
    const { phase, players, view } = state;
    if (phase !== "lobby") pilihSaid = false;
    const kind = ARENAS[state.gameId] && ["intro", "go", "play"].includes(phase) ? ARENAS[state.gameId] : null;
    if (lastPhase === "dance" && phase !== "dance") statueMusic.pause();
    if (phase === "lobby" || phase === "end") statueMusic.reset();
    if (!kind && lastPhase === "play" && lastArena) {
      ENGINES[lastArena]()?.stop();
      stopMusic();
    }
    if (state.gameId === "tulis-huruf" && (phase === "write" || phase === "show")) {
      show("write");
      renderWrite(phase, players, view);
    } else if (state.gameId === "puzzle-bersama" && (phase === "build" || phase === "done")) {
      show("puzzle");
      renderPuzzle(phase, players, view);
    } else if (state.gameId === "patung-joget" && STATUE_PHASES.includes(phase)) {
      show("statue");
      renderStatue(phase, players, view);
    } else if (kind) {
      show(kind);
      if (ENGINES[kind]()) renderArena(kind, phase, players, view);
      else awaitArena(kind);
    } else if (phase === "lobby") {
      show("lobby");
      const grid = $("lobby-players");
      grid.replaceChildren(...players.map((p) => pcard(p)));
      for (let i = players.length; i < Math.max(4, players.length); i++) {
        const s = document.createElement("div");
        s.className = "slot";
        s.textContent = "+";
        grid.append(s);
      }
      $("lobby-title").textContent = players.length ? `${players.length} pemain siap!` : "Siapa yang ikut main?";
      lobbyBubble();
      $("lobby-hint").classList.toggle("hidden", !players.length);
    } else if (phase === "intro") {
      show("intro");
      const intro = INTROS[state.gameId] ?? INTROS["tebak-hewan"];
      $("intro-title").textContent = intro[0];
      $("intro-sub").textContent = intro[1];
      setAlin($("intro-alin"), intro[2]);
      if (lastPhase !== "intro") countdown();
    } else if (phase === "draw" || phase === "gallery") {
      show("paint");
      renderPaint(phase, players, view);
    } else if (phase === "cards") {
      show("memory");
      renderMemory(players, view);
    } else if (phase === "question" || phase === "reveal") {
      show("play");
      renderPlay(phase, players, view);
    } else if (phase === "end") {
      show("end");
      renderEnd(players);
    }
    lastPhase = phase;
    checkSound();
  }


  // Layar pembuka game tanpa arena: [judul, petunjuk, pose Alin]
  const INTROS = {
    "tebak-hewan": ["Tebak Hewan!", "Lihat atau dengar hewannya, lalu tekan gambar yang sama di HP", "kaca-pembesar"],
    "tebak-anomali": ["Tebak Anomali!", "Semua gambar sama, tapi ada satu yang beda sendiri. Temukan, lalu tekan kotak yang warnanya sama di HP!", "kaca-pembesar"],
    "tulis-huruf": ["Tulis Huruf!", "Tebalkan huruf dan angka dengan jari di HP, mulai dari titik nomor 1. Tulisan semua muncul di TV!", "menunjuk"],
    "puzzle-bersama": ["Puzzle Bersama!", "Gambarnya dipecah! Tiap orang punya kepingan di HP. Seret ke tempat yang benar, lihat bayangannya di TV", "menunjuk"],
    "kuis-pintar": ["Kuis Pintar!", "Hitung bendanya atau tebak huruf depannya, lalu tekan jawabannya di HP", "menunjuk"],
    "lukis-bersama": ["Lukis Bersama!", "Lihat gambar di TV, lalu gambar dengan jari di HP. Gambarmu muncul di sini!", "menunjuk"],
    "ingat-kartu": ["Ingat Kartu!", "Bergiliran buka dua kartu di HP. Ingat-ingat hewannya, cari pasangannya!", "kaca-pembesar"],
  };

  // ---------- Lukis Bersama: bingkai tiap pemain di dinding galeri, goresan digambar saat datang ----------
  const paint = { round: 0, frames: new Map(), last: new Map() }; // frames: pid -> {el, ctx}
  function paintFrame(p) {
    let f = paint.frames.get(p.pid);
    if (!f) {
      const el = document.createElement("div");
      el.className = "pframe";
      el.innerHTML = `<div class="pframe-wood"><canvas width="640" height="480"></canvas></div><div class="plabel"><span class="pav"></span><b></b><span class="pdone"></span></div>`;
      const ctx = el.querySelector("canvas").getContext("2d");
      f = { el, ctx };
      paint.frames.set(p.pid, f);
      Paint.redraw(ctx, []);
    }
    return f;
  }
  function paintInk(m) {
    const f = paint.frames.get(m.pid);
    if (!f) return;
    const prev = m.n ? null : paint.last.get(m.pid) ?? null;
    paint.last.set(m.pid, Paint.seg(f.ctx, m.c, m.w, m.p, prev));
  }
  function paintClear(pid) {
    const f = paint.frames.get(pid);
    if (f) Paint.redraw(f.ctx, []);
    paint.last.delete(pid);
  }
  function renderPaint(phase, players, v) {
    const fresh = paint.round !== v.round;
    if (fresh) {
      paint.round = v.round;
      paint.last.clear();
    }
    const wall = $("paint-wall");
    const n = players.length;
    const cols = n <= 3 ? n : n <= 4 ? 2 : n <= 6 ? 3 : 4;
    const rows = Math.ceil(n / cols);
    wall.style.setProperty("--fw", `min(${(64 / cols).toFixed(1)}vw, ${((58 / rows - 6) * 4 / 3).toFixed(1)}vh)`);
    wall.style.gridTemplateColumns = `repeat(${cols}, auto)`;
    const els = players.map((p, i) => {
      const f = paintFrame(p);
      // TV baru tersambung / ronde baru: gambar ulang dari keadaan server
      if (fresh || !f.el.isConnected) Paint.redraw(f.ctx, v.art[p.pid] || []);
      f.el.style.setProperty("--c", p.color);
      f.el.style.setProperty("--ry", `${((i % cols) - (cols - 1) / 2) * -9}deg`);
      f.el.querySelector(".pav").innerHTML = emo(p.avatar);
      f.el.querySelector("b").textContent = p.name;
      f.el.querySelector(".pdone").innerHTML = v.done.includes(p.pid) ? emo("✅") : "";
      return f.el;
    });
    wall.replaceChildren(...els);
    wall.classList.toggle("show", phase === "gallery");
    $("paint-round").textContent = `Gambar ${v.round} / ${v.rounds}`;
    setEmo($("paint-emoji"), v.emoji);
    $("paint-word").textContent = phase === "gallery" ? "Pameran!" : `Gambar ${v.word.toLowerCase()}!`;
    const bar = $("paint-timer");
    if (phase === "draw" && (fresh || bar.dataset.round !== String(v.round))) {
      bar.dataset.round = String(v.round);
      bar.style.transition = "none";
      bar.style.transform = `scaleX(${v.endsIn / v.drawMs})`;
      bar.offsetWidth;
      bar.style.transition = `transform ${v.endsIn}ms linear`;
      bar.style.transform = "scaleX(0)";
    } else if (phase === "gallery") {
      bar.style.transition = "none";
      bar.style.transform = "scaleX(0)";
    }
    setAlin($("paint-alin-img"), phase === "gallery" ? "kagum" : "menunjuk");
    bubble($("paint-bubble"), phase === "gallery" ? "Wah, bagus semua!" : "Ayo menggambar!");
  }

  // ---------- Ingat Kartu: meja kartu (CSS 3D), kartu berbalik saat dibuka ----------
  let memTurnShown = null;
  function renderMemory(players, v) {
    const grid = $("mem-grid");
    grid.style.setProperty("--cols", v.cols);
    grid.classList.toggle("five", v.cols === 5);
    // kartu dibuat sekali per game, lalu hanya kelasnya yang berubah (supaya animasi balik berjalan)
    if (grid.children.length !== v.cards.length) {
      grid.replaceChildren(
        ...v.cards.map((_, i) => {
          const c = document.createElement("div");
          c.className = "mcard";
          c.style.setProperty("--i", String(i));
          c.innerHTML = `<div class="mface back"><span class="mnum">${i + 1}</span></div><div class="mface front"></div>`;
          return c;
        }),
      );
    }
    const color = (pid) => players.find((p) => p.pid === pid)?.color ?? "#ffc145";
    v.cards.forEach((c, i) => {
      const el = /** @type {HTMLElement} */ (grid.children[i]);
      const front = /** @type {HTMLElement} */ (el.querySelector(".front"));
      if (c.face && front.dataset.face !== c.face) {
        front.dataset.face = c.face;
        front.innerHTML = emo(c.face);
      }
      // balik kartu: memipih lalu melebar lagi (scaleX), tanpa 3D bertingkat yang gagal digambar di sebagian browser
      if (el.classList.contains("up") !== !!c.face) {
        el.classList.remove("flip");
        el.offsetWidth;
        el.classList.add("flip");
      }
      el.classList.toggle("up", !!c.face);
      el.classList.toggle("open", c.open);
      el.classList.toggle("done", !!c.by);
      if (c.by) el.style.setProperty("--c", color(c.by));
    });
    const turn = players.find((p) => p.pid === v.turn);
    $("mem-turn").innerHTML = turn ? `${emo(turn.avatar)} Giliran <b></b>` : "";
    if (turn) $("mem-turn").querySelector("b").textContent = turn.name;
    $("mem-turn").style.setProperty("--c", turn?.color ?? "#fff");
    $("mem-found").innerHTML = `${emo("🃏")} ${v.found}/${v.pairs}`;
    // bilah waktu giliran: diulang setiap kali sisa waktunya bertambah (giliran baru / kartu pertama dibuka)
    const bar = $("mem-timer");
    const key = `${v.turn}:${Math.round((Date.now() + v.turnLeft) / 500)}`;
    if (v.locked) {
      const cur = getComputedStyle(bar).transform;
      bar.style.transition = "none";
      bar.style.transform = cur === "none" ? "scaleX(1)" : cur;
      bar.dataset.key = "";
    } else if (bar.dataset.key !== key) {
      bar.dataset.key = key;
      bar.style.transition = "none";
      bar.style.transform = `scaleX(${v.turnLeft / v.turnMs})`;
      bar.offsetWidth;
      bar.style.transition = `transform ${v.turnLeft}ms linear`;
      bar.style.transform = "scaleX(0)";
    }
    $("mem-players").replaceChildren(
      ...players.map((p) => {
        const d = pcard(p, `<div class="stars">${emo("⭐")} ${p.stars}</div>`);
        if (p.pid === v.turn) d.classList.add("turn");
        return d;
      }),
    );
    if (v.turn !== memTurnShown) {
      memTurnShown = v.turn;
      if (turn) {
        const b = $("mem-banner");
        b.innerHTML = `${emo(turn.avatar)}<span>Giliran <b></b>!</span>`;
        b.querySelector("b").textContent = turn.name;
        b.style.setProperty("--c", turn.color);
        b.classList.remove("hidden");
        b.classList.remove("show");
        b.offsetWidth;
        b.classList.add("show");
        clearTimeout(renderMemory.t);
        renderMemory.t = setTimeout(() => b.classList.add("hidden"), 1600);
      }
      setAlin($("mem-alin-img"), "menunjuk");
      bubble($("mem-bubble"), "Ayo cari pasangannya!");
    }
  }
  renderMemory.t = 0;

  // ---------- Patung Joget: musik main = joget, musik berhenti = diam (layar CSS, tanpa Phaser) ----------
  const STATUE_PHASES = ["intro", "go", "dance", "freeze", "result"];
  /** Musik yang bisa dijeda dan dilanjutkan dari titik yang sama (berulang di akhir lagu). */
  const statueMusic = {
    src: /** @type {AudioBufferSourceNode | null} */ (null),
    gain: /** @type {GainNode | null} */ (null),
    offset: 0,
    startedAt: 0,
    async play() {
      if (!ctx || this.src) return;
      try {
        const b = await load("sfx/patung-musik");
        if (this.src || !state || state.phase !== "dance") return;
        const s = ctx.createBufferSource();
        const g = ctx.createGain();
        s.buffer = b;
        s.loop = true;
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + 0.15);
        s.connect(g).connect(ctx.destination);
        const off = this.offset % b.duration;
        s.start(0, off);
        this.src = s;
        this.gain = g;
        this.startedAt = ctx.currentTime - off;
      } catch {
        /* musik gagal dimuat: permainan tetap jalan (papan Joget/Diam di TV) */
      }
    },
    /** Berhenti mendadak (itulah aba-abanya), posisi lagu disimpan. */
    pause() {
      if (!this.src || !ctx) return;
      this.offset = ctx.currentTime - this.startedAt;
      try {
        this.gain.gain.setValueAtTime(this.gain.gain.value, ctx.currentTime);
        this.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.06);
        this.src.stop(ctx.currentTime + 0.08);
      } catch {}
      this.src = null;
      this.gain = null;
    },
    reset() {
      this.pause();
      this.offset = 0;
    },
  };
  const stWiggle = new Map(); // pid -> waktu terakhir bergerak
  let stPoseTimer = 0;

  function statueWiggle(pid, x) {
    if (x < 0.15) return;
    stWiggle.set(pid, Date.now());
    const card = $("st-players").querySelector(`[data-pid="${pid}"]`);
    if (!card) return;
    card.style.setProperty("--wl", Math.min(1, x).toFixed(2));
    card.classList.add("wig");
    clearTimeout(card._wt);
    card._wt = setTimeout(() => card.classList.remove("wig"), 450);
  }
  function statueCaught(pid) {
    const card = $("st-players").querySelector(`[data-pid="${pid}"]`);
    sfx.bump();
    if (card) {
      card.classList.remove("caught");
      card.offsetWidth;
      card.classList.add("caught");
    }
  }
  function statueResult(e) {
    if (e.still > 0) {
      playSample("sfx/benar", { gain: 0.8 });
      confetti(40 + e.still * 15);
    }
    if (e.moved > 0) setTimeout(() => sfx.miss(), e.still ? 500 : 0);
  }

  function renderStatue(phase, players, v) {
    const overlay = $("st-overlay");
    const stage = $("st-stage");
    const sign = $("st-sign");
    const changed = lastPhase !== phase;
    $("st-round").innerHTML = v.round ? `${emo("🕺")} Ronde ${Math.min(v.round, v.rounds)}/${v.rounds}` : `${emo("🕺")} Patung Joget`;
    // kartu pemain: dibuat ulang hanya bila daftar pemain berubah (supaya animasi goyang tidak terputus)
    const row = $("st-players");
    const key = players.map((p) => `${p.pid}:${p.online ? 1 : 0}`).join();
    if (row.dataset.key !== key) {
      row.dataset.key = key;
      row.replaceChildren(
        ...players.map((p) => {
          const d = pcard(p, `<div class="stars">${emo("⭐")} <b>${p.stars}</b></div><span class="st-badge"></span>`);
          d.dataset.pid = p.pid;
          return d;
        }),
      );
    }
    for (const p of players) {
      const d = /** @type {HTMLElement | null} */ (row.querySelector(`[data-pid="${p.pid}"]`));
      if (!d) continue;
      d.querySelector(".stars b").textContent = String(p.stars);
      const moved = v.moved.includes(p.pid);
      const still = phase === "result" && v.still.includes(p.pid);
      d.classList.toggle("moved", (phase === "freeze" || phase === "result") && moved);
      d.classList.toggle("frozen", phase === "freeze" && !moved);
      d.classList.toggle("still", still);
      d.classList.toggle("danced", phase === "dance" && v.danced.includes(p.pid));
      const badge = /** @type {HTMLElement} */ (d.querySelector(".st-badge"));
      const b = still ? "⭐" : (phase === "freeze" || phase === "result") && moved ? "😆" : phase === "dance" && v.danced.includes(p.pid) ? "🎵" : "";
      if (badge.dataset.e !== b) {
        badge.dataset.e = b;
        badge.innerHTML = b ? emo(b) : "";
      }
    }

    stage.classList.toggle("disco", phase === "dance");
    stage.classList.toggle("ice", phase === "freeze" || phase === "result");
    if (phase === "intro" || phase === "go") {
      overlay.classList.remove("hidden");
      $("st-ready").replaceChildren(
        ...players.map((p) => {
          const d = document.createElement("div");
          const ok = v.ready.includes(p.pid);
          d.className = `who${ok ? " ok" : ""}`;
          d.innerHTML = `${emo(p.avatar)}${ok ? `<span class="tick">${emo("✋")}</span>` : ""}`;
          return d;
        }),
      );
      setAlin($("st-oalin"), phase === "go" ? "jump-3" : "crouch");
      const said = bubble($("st-obubble"), phase === "go" ? "Siap? Satu, dua, tiga… Ayo!" : "Ayo joget sama Alin!");
      $("st-wait").classList.toggle("hidden", phase === "go");
      if (phase === "intro") $("st-count").textContent = "";
      if (phase === "go" && changed) {
        const el = $("st-count");
        el.textContent = "";
        said.then(() => COUNT_AT.forEach(([at, label], i) => setTimeout(() => {
          el.innerHTML = `<span>${label}</span>`;
          if (i === COUNT_AT.length - 1) sfx.go();
        }, at * 1000)));
      }
      sign.className = "st-sign";
      sign.innerHTML = "";
      return;
    }
    overlay.classList.add("hidden");
    clearInterval(stPoseTimer);
    stPoseTimer = 0;
    if (phase === "dance") {
      if (changed) {
        sign.className = "st-sign dance show";
        sign.innerHTML = `${emo("🎶")}<span>Joget!</span>`;
        bubble($("st-bubble"), "Ayo joget!");
        statueMusic.play();
      }
      // Alin berjoget: WebP beranimasi (alin/joget-anim.webp, 30 frame x 68 ms = 4 ketukan lagu ±118 BPM)
      setAlin($("st-alin"), "joget-anim");
    } else {
      $("st-alin").classList.remove("st-dancing");
      if (phase === "freeze") {
        if (changed) {
          statueMusic.pause();
          playSample("sfx/patung-diam", { gain: 0.9 });
          sign.className = "st-sign freeze show";
          sign.innerHTML = `${emo("✋")}<span>Diam!</span>`;
          setAlin($("st-alin"), "kaget-anim");
          bubble($("st-bubble"), "Diam! Jadi patung!");
        }
      } else if (phase === "result" && changed) {
        const anyMoved = v.moved.length > 0;
        const allStill = players.filter((p) => p.online).every((p) => v.still.includes(p.pid));
        setAlin($("st-alin"), allStill ? "sorak-anim" : "tertawa");
        bubble($("st-bubble"), allStill ? "Hebat, semua jadi patung!" : anyMoved ? "Hihi, ada yang goyang!" : "Hebat semua!");
        sign.className = "st-sign result show";
        sign.innerHTML = allStill ? `${emo("🗿")}<span>Patung hebat!</span>` : `${emo("😆")}<span>Hihi!</span>`;
      }
    }
  }

  // ---------- arena Phaser: Tangkap Buah ("fruit") dan Balap Putri ("race") ----------
  const ARENAS = { "tangkap-buah": "fruit", "balap-putri": "race", "lempar-bola": "throw", "tiup-gelembung": "blow", "kebun-alin": "garden", "joget-alin": "dance" };
  const ENGINES = { fruit: () => window.FruitGame, race: () => window.RaceGame, throw: () => window.ThrowGame, blow: () => window.BlowGame, garden: () => window.GardenGame, dance: () => window.DanceGame };
  const ARENA_TEXT = {
    fruit: { intro: "Ayo tangkap buahnya!", playing: (left) => `Sisa ${left} detik` },
    race: { intro: "Ayo balapan ke istana!", playing: () => "Menuju istana" },
    throw: { intro: "Ayo lempar bolanya!", playing: (left) => `Sisa ${left} detik` },
    blow: { intro: "Ayo tiup gelembungnya!", playing: (left) => `Sisa ${left} detik` },
    garden: { intro: "Ayo berkebun bersama!", playing: (left) => `Sisa ${left} detik` },
    dance: { intro: "Ayo joget sama Alin!", playing: () => "Joget!" },
  };
  let lastArena = null;
  let arenaTimer = 0;

  // Skrip arena dimuat saat game dipilih, bukan saat TV dibuka (alamat ber-?v= dari <template id="arena-scripts">).
  const ARENA_SRC = Object.fromEntries(
    [.../** @type {HTMLTemplateElement} */ ($("arena-scripts")).content.querySelectorAll("script")].map((s) => {
      const src = s.getAttribute("src") ?? "";
      return [/tv-(\w+)\.js/.exec(src)?.[1] ?? "", src];
    }),
  );
  /** @type {Record<string, Promise<void> | undefined>} */
  const arenaLoading = {};
  /** @param {string} kind */
  function loadArena(kind) {
    if (ENGINES[kind]()) return Promise.resolve();
    return (arenaLoading[kind] ??= new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = ARENA_SRC[kind];
      s.onload = () => ok();
      s.onerror = () => {
        s.remove();
        arenaLoading[kind] = undefined;
        fail(new Error(`gagal memuat ${s.src}`));
      };
      document.head.append(s);
    }));
  }
  /** Arena belum terunduh: tampilkan layar menunggu, render ulang setelah skripnya siap (coba lagi bila gagal). */
  function awaitArena(kind) {
    const $k = (id) => $(`${kind}-${id}`);
    $k("overlay").classList.remove("hidden");
    $k("count").textContent = "";
    $k("wait").classList.remove("hidden");
    $k("wait").textContent = "Menyiapkan arena…";
    $k("time").textContent = "Menyiapkan arena…";
    loadArena(kind).then(
      () => state && ARENAS[state.gameId] === kind && render(),
      () => setTimeout(() => state && ARENAS[state.gameId] === kind && render(), 2000),
    );
  }
  const arenaEngine = () => (lastArena ? ENGINES[lastArena]() : null);

  function renderArena(kind, phase, players, v) {
    const $k = (id) => $(`${kind}-${id}`);
    const engine = ENGINES[kind]();
    if (lastArena && lastArena !== kind) ENGINES[lastArena]()?.destroy(); // satu arena Phaser saja (TV lemah)
    lastArena = kind;
    engine.mount($k("stage"), players, {
      onCatch: (pid, pts) => {
        send({ t: "catch", pid, pts });
        if (kind !== "dance") (pts > 1 ? sfx.catch3 : sfx.catch1)();
        if (pts >= 3 && Date.now() - starVoiceAt > 6000) {
          starVoiceAt = Date.now();
          setTimeout(() => alinVoice(VOICE["Wah, bintang emas!"]), 250);
        }
      },
      onBump: () => (kind === "throw" ? sfx.miss() : sfx.bump()),
      onFinish: (pid, place) => {
        send({ t: "finished", pid, place });
        sfx.finish();
        if (place === 1) confetti(80);
      },
      onAllDone: () => send({ t: "race-done" }),
      onSongEnd: () => send({ t: "song-done" }),
      audio: ctx,
      onFull: () => {
        send({ t: "garden-full" });
        sfx.end();
        confetti(160);
      },
      onReady: () => send({ t: "arena" }),
    });
    engine.setPlayers(players);
    // papan skor
    $k("scores").replaceChildren(
      ...players.map((p) => {
        const c = document.createElement("div");
        c.className = "chip";
        c.style.setProperty("--c", p.color);
        c.innerHTML = `${emo(p.avatar)}<span>${p.stars}</span>`;
        return c;
      }),
    );
    const overlay = $k("overlay");
    setAlin($k("alin"), phase === "go" ? "jump-3" : "crouch");
    // balon tanpa rekaman (mis. "Ayo balapan ke istana!") hanya tampil sebagai tulisan
    const said = phase !== "play" ? bubble($k("bubble"), phase === "go" ? "Siap? Satu, dua, tiga… Ayo!" : ARENA_TEXT[kind].intro) : null;
    if (phase === "intro") {
      overlay.classList.remove("hidden");
      $k("count").textContent = "";
      $k("wait").classList.remove("hidden");
      $k("ready").replaceChildren(
        ...players.map((p) => {
          const d = document.createElement("div");
          const ok = v.ready.includes(p.pid);
          d.className = `who${ok ? " ok" : ""}`;
          d.innerHTML = `${emo(p.avatar)}${ok ? `<span class="tick">${emo("✋")}</span>` : ""}`;
          return d;
        }),
      );
      $k("time").textContent = v.arenaReady ? "Siap-siap…" : "Menyiapkan arena…";
      $k("wait").innerHTML = v.arenaReady || players.some((p) => !v.ready.includes(p.pid)) ? "Tekan <b>Siap</b> di HP" : "Menyiapkan arena…";
    } else if (phase === "go") {
      overlay.classList.remove("hidden");
      $k("wait").classList.add("hidden");
      if (lastPhase !== "go") {
        const el = $k("count");
        el.textContent = "";
        // Angka muncul tepat saat Alin mengucapkannya, dihitung dari mulainya rekaman (tanpa suara: jeda yang sama)
        said.then(() => COUNT_AT.forEach(([at, label], i) => setTimeout(() => {
          el.innerHTML = `<span>${label}</span>`;
          if (i === COUNT_AT.length - 1) sfx.go();
        }, at * 1000)));
      }
    } else if (phase === "play") {
      overlay.classList.add("hidden");
      if (lastPhase !== "play") {
        engine.start();
        if (kind === "race") startMusic("sfx/balap-musik", 0.32);
        const end = Date.now() + (v.endsIn ?? 60000);
        clearInterval(arenaTimer);
        const tickTime = () => {
          const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
          $k("time").innerHTML = kind === "race" ? `${emo("🏰")} ${ARENA_TEXT.race.playing()}` : kind === "dance" ? `${emo("🎵")} ${ARENA_TEXT.dance.playing()}` : ARENA_TEXT[kind].playing(left);
          if (kind !== "race" && kind !== "dance" && left <= 5 && left > 0) sfx.tick();
          if (left <= 0) clearInterval(arenaTimer);
        };
        tickTime();
        arenaTimer = setInterval(tickTime, 1000);
      }
    }
  }

  // Musik latar berulang (Balap Putri); tidak ada file = diam
  let music = null;
  async function startMusic(name, gain) {
    stopMusic();
    if (!ctx || ctx.state !== "running") return;
    try {
      const b = await load(name);
      const s = ctx.createBufferSource();
      const g = ctx.createGain();
      s.buffer = b;
      s.loop = true;
      g.gain.value = gain;
      s.connect(g).connect(ctx.destination);
      s.start();
      music = { s, g };
    } catch {}
  }
  function stopMusic() {
    if (!music) return;
    const { s, g } = music;
    music = null;
    try {
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
      s.stop(ctx.currentTime + 0.65);
    } catch {}
  }

  // Hitungan "Siap? Satu, dua, tiga… Ayo!" (sounds/alin/11-siap.m4a): detik tiap kata dalam rekaman
  /** @type {[number, string][]} */
  const COUNT_AT = [[1.09, "1"], [1.92, "2"], [2.8, "3"], [3.55, "Ayo!"]];

  // Tebak Hewan / Kuis Pintar: hitung 1, 2, 3 (sama dengan hitungan Alin di Tangkap Buah dan Balap Putri)
  function countdown() {
    const el = $("countdown");
    let n = 1;
    const step = () => {
      el.innerHTML = `<span>${n <= 3 ? n : "Ayo!"}</span>`;
      n <= 3 ? sfx.tick() : sfx.go();
      if (n++ <= 3) setTimeout(step, 1000);
    };
    el.textContent = "";
    setTimeout(step, 600);
  }

  // Kuis Pintar: soal hitung (benda + benda = ?) atau huruf depan (gambar + _PEL)
  function renderQuiz(phase, v) {
    const q = $("quiz");
    const subj = $("subject");
    subj.classList.add("hidden");
    $("pedestal").classList.add("hidden");
    $("subject-name").classList.add("hidden");
    q.classList.remove("hidden");
    const reveal = phase === "reveal";
    const key = `${v.round}:${phase}`;
    if (q.dataset.key === key) return;
    q.dataset.key = key;
    if (v.kind === "hitung") {
      $("prompt").textContent = reveal ? "Jumlahnya…" : "Berapa jumlahnya?";
      const grp = (n) => `<div class="grp" style="--cols:${Math.min(n, 3)}">${Array.from({ length: n }, (_, i) => `<span style="--i:${i}">${emo(v.item)}</span>`).join("")}</div>`;
      q.innerHTML = `<div class="sum">${grp(v.a)}<div class="op">+</div>${grp(v.b)}</div>
        <div class="eq"><span>${v.a}</span><span class="op">+</span><span>${v.b}</span><span class="op">=</span><span class="ans${reveal ? " shown" : ""}">${reveal ? escHtml(v.answer) : "?"}</span></div>`;
      $("subject-name").textContent = "";
    } else {
      $("prompt").textContent = reveal ? "Huruf depannya…" : "Huruf apa di depan?";
      q.innerHTML = `<div class="on-pedestal"><div class="pic">${emo(v.emoji)}</div><div class="pedestal small"><i class="ped-shadow"></i></div></div>
        <div class="word"><span class="blank${reveal ? " shown" : ""}">${reveal ? escHtml(v.answer) : "?"}</span>${[...v.rest].map((c) => `<span>${escHtml(c)}</span>`).join("")}</div>`;
      $("subject-name").textContent = "";
    }
    if (reveal) {
      // setelah Alin selesai berkata "Pintar!"/"Ups!"
      const text = v.kind === "hitung" ? `${v.a} tambah ${v.b} sama dengan ${v.answer}` : `${v.answer}. ${v.word}`;
      setTimeout(() => say(text), 2200);
    }
  }

  // Tulis Huruf: huruf contoh besar + papan tiap pemain (panduan pudar + kanvas tinta warna pemain)
  const wr = { key: "", boards: /** @type {Map<string, {el: HTMLElement, ctx: CanvasRenderingContext2D, color: string}>} */ (new Map()), last: /** @type {Map<string, number[] | null>} */ (new Map()), said: "" };
  function writeBoard(p, ch) {
    let b = wr.boards.get(p.pid);
    if (!b) {
      const el = document.createElement("div");
      el.className = "wr-board";
      el.style.setProperty("--pc", p.color);
      el.innerHTML = `<div class="wr-pad">${Letters.svg(ch, { dots: false })}<canvas width="320" height="320"></canvas></div><div class="wr-name"><span class="pav"></span><b></b><span class="wr-mark"></span></div>`;
      el.querySelector(".wr-name b").textContent = p.name;
      el.querySelector(".pav").innerHTML = emo(p.avatar);
      b = { el, ctx: el.querySelector("canvas").getContext("2d"), color: p.color };
      wr.boards.set(p.pid, b);
    }
    return b;
  }
  function writeRedraw(b, strokes) {
    b.ctx.clearRect(0, 0, b.ctx.canvas.width, b.ctx.canvas.height);
    for (const s of strokes || []) if (s.length >= 2) Letters.ink(b.ctx, b.color, s, null);
  }
  function writeInk(m) {
    const b = wr.boards.get(m.pid);
    if (!b) return;
    const prev = m.n ? null : wr.last.get(m.pid) ?? null;
    wr.last.set(m.pid, Letters.ink(b.ctx, b.color, m.p, prev));
  }
  function writeClear(pid) {
    const b = wr.boards.get(pid);
    if (b) b.ctx.clearRect(0, 0, b.ctx.canvas.width, b.ctx.canvas.height);
    wr.last.delete(pid);
  }
  function renderWrite(phase, players, v) {
    $("wr-round").textContent = `${v.count ? "Angka" : "Huruf"} ${v.round} / ${v.rounds}`;
    const key = `${v.round}:${v.ch}`;
    const fresh = wr.key !== key;
    if (fresh) {
      wr.key = key;
      wr.boards.clear();
      wr.last.clear();
      $("wr-letter").innerHTML = Letters.svg(v.ch);
      $("wr-word").innerHTML = v.count
        ? `<div class="wr-count" style="--n:${Math.min(v.count, 5)}">${Array.from({ length: v.count }, (_, i) => `<span style="--i:${i}">${emo(v.item)}</span>`).join("")}</div>`
        : `<span class="wr-pic">${emo(v.emoji)}</span><span class="wr-text"><b>${escHtml(v.word[0])}</b>${escHtml(v.word.slice(1))}</span>`;
      const bar = $("wr-timer");
      bar.style.transition = "none";
      bar.style.transform = `scaleX(${v.endsIn / v.writeMs})`;
      bar.offsetWidth;
      bar.style.transition = `transform ${v.endsIn}ms linear`;
      bar.style.transform = "scaleX(0)";
    }
    const grid = $("wr-boards");
    const boards = players.map((p) => {
      const isNew = !wr.boards.has(p.pid);
      const b = writeBoard(p, v.ch);
      if (isNew) writeRedraw(b, v.art?.[p.pid]);
      b.el.classList.toggle("off", !p.online);
      const d = v.done?.[p.pid];
      b.el.classList.toggle("done", d !== undefined);
      /** @type {HTMLElement} */ (b.el.querySelector(".wr-mark")).innerHTML = d === undefined ? "" : d ? `${emo("⭐")}${emo("⭐")}` : emo("⭐");
      return b.el;
    });
    grid.classList.toggle("solo", players.length <= 1);
    grid.style.setProperty("--cols", String(players.length <= 1 ? 1 : players.length <= 4 ? 2 : players.length <= 6 ? 3 : 4));
    if ([...grid.children].some((c, i) => c !== boards[i]) || grid.children.length !== boards.length) grid.replaceChildren(...boards);
    if (phase === "show") {
      const bar = $("wr-timer");
      bar.style.transition = "none";
      bar.style.transform = getComputedStyle(bar).transform;
    }
    const sayKey = `${key}:${phase}`;
    if (wr.said !== sayKey) {
      wr.said = sayKey;
      if (phase === "write") {
        setAlin($("wr-alin"), "menunjuk");
        // rekaman Alin umum ("Ayo tulis hurufnya!"), lalu nama hurufnya lewat suara TV (bila ada)
        const round = v.round;
        bubble($("wr-bubble"), v.count ? "Ayo tulis angkanya!" : "Ayo tulis hurufnya!").then((d) =>
          setTimeout(() => state?.phase === "write" && state.view.round === round && say(v.count ? `Angka ${v.ch}` : `Huruf ${v.ch}. ${v.ch} untuk ${v.word}`), d ? d * 1000 + 200 : 0),
        );
      } else {
        const any = Object.keys(v.done || {}).length > 0;
        setAlin($("wr-alin"), any ? "sorak-anim" : "bingung");
        bubble($("wr-bubble"), any ? "Tulisannya bagus!" : "Ups! Coba lagi ya");
      }
    }
  }

  // Puzzle Bersama: papan berbayang (gambar pudar), kepingan yang terpasang digambar penuh di kotaknya.
  const pz = { key: "", cells: /** @type {HTMLElement[]} */ ([]), said: "", cheer: /** @type {Record<string, number>} */ ({}) };
  function renderPuzzle(phase, players, v) {
    $("pz-round").textContent = `Puzzle ${v.round} / ${v.rounds}`;
    const board = $("pz-board");
    const key = `${v.round}:${v.scene}:${v.cols}x${v.rows}`;
    if (pz.key !== key) {
      pz.key = key;
      board.style.setProperty("--cols", v.cols);
      board.style.setProperty("--rows", v.rows);
      board.innerHTML = `<div class="pz-ghost">${Puzzle.scene(v.scene)}</div><div class="pz-grid"></div>`;
      pz.cells = v.placed.map((_, i) => {
        const c = document.createElement("div");
        c.className = "pz-cell";
        c.dataset.i = String(i);
        return c;
      });
      board.querySelector(".pz-grid").replaceChildren(...pz.cells);
      // waktu
      const bar = $("pz-timer");
      bar.style.transition = "none";
      bar.style.transform = `scaleX(${v.endsIn / v.buildMs})`;
      bar.offsetWidth;
      bar.style.transition = `transform ${v.endsIn}ms linear`;
      bar.style.transform = "scaleX(0)";
    }
    v.placed.forEach((by, i) => {
      const c = pz.cells[i];
      if (by === null || c.classList.contains("on")) return;
      c.classList.add("on");
      c.innerHTML = Puzzle.piece(v.scene, v.cols, v.rows, i);
    });
    board.classList.toggle("done", phase === "done");
    if (phase === "done") {
      const bar = $("pz-timer");
      bar.style.transition = "none";
      bar.style.transform = getComputedStyle(bar).transform;
    }
    const sayKey = `${key}:${phase}`;
    if (pz.said !== sayKey) {
      pz.said = sayKey;
      if (phase === "build") {
        setAlin($("pz-alin"), "menunjuk");
        bubble($("pz-bubble"), "Ayo susun bersama!");
      } else {
        setAlin($("pz-alin"), "sorak-anim");
        bubble($("pz-bubble"), v.helped ? "Alin bantu ya!" : "Hebat semua!");
      }
    }
    $("pz-players").replaceChildren(
      ...players.map((p) => {
        const n = v.left?.[p.pid] ?? 0;
        const badge = phase === "build" ? `<span class="badge pz-left">${n ? `${emo("🧩")}${n}` : emo("✅")}</span>` : "";
        const d = pcard(p, `${badge}<div class="stars">${emo("⭐")} ${p.stars}</div>`);
        d.dataset.pid = p.pid;
        // kartu dibuat ulang tiap siaran: lanjutkan lompatan "berhasil" yang baru dimulai
        if (Date.now() - (pz.cheer[p.pid] ?? 0) < 500) d.classList.add("cheer");
        return d;
      }),
    );
  }
  function puzzlePlaced(pid, i) {
    sfx.answered();
    const c = pz.cells[i];
    if (c) {
      c.classList.remove("pop");
      c.offsetWidth;
      c.classList.add("pop");
    }
    pz.cheer[pid] = Date.now();
    const card = $("pz-players").querySelector(`[data-pid="${pid}"]`);
    if (card) {
      card.classList.remove("cheer");
      card.offsetWidth;
      card.classList.add("cheer");
    }
  }

  // Tebak Anomali: deretan gambar sama (kotak berbingkai warna, sama dengan kotak di HP), satu berbeda.
  // Saat jawaban dibuka: yang beda dilingkari, avatar pemain muncul di kotak yang mereka pilih.
  let anomHint = 0;
  function renderAnom(phase, v, players, isNew) {
    $("subject").classList.add("hidden");
    $("pedestal").classList.add("hidden");
    $("subject-name").classList.add("hidden");
    const q = $("quiz");
    q.classList.remove("hidden");
    $("prompt").textContent = phase === "reveal" ? "Ketemu!" : "Cari yang beda!";
    const key = `anom:${v.round}:${v.n}:${v.at}:${v.base}`;
    if (q.dataset.key !== key) {
      q.dataset.key = key;
      const rows = Math.ceil(v.n / v.cols);
      q.innerHTML = `<div class="anom" style="--cols:${v.cols};--rows:${rows}">${v.colors
        .map((c, i) => `<div class="anom-tile" style="--c:${c};--i:${i}"><div class="anom-pic"${i === v.at && v.style ? ` style="${v.style}"` : ""}>${emo(i === v.at ? v.odd : v.base)}</div><div class="anom-who"></div></div>`)
        .join("")}</div>`;
    }
    const grid = /** @type {HTMLElement} */ (q.firstElementChild);
    const tiles = [...grid.children];
    clearTimeout(anomHint);
    if (phase === "question") {
      grid.classList.remove("revealed");
      // petunjuk untuk si kecil: setelah 60% waktu, gambar yang beda bergoyang pelan
      const delay = isNew ? v.askMs * 0.6 : 0;
      if (isNew) tiles[v.at].classList.remove("hint");
      if (isNew) anomHint = setTimeout(() => state && state.phase === "question" && tiles[v.at].classList.add("hint"), delay);
    } else {
      grid.classList.add("revealed");
      tiles.forEach((t, i) => t.classList.toggle("odd", i === v.at));
      for (const t of tiles) {
        /** @type {HTMLElement} */ (t.querySelector(".anom-who")).innerHTML = "";
        t.classList.remove("picked");
      }
      for (const [pid, at] of Object.entries(v.picks || {})) {
        const p = players.find((x) => x.pid === pid);
        const who = tiles[at]?.querySelector(".anom-who");
        if (p && who) tiles[at].classList.add("picked");
        if (p && who) who.insertAdjacentHTML("beforeend", `<span class="anom-av" style="--pc:${p.color}">${emo(p.avatar)}</span>`);
      }
    }
  }
  renderAnom.said = 0;

  // Ucapkan jawaban bila browser punya suara Bahasa Indonesia (banyak TV tidak punya: diam saja)
  function say(text) {
    try {
      const voices = speechSynthesis.getVoices();
      const id = voices.find((x) => /^id(-|_|$)/i.test(x.lang));
      if (!id) return;
      const u = new SpeechSynthesisUtterance(text);
      u.voice = id;
      u.lang = id.lang;
      u.rate = 0.85;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {}
  }

  function renderPlay(phase, players, v) {
    $("round").textContent = `Ronde ${v.round} / ${v.rounds}`;
    const isQuiz = state.gameId === "kuis-pintar";
    const isAnom = state.gameId === "tebak-anomali";
    if (!isQuiz && !isAnom) {
      $("quiz").classList.add("hidden");
      $("subject").classList.remove("hidden");
      $("pedestal").classList.remove("hidden");
      $("subject-name").classList.remove("hidden");
    }
    const subj = $("subject");
    const isNewQuestion = phase === "question" && (lastRound !== v.round || lastPhase !== "question");
    if (isAnom) {
      renderAnom(phase, v, players, isNewQuestion);
      if (phase === "question") {
        setAlin($("play-alin"), "kaca-pembesar");
        bubble($("play-bubble"), "Mana yang beda?");
        renderAnom.said = 0;
        if (isNewQuestion) startTimer(v.askMs);
      } else {
        stopTimer();
        if (renderAnom.said !== v.round) {
          renderAnom.said = v.round;
          const anyRight = Object.values(v.results || {}).some(Boolean);
          setAlin($("play-alin"), anyRight ? "tepuk-anim" : "kaget-anim");
          // "Yeay, betul!"/"Ups!" dulu, lalu penjelasan bedanya
          bubble($("play-bubble"), anyRight ? "Yeay, betul!" : "Ups! Coba lagi ya");
          const round = v.round;
          setTimeout(() => {
            if (!state || state.phase !== "reveal" || state.view.round !== round) return;
            setAlin($("play-alin"), "menunjuk");
            // rekaman Alin bila ada, selain itu suara TV (bila ada)
            bubble($("play-bubble"), `Yang ini ${v.text}!`).then((d) => d || say(`Yang ini ${v.text}`));
          }, 1800);
        }
      }
    } else if (isQuiz) {
      renderQuiz(phase, v);
      if (phase === "question") {
        setAlin($("play-alin"), "berpikir-anim");
        bubble($("play-bubble"), v.kind === "hitung" ? "Ayo kita hitung!" : "Huruf apa ya?");
        if (isNewQuestion) startTimer(v.askMs);
      } else {
        const anyRight = Object.values(v.results || {}).some(Boolean);
        setAlin($("play-alin"), anyRight ? "tepuk-anim" : "kaget-anim");
        bubble($("play-bubble"), anyRight ? "Pintar!" : "Ups! Coba lagi ya");
        stopTimer();
      }
    } else if (phase === "question") {
      $("prompt").textContent = v.kind === "dengar" ? "Suara siapa ini?" : "Hewan apa ini?";
      setEmo(subj, v.kind === "dengar" ? "🔊" : v.emoji);
      subj.className = `subject emoji ${v.kind === "dengar" ? "listen" : ""}`;
      $("subject-name").textContent = "";
      setAlin($("play-alin"), "berpikir-anim"); // telunjuk di dagu, melirik (WebP beranimasi)
      // soal "dengar": suaranya diputar bersama suara hewan (lihat onEvent "play")
      bubble($("play-bubble"), v.kind === "dengar" ? "Suara siapa ya?" : "Hewan apa ya?", { voice: v.kind !== "dengar" });
      if (isNewQuestion) startTimer(v.askMs);
    } else {
      $("prompt").textContent = v.kind === "dengar" ? "Itu suara…" : "Itu…";
      setEmo(subj, v.emoji);
      subj.className = "subject emoji reveal";
      $("subject-name").textContent = `${v.name}!`;
      const anyRight = Object.values(v.results || {}).some(Boolean);
      setAlin($("play-alin"), anyRight ? "tepuk-anim" : "kaget-anim");
      bubble($("play-bubble"), anyRight ? "Yeay, betul!" : "Ups! Coba lagi ya");
      stopTimer();
    }
    lastRound = v.round;
    const row = $("play-players");
    row.replaceChildren(
      ...players.map((p) => {
        let badge = "";
        if (phase === "question" && v.answered.includes(p.pid)) badge = `<span class="badge emoji">${emo("✋")}</span>`;
        if (phase === "reveal" && p.pid in (v.results || {})) badge = `<span class="badge emoji">${emo(v.results[p.pid] ? (v.fastest === p.pid ? "⚡" : "⭐") : "💭")}</span>`;
        return pcard(p, `${badge}<div class="stars">${emo("⭐")} ${p.stars}</div>`);
      }),
    );
  }

  function startTimer(ms) {
    stopTimer();
    const bar = $("timer-bar");
    bar.style.transition = "none";
    bar.style.transform = "scaleX(1)";
    bar.offsetWidth; // paksa reflow
    bar.style.transition = `transform ${ms}ms linear`;
    bar.style.transform = "scaleX(0)";
  }
  function stopTimer() {
    const bar = $("timer-bar");
    const cur = getComputedStyle(bar).transform;
    bar.style.transition = "none";
    bar.style.transform = cur === "none" ? "scaleX(1)" : cur;
  }

  function renderEnd(players) {
    const sorted = [...players].sort((a, b) => b.stars - a.stars);
    const top = sorted[0] ? sorted[0].stars : 0;
    // podium 3D: makin banyak bintang makin tinggi tangganya (nilai sama = tinggi sama)
    const levels = [...new Set(sorted.map((p) => p.stars))];
    $("podium").replaceChildren(
      ...sorted.map((p) => {
        const col = document.createElement("div");
        col.className = "podium-col";
        const lvl = levels.indexOf(p.stars);
        col.style.setProperty("--h", `${Math.max(3, 10 - lvl * 2.5)}vh`);
        col.style.setProperty("--c", p.color);
        const step = document.createElement("div");
        step.className = "podium-step";
        col.append(pcard(p, `${p.stars === top && top > 0 ? `<span class="crown emoji">${emo("👑")}</span>` : ""}<div class="big-stars">${emo("⭐")} ${p.stars}</div>`), step);
        return col;
      }),
    );
  }

  // ---------- konfeti ----------
  const cv = $("confetti");
  const cx = cv.getContext("2d");
  let bits = [];
  let raf = 0;
  function confetti(n) {
    cv.width = innerWidth;
    cv.height = innerHeight;
    const colors = ["#ff7a59", "#ffc145", "#4fb3ff", "#4fbf73", "#9a6bff", "#ff6fb5"];
    for (let i = 0; i < n; i++)
      bits.push({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * 0.3, vx: (Math.random() - 0.5) * 4, vy: 2 + Math.random() * 4, r: 6 + Math.random() * 8, c: colors[i % colors.length], a: Math.random() * 6 });
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick() {
    cx.clearRect(0, 0, cv.width, cv.height);
    bits = bits.filter((b) => b.y < cv.height + 30);
    for (const b of bits) {
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.05;
      b.a += 0.1;
      cx.save();
      cx.translate(b.x, b.y);
      cx.rotate(b.a);
      cx.fillStyle = b.c;
      cx.fillRect(-b.r / 2, -b.r / 4, b.r, b.r / 2);
      cx.restore();
    }
    raf = bits.length ? requestAnimationFrame(tick) : 0;
  }

  // ---------- remote TV ----------
  document.addEventListener("keydown", (e) => {
    if (splashOn) {
      // tombol apa pun di layar pembuka: pertama memutar video logo (bersuara), kedua melewatinya ke lobi
      e.preventDefault();
      return pressSplash();
    }
    unlock();
    if (["Enter", "NumpadEnter", " "].includes(e.key) || e.keyCode === 23) {
      if (state && (state.phase === "lobby" || state.phase === "end") && state.players.length) send({ t: "start" });
    }
    if ((e.key === "Escape" || e.key === "Backspace") && state && state.phase === "end") send({ t: "lobby" });
  });
  document.addEventListener("pointerdown", unlock);

  show("lobby");
  connect();
  setTimeout(checkSound, 1500);
  try {
    speechSynthesis.getVoices(); // daftar suara dimuat bertahap di sebagian browser
  } catch {}
  // rekaman Alin dimuat di awal (±300 KB) supaya langsung terdengar
  Object.values(VOICE).forEach((f) => load(`alin/${f}`).catch(() => {}));
  alinPreload(["jump-3", "berpikir-anim", "bingung", "tepuk-anim", "kaget-anim", "crouch", "kaca-pembesar", "sorak-anim", "hadiah"]);
  // Unduh Phaser di latar setelah lobi tampil (dipakai semua game arena; disimpan browser 30 hari).
  // Skrip tiap arena sendiri kecil dan baru diunduh saat game-nya dimulai (loadArena).
  setTimeout(() => {
    if (window.Phaser || window.__phaserLoading) return;
    const loading = new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = "vendor/phaser-4.2.1.min.js";
      s.onload = ok;
      s.onerror = () => {
        window.__phaserLoading = undefined; // arena akan mencoba lagi sendiri
        fail(new Error("gagal memuat Phaser"));
      };
      document.head.append(s);
    });
    window.__phaserLoading = loading;
    loading.catch(() => {});
  }, 3000);
})();
