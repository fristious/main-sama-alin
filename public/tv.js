// Layar TV: membuat ruang, menampilkan lobi/permainan, memutar suara. Remote TV: OK = mulai/main lagi & nyalakan suara.
(() => {
  /** Elemen menurut id (jenisnya beragam: input, canvas, img, tombol). @param {string} id @returns {any} */
  const $ = (id) => document.getElementById(id);
  // Jalur dasar (mis. "/alin/" di fristious.my.id, "/" di jaringan rumah): semua alamat relatif terhadapnya.
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const screens = ["lobby", "intro", "play", "fruit", "race", "end"];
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
    const need = ctx && ctx.state !== "running" && (!state || state.phase === "lobby");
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
  let joinHold = 0; // selama "Hore, ada teman baru!" balon lobi tidak diganti
  let pilihSaid = false; // "Pilih game di HP" cukup diucapkan sekali per kunjungan lobi
  let starVoiceAt = 0;
  function lobbyBubble() {
    if (!state || state.phase !== "lobby" || Date.now() < joinHold) return;
    const n = state.players.length;
    const text = n ? "Yeay! Pilih game di HP ya" : "Halo! Ayo main sama Alin!";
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
      render();
    } else if (m.t === "event") onEvent(m.ev);
    else if (m.t === "input") arenaEngine()?.input(m.pid, m.x);
    else if (m.t === "magic" && window.RaceGame) {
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
      onEvent.alinT = setTimeout(() => setAlin(a, "melambai"), 1400);
    }
    else if (e.t === "answered") sfx.answered();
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
    if (!kind && lastPhase === "play" && lastArena) {
      ENGINES[lastArena]()?.stop();
      stopMusic();
    }
    if (kind) {
      show(kind);
      renderArena(kind, phase, players, view);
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
      const quiz = state.gameId === "kuis-pintar";
      $("intro-title").textContent = quiz ? "Kuis Pintar!" : "Tebak Hewan!";
      $("intro-sub").textContent = quiz ? "Hitung bendanya atau tebak huruf depannya, lalu tekan jawabannya di HP" : "Lihat atau dengar hewannya, lalu tekan gambar yang sama di HP";
      setAlin($("intro-alin"), quiz ? "menunjuk" : "kaca-pembesar");
      if (lastPhase !== "intro") countdown();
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


  // ---------- arena Phaser: Tangkap Buah ("fruit") dan Balap Putri ("race") ----------
  const ARENAS = { "tangkap-buah": "fruit", "balap-putri": "race" };
  const ENGINES = { fruit: () => window.FruitGame, race: () => window.RaceGame };
  const ARENA_TEXT = {
    fruit: { intro: "Ayo tangkap buahnya!", playing: (left) => `Sisa ${left} detik` },
    race: { intro: "Ayo balapan ke istana!", playing: () => "Menuju istana" },
  };
  let lastArena = null;
  let arenaTimer = 0;
  const arenaEngine = () => (lastArena ? ENGINES[lastArena]() : null);

  function renderArena(kind, phase, players, v) {
    const $k = (id) => $(`${kind}-${id}`);
    const engine = ENGINES[kind]();
    if (lastArena && lastArena !== kind) ENGINES[lastArena]()?.destroy(); // satu arena Phaser saja (TV lemah)
    lastArena = kind;
    engine.mount($k("stage"), players, {
      onCatch: (pid, pts) => {
        send({ t: "catch", pid, pts });
        (pts > 1 ? sfx.catch3 : sfx.catch1)();
        if (pts > 1 && Date.now() - starVoiceAt > 6000) {
          starVoiceAt = Date.now();
          setTimeout(() => alinVoice(VOICE["Wah, bintang emas!"]), 250);
        }
      },
      onBump: () => sfx.bump(),
      onFinish: (pid, place) => {
        send({ t: "finished", pid, place });
        sfx.finish();
        if (place === 1) confetti(80);
      },
      onAllDone: () => send({ t: "race-done" }),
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
          $k("time").innerHTML = kind === "race" ? `${emo("🏰")} ${ARENA_TEXT.race.playing()}` : ARENA_TEXT.fruit.playing(left);
          if (kind === "fruit" && left <= 5 && left > 0) sfx.tick();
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
    if (!isQuiz) {
      $("quiz").classList.add("hidden");
      $("subject").classList.remove("hidden");
      $("pedestal").classList.remove("hidden");
      $("subject-name").classList.remove("hidden");
    }
    const subj = $("subject");
    const isNewQuestion = phase === "question" && (lastRound !== v.round || lastPhase !== "question");
    if (isQuiz) {
      renderQuiz(phase, v);
      if (phase === "question") {
        setAlin($("play-alin"), "bingung");
        bubble($("play-bubble"), v.kind === "hitung" ? "Ayo kita hitung!" : "Huruf apa ya?");
        if (isNewQuestion) startTimer(v.askMs);
      } else {
        const anyRight = Object.values(v.results || {}).some(Boolean);
        setAlin($("play-alin"), anyRight ? "senang" : "kaget-lucu");
        bubble($("play-bubble"), anyRight ? "Pintar!" : "Ups! Coba lagi ya");
        stopTimer();
      }
    } else if (phase === "question") {
      $("prompt").textContent = v.kind === "dengar" ? "Suara siapa ini?" : "Hewan apa ini?";
      setEmo(subj, v.kind === "dengar" ? "🔊" : v.emoji);
      subj.className = `subject emoji ${v.kind === "dengar" ? "listen" : ""}`;
      $("subject-name").textContent = "";
      setAlin($("play-alin"), "bingung");
      // soal "dengar": suaranya diputar bersama suara hewan (lihat onEvent "play")
      bubble($("play-bubble"), v.kind === "dengar" ? "Suara siapa ya?" : "Hewan apa ya?", { voice: v.kind !== "dengar" });
      if (isNewQuestion) startTimer(v.askMs);
    } else {
      $("prompt").textContent = v.kind === "dengar" ? "Itu suara…" : "Itu…";
      setEmo(subj, v.emoji);
      subj.className = "subject emoji reveal";
      $("subject-name").textContent = `${v.name}!`;
      const anyRight = Object.values(v.results || {}).some(Boolean);
      setAlin($("play-alin"), anyRight ? "senang" : "kaget-lucu");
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
  alinPreload(["jump-3", "bingung", "senang", "kaget-lucu", "crouch", "kaca-pembesar", "sorak", "hadiah"]);
  // Unduh Phaser di latar setelah lobi tampil (untuk Tangkap Buah dan Balap Putri)
  setTimeout(() => window.FruitGame && FruitGame.preload(), 3000);
})();
