// Layar TV: membuat ruang, menampilkan lobi/permainan, memutar suara. Remote TV: OK = mulai/main lagi & nyalakan suara.
(() => {
  const $ = (id) => document.getElementById(id);
  // Jalur dasar (mis. "/alin/" di fristious.my.id, "/" di jaringan rumah): semua alamat relatif terhadapnya.
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const screens = ["lobby", "intro", "play", "end"];
  let ws = null;
  let room = null; // {code, joinUrl, qr}
  let state = null;
  let timerAnim = null;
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
  };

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
      room = m;
      sessionStorage.setItem("msa-room", m.code);
      $("qr").src = BASE + m.qr;
      $("code").textContent = m.code;
      $("join-url").textContent = m.joinUrl.replace(/^https?:\/\//, "").replace(/\/\?r=.*$/, "");
    } else if (m.t === "state") {
      state = m;
      render();
    } else if (m.t === "event") onEvent(m.ev);
  }

  function onEvent(e) {
    if (e.t === "joined") sfx.join();
    else if (e.t === "answered") sfx.answered();
    else if (e.t === "play") {
      if (e.kind === "dengar" && e.sound) {
        playSample(e.sound, { gain: 1.2 });
        setTimeout(() => state && state.phase === "question" && playSample(e.sound, { gain: 1.2 }), 4200);
      } else if (e.sound) setTimeout(() => playSample(e.sound, { gain: 0.9, max: 2.5 }), 600);
      else sfx.tick();
    } else if (e.t === "reveal") {
      sfx.reveal();
      if (e.correct > 0) confetti(60);
    } else if (e.t === "end") {
      sfx.end();
      confetti(220);
    }
  }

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
    if (phase === "lobby") {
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
      $("lobby-hint").classList.toggle("hidden", !players.length);
    } else if (phase === "intro") {
      show("intro");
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

  function countdown() {
    const el = $("countdown");
    let n = 3;
    const step = () => {
      el.innerHTML = `<span>${n > 0 ? n : "Ayo!"}</span>`;
      n > 0 ? sfx.tick() : sfx.go();
      if (n-- > 0) setTimeout(step, 1000);
    };
    el.textContent = "";
    setTimeout(step, 600);
  }

  function renderPlay(phase, players, v) {
    $("round").textContent = `Ronde ${v.round} / ${v.rounds}`;
    const subj = $("subject");
    const isNewQuestion = phase === "question" && (lastRound !== v.round || lastPhase !== "question");
    if (phase === "question") {
      $("prompt").textContent = v.kind === "dengar" ? "Suara siapa ini?" : "Hewan apa ini?";
      setEmo(subj, v.kind === "dengar" ? "🔊" : v.emoji);
      subj.className = `subject emoji ${v.kind === "dengar" ? "listen" : ""}`;
      $("subject-name").textContent = "";
      if (isNewQuestion) startTimer(v.askMs);
    } else {
      $("prompt").textContent = v.kind === "dengar" ? "Itu suara…" : "Itu…";
      setEmo(subj, v.emoji);
      subj.className = "subject emoji reveal";
      $("subject-name").textContent = `${v.name}!`;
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
    $("podium").replaceChildren(
      ...sorted.map((p) =>
        pcard(p, `${p.stars === top && top > 0 ? `<span class="crown emoji">${emo("👑")}</span>` : ""}<div class="big-stars">${emo("⭐")} ${p.stars}</div>`),
      ),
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
})();
