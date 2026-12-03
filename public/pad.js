// Stik HP: masuk ruang (kode QR ?r=KODE), pilih hewan & nama, lalu tekan jawaban. Sambung ulang otomatis.
(() => {
  /** Elemen menurut id (jenisnya beragam: input, canvas, img, tombol). @param {string} id @returns {any} */
  const $ = (id) => document.getElementById(id);
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const NAMES = ["Alin", "Papa", "Mama", "Tia", "Uti", "Akung"];
  const params = new URLSearchParams(location.search);
  let code = (params.get("r") || localStorage.getItem("msa-code") || "").toUpperCase();
  let pid = localStorage.getItem(`msa-pid-${code}`) || "";
  let me = null;
  let ws = null;
  let state = null;
  let avatars = [];
  let taken = [];
  let pick = { avatar: null, name: localStorage.getItem("msa-name") || "" };
  let retry = 0;

  function show(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  }
  function toast(t, ms = 2500) {
    const el = $("toast");
    el.textContent = t;
    el.classList.remove("hidden");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.add("hidden"), ms);
  }
  toast.t = 0; // penunda sembunyi
  const buzz = (p) => navigator.vibrate && navigator.vibrate(p);

  // ---------- suara benar/salah (Web Audio; aktif setelah sentuhan pertama) ----------
  const AC = window.AudioContext || window.webkitAudioContext;
  const actx = AC ? new AC() : null;
  const sfxBuf = {};
  async function sfxLoad(name) {
    if (!actx) return null;
    if (!sfxBuf[name])
      sfxBuf[name] = fetch(`${BASE}sounds/sfx/${name}.m4a`)
        .then((r) => r.arrayBuffer())
        .then((b) => actx.decodeAudioData(b))
        .catch(() => (delete sfxBuf[name], null));
    return sfxBuf[name];
  }
  async function sfx(name, gain = 0.9) {
    const b = await sfxLoad(name);
    if (!b || actx.state !== "running") return;
    const s = actx.createBufferSource();
    const g = actx.createGain();
    g.gain.value = gain;
    s.buffer = b;
    s.connect(g).connect(actx.destination);
    s.start();
  }
  document.addEventListener(
    "pointerdown",
    () => {
      if (actx && actx.state !== "running") actx.resume();
      sfxLoad("benar");
      sfxLoad("salah");
    },
    { capture: true },
  );

  // ---------- koneksi ----------
  function connect() {
    if (!code) return show("s-code");
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}${BASE}ws?role=pad&room=${code}&pid=${pid}`);
    ws.onopen = () => (retry = 0);
    ws.onmessage = (e) => onMsg(JSON.parse(e.data));
    ws.onclose = () => {
      if (!code) return;
      toast("Menyambung ulang…", 1800);
      setTimeout(connect, Math.min(5000, 800 * ++retry));
    };
  }
  const send = (m) => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));

  function onMsg(m) {
    if (m.t === "error") {
      toast(m.msg, 4000);
      if (m.code === "no-room") {
        localStorage.removeItem("msa-code");
        code = "";
        show("s-code");
      }
    } else if (m.t === "hello") {
      localStorage.setItem("msa-code", code);
      avatars = m.avatars;
      taken = m.taken;
      if (!m.pid) {
        me = null;
        renderJoin();
        show("s-join");
      }
    } else if (m.t === "you") {
      me = m.player;
      pid = me.pid;
      localStorage.setItem(`msa-pid-${code}`, pid);
    } else if (m.t === "state") {
      state = m;
      if (me) render();
      else {
        taken = m.players.map((p) => p.avatar);
        renderJoin();
      }
    } else if (m.t === "event") onEvent(m.ev);
  }

  function onEvent(e) {
    if (e.t === "caught") buzz(e.pts > 1 ? [30, 30, 30, 30, 60] : 25);
    else if (e.t === "correct") (buzz([30, 40, 30]), sfx("benar"));
    else if (e.t === "wrong") {
      buzz(120);
      sfx("salah", 0.7);
      if (typeof e.piece === "number") puzzleWrong(e.piece);
    }
    else if (e.t === "magic") buzz([20, 30, 20, 30, 60]);
    else if (e.t === "finished") (buzz([60, 60, 120]), sfx("benar"));
    else if (e.t === "your-turn") (buzz([40, 60, 40]), toast("Giliranmu! 🃏", 1500));
    else if (e.t === "garden-full") (buzz([60, 60, 60, 60, 160]), sfx("benar"));
    else if (e.t === "dance") buzz(40);
    else if (e.t === "freeze") buzz(300); // getar saat "Diam!" (masih dalam jeda reaksi, tidak dihitung bergerak)
    else if (e.t === "statue") (buzz([30, 40, 30]), sfx("benar", 0.7));
  }

  // ---------- masuk ----------
  function renderJoin() {
    const box = $("avatars");
    box.replaceChildren(
      ...avatars.map((a) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `emoji${pick.avatar === a ? " sel" : ""}`;
        b.innerHTML = emo(a);
        b.disabled = taken.includes(a);
        b.onclick = () => {
          pick.avatar = a;
          buzz(15);
          renderJoin();
        };
        return b;
      }),
    );
    if (pick.avatar && taken.includes(pick.avatar)) pick.avatar = null;
    const nb = $("names");
    nb.replaceChildren(
      ...NAMES.map((n) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = n;
        b.className = pick.name === n ? "sel" : "";
        b.onclick = () => {
          pick.name = n;
          $("name-input").value = "";
          buzz(15);
          renderJoin();
        };
        return b;
      }),
    );
  }
  $("name-input").addEventListener("input", (e) => {
    pick.name = /** @type {HTMLInputElement} */ (e.target).value.trim();
    renderJoin();
  });
  $("join-go").onclick = () => {
    if (!pick.avatar) return toast("Pilih hewan dulu ya 🐾");
    if (!pick.name) return toast("Pilih atau ketik nama dulu ya");
    localStorage.setItem("msa-name", pick.name);
    buzz(30);
    send({ t: "join", avatar: pick.avatar, name: pick.name });
  };
  $("code-go").onclick = () => {
    const c = $("code-input").value.trim().toUpperCase();
    if (c.length !== 4) return toast("Kodenya 4 huruf, lihat di TV");
    code = c;
    pid = localStorage.getItem(`msa-pid-${code}`) || "";
    history.replaceState(null, "", `${BASE}?r=${code}`);
    connect();
  };
  document.querySelectorAll(".game-pick").forEach((/** @type {HTMLElement} */ b) => {
    b.onclick = () => {
      buzz(30);
      send({ t: "start", game: b.dataset.game });
    };
  });
  $("again-go").onclick = () => {
    buzz(30);
    send({ t: "start" });
  };
  $("lobby-go").onclick = () => send({ t: "lobby" });


  // ---------- Tangkap Buah & Balap Putri: sensor kemiringan / geser jari ----------
  // Kemiringan dibaca sebagai gravitasi searah sisi kanan LAYAR (bukan sisi HP), jadi benar untuk HP tegak
  // (Tangkap Buah) maupun mendatar seperti setir (Balap Putri), ke sisi mana pun HP diputar.
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const RANGE = { fruit: 5.6, race: 4.9 }; // m/s² ≈ miring 35° / 30° = ujung
  let motion = { on: false, mode: localStorage.getItem("msa-mode") || "tilt", game: "fruit", offset: 0, dir: IOS ? 1 : -1, raw: 0, x: 0, lastSent: 0, sentX: 9, gotEvent: false };
  if (localStorage.getItem("msa-flip") === "1") motion.dir *= -1;
  let wakeLock = null;

  function screenAngle() {
    const a = screen.orientation && typeof screen.orientation.angle === "number" ? screen.orientation.angle : Number(window.orientation) || 0;
    return (a * Math.PI) / 180;
  }
  function onMotion(e) {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null) return;
    motion.gotEvent = true;
    const a = screenAngle();
    motion.raw = g.x * Math.cos(a) - (g.y || 0) * Math.sin(a);
    if (motion.mode !== "tilt") return;
    setX(((motion.raw - motion.offset) / RANGE[motion.game]) * motion.dir);
  }
  function setX(x) {
    x = Math.max(-1, Math.min(1, x));
    motion.x = x;
    if (motion.game === "fruit") $("fp-dot").style.left = `calc(${((x + 1) / 2) * 100}% - 16px)`;
    else $("rp-wheel").style.transform = `rotate(${x * 90}deg)`;
    const now = Date.now();
    if (now - motion.lastSent > 40 && Math.abs(x - motion.sentX) > 0.01) {
      motion.lastSent = now;
      motion.sentX = x;
      send({ t: "move", x: Math.round(x * 1000) / 1000 });
    }
  }
  async function startMotion() {
    if (motion.on) return true;
    if (!window.isSecureContext || !("DeviceMotionEvent" in window)) return false;
    try {
      // iPhone: izin sensor harus diminta dari ketukan (requestPermission hanya ada di Safari iOS)
      const DME = /** @type {typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }} */ (DeviceMotionEvent);
      if (typeof DME.requestPermission === "function") {
        const r = await DME.requestPermission();
        if (r !== "granted") return false;
      }
    } catch {
      return false;
    }
    window.addEventListener("devicemotion", onMotion);
    motion.on = true;
    return true;
  }
  function stopMotion() {
    if (motion.on) window.removeEventListener("devicemotion", onMotion);
    motion.on = false;
    wakeLock?.release?.().catch(() => {});
    wakeLock = null;
  }
  async function keepAwake() {
    try {
      if (!wakeLock && navigator.wakeLock) wakeLock = await navigator.wakeLock.request("screen");
    } catch {
      /* tidak didukung: tidak apa-apa */
    }
  }
  function calibrate() {
    motion.offset = motion.raw;
    setX(0);
  }
  // ---------- Stik selalu mendatar ----------
  // Android (Chrome): kunci mendatar hanya bisa dalam layar penuh, dan layar penuh hanya boleh dari ketukan, jadi
  // dicoba pada ketukan pertama (dan lagi bila layar penuh ditutup). iPhone tidak bisa dikunci: lapisan
  // "Putar HP" (pad.css) tampil selama HP tegak. Hanya untuk layar sentuh (laptop tidak dibuat layar penuh).
  let landscape = { locked: false, unsupported: !screen.orientation?.lock || !matchMedia("(pointer: coarse)").matches };
  async function lockLandscape() {
    if (landscape.locked || landscape.unsupported) return;
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
      await screen.orientation.lock("landscape");
      landscape.locked = true;
    } catch (e) {
      if (e?.name === "NotSupportedError") landscape.unsupported = true;
    }
  }
  document.addEventListener("pointerdown", lockLandscape, { capture: true });
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) landscape.locked = false;
  });

  // HP diputar setelah kalibrasi (mis. baru dimiringkan ke mendatar): titik tengah diulang
  const reorient = () => motion.on && motion.mode === "tilt" && setTimeout(calibrate, 500);
  screen.orientation?.addEventListener?.("change", reorient);
  window.addEventListener("orientationchange", reorient);

  function setMode(mode) {
    motion.mode = mode;
    localStorage.setItem("msa-mode", mode);
    const drag = mode === "drag";
    $("fp-drag").classList.toggle("hidden", !drag);
    $("rp-drag").classList.toggle("hidden", !drag);
    $("rp-wheel").classList.toggle("hidden", drag);
    $("fp-hint").textContent = drag ? "Geser jari ke kiri dan kanan!" : "Miringkan HP ke kiri dan kanan!";
    $("rp-hint").textContent = drag ? "Lepas jari = lurus" : "Miringkan HP seperti setir!";
    document.querySelectorAll(".act-mode").forEach((b) => (b.textContent = drag ? "Pakai miring" : "Pakai jari"));
    document.querySelectorAll(".act-center").forEach((b) => b.classList.toggle("hidden", drag));
  }

  async function readyTap(game) {
    buzz(30);
    motion.game = game;
    const ok = motion.mode === "tilt" ? await startMotion() : false;
    keepAwake();
    if (motion.mode === "tilt" && !ok) {
      toast("Sensor gerak tidak bisa dipakai, pakai geser jari ya", 4000);
      setMode("drag");
    } else if (ok) {
      // tunggu data sensor pertama (dan HP selesai berputar), lalu jadikan posisi sekarang titik tengah
      setTimeout(() => {
        if (!motion.gotEvent) {
          toast("Sensor gerak tidak merespons, pakai geser jari ya", 4000);
          setMode("drag");
        } else calibrate();
      }, game === "race" ? 900 : 600);
    }
    send({ t: "ready" });
  }
  $("fr-ready").onclick = () => readyTap("fruit");
  $("rr-ready").onclick = () => readyTap("race");

  document.querySelectorAll(".act-center").forEach((/** @type {HTMLElement} */ b) => {
    b.onclick = () => {
      calibrate();
      buzz(20);
    };
    // Tekan lama "Tengahkan" = balik arah miring (kalau gerakannya terbalik)
    let flipTimer = 0;
    b.addEventListener("pointerdown", () => {
      flipTimer = setTimeout(() => {
        motion.dir *= -1;
        localStorage.setItem("msa-flip", localStorage.getItem("msa-flip") === "1" ? "0" : "1");
        toast("Arah miring dibalik");
        buzz([20, 40, 20]);
      }, 900);
    });
    b.addEventListener("pointerup", () => clearTimeout(flipTimer));
    b.addEventListener("pointerleave", () => clearTimeout(flipTimer));
  });
  document.querySelectorAll(".act-mode").forEach((/** @type {HTMLElement} */ b) => {
    b.onclick = async () => {
      if (motion.mode === "drag") {
        if (await startMotion()) {
          setMode("tilt");
          setTimeout(calibrate, 300);
        } else toast("Sensor gerak tidak tersedia di HP ini");
      } else setMode("drag");
    };
  });
  for (const id of ["fp-drag", "rp-drag"]) {
    const drag = $(id);
    const dragMove = (e) => {
      if (motion.mode !== "drag") return;
      const r = drag.getBoundingClientRect();
      setX(((e.clientX - r.left) / r.width) * 2 - 1);
    };
    drag.addEventListener("pointerdown", (e) => {
      drag.setPointerCapture(e.pointerId);
      dragMove(e);
    });
    drag.addEventListener("pointermove", dragMove);
    // setir kembali lurus saat jari dilepas (Balap Putri); keranjang Tangkap Buah tetap di tempat
    const release = () => motion.game === "race" && motion.mode === "drag" && setX(0);
    drag.addEventListener("pointerup", release);
    drag.addEventListener("pointercancel", release);
  }

  function renderFruit(phase, v, mine) {
    motion.game = "fruit";
    if (phase === "intro") {
      $("fr-ready").classList.toggle("hidden", v.ready);
      $("fr-waiting").classList.toggle("hidden", !v.ready);
      setAlin($("fr-alin"), v.ready ? "idle" : "crouch");
      return show("s-fruit-ready");
    }
    setMode(motion.mode);
    setEmo($("fp-avatar"), mine.avatar);
    $("fp-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    if (phase === "go") $("fp-hint").textContent = "Siap-siap… lihat TV!";
    keepAwake();
    show("s-fruit-play");
  }

  // ---------- Balap Putri: tongkat sihir ----------
  let magicReadyAt = 0;
  let magicMs = 15000;
  let magicRaf = 0;
  function drawMagic() {
    const left = Math.max(0, magicReadyAt - Date.now());
    const btn = $("rp-magic");
    btn.classList.toggle("charging", left > 0);
    $("rp-ring").style.setProperty("--p", `${(1 - left / magicMs) * 100}%`);
    magicRaf = left > 0 ? requestAnimationFrame(drawMagic) : 0;
  }
  $("rp-magic").onclick = () => {
    if (Date.now() < magicReadyAt || state?.phase !== "play") return;
    magicReadyAt = Date.now() + magicMs; // langsung terkunci; server yang menentukan
    send({ t: "magic" });
    if (!magicRaf) drawMagic();
  };
  const MEDALS = ["🥇", "🥈", "🥉"];
  function renderRace(phase, v, mine) {
    motion.game = "race";
    if (phase === "intro") {
      $("rr-ready").classList.toggle("hidden", v.ready);
      $("rr-waiting").classList.toggle("hidden", !v.ready);
      setAlin($("rr-alin"), v.ready ? "idle" : "crouch");
      return show("s-race-ready");
    }
    setMode(motion.mode);
    setEmo($("rp-face"), mine.avatar);
    $("rp-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    magicMs = v.magicMs || magicMs;
    if (phase === "go") $("rp-hint").textContent = "Siap-siap… lihat TV!";
    else {
      // jeda dari server; ketukan yang baru saja dikirim (belum dibalas server) tetap terkunci
      const now = Date.now();
      if (v.magicIn) magicReadyAt = now + v.magicIn;
      else if (magicReadyAt - now < magicMs - 1500) magicReadyAt = 0;
      if (!magicRaf) drawMagic();
    }
    $("rp-magic").disabled = phase !== "play";
    const pl = $("rp-place");
    pl.classList.toggle("hidden", !v.place);
    if (v.place) pl.innerHTML = `${emo(MEDALS[v.place - 1] || "🏅")}<span>Sampai di istana!</span>`;
    keepAwake();
    show("s-race-play");
  }

  // ---------- Lempar Bola: tarik bola ke atas lalu lepas ----------
  // Arah = arah tarikan (dikirim sebagai kemiringan dx/dy dibagi 1,5; TV memakai kemiringan yang sama), kekuatan = panjang
  // tarikan dibanding tinggi bidang. Tarikan pendek (<25 px) atau ke bawah tidak dihitung.
  const THROW_GAP = 550;
  const AIM_SLOPE = 1.5;
  const tp = { start: null, readyAt: 0, color: "#ff7a59" };
  const tpPad = $("tp-pad");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function throwVec(e) {
    const r = tpPad.getBoundingClientRect();
    const dx = e.clientX - tp.start.x;
    const dy = tp.start.y - e.clientY; // ke atas = positif
    const power = clamp(dy / (r.height * 0.65), 0, 1);
    const aim = dy > 8 ? clamp(dx / dy / AIM_SLOPE, -1, 1) : 0;
    return { dx, dy, aim, power };
  }
  function drawArrow(v) {
    const ar = $("tp-arrow");
    if (!v || v.dy < 12) return ar.classList.add("hidden");
    ar.classList.remove("hidden");
    const len = 18 + v.power * 44; // % tinggi bidang (ujung panah tetap di dalam bidang)
    ar.style.setProperty("--len", `${len}%`);
    ar.style.setProperty("--rot", `${Math.atan2(v.aim * AIM_SLOPE, 1)}rad`);
    ar.style.setProperty("--hue", `${120 - v.power * 100}`);
  }
  tpPad.addEventListener("pointerdown", (e) => {
    if (state?.phase !== "play" || Date.now() < tp.readyAt) return;
    tpPad.setPointerCapture(e.pointerId);
    tp.start = { x: e.clientX, y: e.clientY };
  });
  tpPad.addEventListener("pointermove", (e) => tp.start && drawArrow(throwVec(e)));
  tpPad.addEventListener("pointerup", (e) => {
    if (!tp.start) return;
    const v = throwVec(e);
    tp.start = null;
    drawArrow(null);
    if (v.dy < 25) {
      $("tp-hint").classList.remove("nudge");
      void $("tp-hint").offsetWidth;
      $("tp-hint").classList.add("nudge");
      return;
    }
    tp.readyAt = Date.now() + THROW_GAP;
    send({ t: "throw", aim: Math.round(v.aim * 1000) / 1000, power: Math.round(Math.max(0.05, v.power) * 1000) / 1000 });
    buzz(20);
    // bola terbang menjauh di HP, lalu muncul bola baru
    const ball = $("tp-ball");
    ball.style.setProperty("--fx", `${clamp(v.aim, -1, 1) * 30}vw`);
    ball.classList.remove("new");
    ball.classList.add("fly");
    setTimeout(() => {
      ball.classList.remove("fly");
      ball.classList.add("new");
    }, THROW_GAP - 150);
  });
  tpPad.addEventListener("pointercancel", () => {
    tp.start = null;
    drawArrow(null);
  });
  $("tr-ready").onclick = () => {
    buzz(30);
    keepAwake();
    send({ t: "ready" });
  };

  // ---------- Tiup Gelembung: kerasnya tiupan dari mikrofon (atau tekan-tahan) dikirim sebagai "move" 0..1 ----------
  // Pengolahan suara HP dimatikan (peredam bising akan membuang bunyi tiupan). Bising ruangan diukur 0,7 dtk pertama;
  // tiupan = suara 10 dB di atas bising itu, penuh pada +32 dB. Naik cepat, turun pelan (gelembung tidak tersendat).
  const blow = { mode: localStorage.getItem("msa-blow") || "mic", stream: null, an: null, buf: null, floor: -60, calib: [], calibUntil: 0, level: 0, hold: false, raf: 0, lastSent: 0, sent: -1 };
  async function startMic() {
    if (blow.stream) return true;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !actx) return false;
    try {
      blow.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch {
      return false;
    }
    if (actx.state !== "running") await actx.resume().catch(() => {});
    blow.an = actx.createAnalyser();
    blow.an.fftSize = 1024;
    actx.createMediaStreamSource(blow.stream).connect(blow.an); // tidak ke speaker
    blow.buf = new Float32Array(blow.an.fftSize);
    blow.calib = [];
    blow.calibUntil = Date.now() + 700;
    return true;
  }
  function micLevel() {
    if (!blow.an) return 0;
    blow.an.getFloatTimeDomainData(blow.buf);
    let sum = 0;
    for (const v of blow.buf) sum += v * v;
    const db = 20 * Math.log10(Math.sqrt(sum / blow.buf.length) + 1e-9);
    if (Date.now() < blow.calibUntil) {
      blow.calib.push(db);
      return 0;
    }
    if (blow.calib.length) {
      const sorted = blow.calib.sort((a, b) => a - b);
      blow.floor = clamp(sorted[Math.floor(sorted.length / 2)], -75, -35);
      blow.calib = [];
    }
    if (db < blow.floor) blow.floor += (db - blow.floor) * 0.05; // ruangan makin sepi: ikut turun pelan
    return clamp((db - blow.floor - 10) / 22, 0, 1);
  }
  function blowLoop() {
    blow.raf = requestAnimationFrame(blowLoop);
    const raw = blow.mode === "mic" ? micLevel() : blow.hold ? 0.85 : 0;
    blow.level = raw > blow.level ? raw : blow.level * 0.88 + raw * 0.12;
    if (blow.level < 0.02) blow.level = 0;
    $("bp-bubble").style.setProperty("--lv", blow.level.toFixed(3));
    if (state?.phase !== "play") return;
    const now = Date.now();
    const lv = Math.round(blow.level * 100) / 100;
    // kirim bila berubah, dan ulangi tiap 250 ms selama meniup (TV menganggap berhenti bila 0,7 dtk tanpa kabar)
    if (now - blow.lastSent > 60 && (Math.abs(lv - blow.sent) > 0.03 || (lv > 0 && now - blow.lastSent > 250))) {
      blow.lastSent = now;
      blow.sent = lv;
      send({ t: "move", x: lv });
    }
  }
  function stopBlow() {
    if (blow.raf) cancelAnimationFrame(blow.raf);
    blow.raf = 0;
    blow.stream?.getTracks().forEach((t) => t.stop());
    blow.stream = null;
    blow.an = null;
    blow.hold = false;
    if (blow.sent > 0) send({ t: "move", x: 0 });
    blow.sent = -1;
  }
  function setBlowMode(mode) {
    blow.mode = mode;
    localStorage.setItem("msa-blow", mode);
    $("bp-mode").textContent = mode === "mic" ? "Pakai tombol" : "Pakai tiupan";
    $("bp-pad").classList.toggle("hold", mode === "hold");
    $("bp-hint").innerHTML = mode === "mic" ? `${emo("🌬")} Tiup ke bawah HP!` : "Tekan dan tahan gelembungnya!";
  }
  $("br-ready").onclick = async () => {
    buzz(30);
    keepAwake();
    if (blow.mode === "mic" && !(await startMic())) {
      toast("Mikrofon tidak bisa dipakai, tekan dan tahan gelembungnya ya", 4500);
      setBlowMode("hold");
    }
    send({ t: "ready" });
  };
  $("bp-mode").onclick = async () => {
    if (blow.mode === "hold") {
      if (await startMic()) setBlowMode("mic");
      else toast("Mikrofon tidak bisa dipakai di HP ini");
    } else setBlowMode("hold");
  };
  const bpPad = $("bp-pad");
  bpPad.addEventListener("pointerdown", (e) => {
    if (blow.mode !== "hold") return;
    bpPad.setPointerCapture(e.pointerId);
    blow.hold = true;
    buzz(15);
  });
  for (const ev of ["pointerup", "pointercancel"]) bpPad.addEventListener(ev, () => (blow.hold = false));

  function renderBlow(phase, v, mine) {
    if (phase === "intro") {
      $("br-ready").classList.toggle("hidden", v.ready);
      $("br-waiting").classList.toggle("hidden", !v.ready);
      setAlin($("br-alin"), v.ready ? "idle" : "crouch");
      return show("s-blow-ready");
    }
    // HP yang tersambung ulang di tengah permainan: mikrofon belum menyala, minta dengan ketukan berikutnya
    if (blow.mode === "mic" && !blow.stream && !renderBlow.asked) {
      renderBlow.asked = true;
      toast("Ketuk layar untuk menyalakan mikrofon", 3500);
      document.addEventListener("pointerdown", () => startMic().then((ok) => ok || setBlowMode("hold")), { once: true });
    }
    setBlowMode(blow.mode);
    setEmo($("bp-face"), mine.avatar);
    $("bp-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    if (phase === "go") $("bp-hint").textContent = "Siap-siap… lihat TV!";
    if (!blow.raf) blowLoop();
    keepAwake();
    show("s-blow-play");
  }
  renderBlow.asked = false;

  // ---------- Kebun Alin: goyang HP = menyiram (kerasnya goyangan 0..1 sebagai "move"), tombol benih = menanam ----------
  // Goyangan dari percepatan tanpa gravitasi (atau selisih antar bacaan bila HP tidak menyediakannya). Tekan-tahan
  // penyiram selalu bisa dipakai (0,9), juga bila sensor gerak tidak ada.
  const garden = { shake: 0, peakMag: 0, hold: false, level: 0, raf: 0, lastSent: 0, sent: -1, last: null, on: false, got: false, seedAt: 0 };
  function onShake(e) {
    garden.got = true;
    const a = e.acceleration;
    let mag;
    if (a && a.x != null) mag = Math.hypot(a.x, a.y || 0, a.z || 0);
    else {
      const g = e.accelerationIncludingGravity;
      if (!g || g.x == null) return;
      const v = [g.x, g.y || 0, g.z || 0];
      mag = garden.last ? Math.hypot(v[0] - garden.last[0], v[1] - garden.last[1], v[2] - garden.last[2]) : 0;
      garden.last = v;
    }
    garden.shake = Math.max(garden.shake, clamp((mag - 2.5) / 9, 0, 1));
    garden.peakMag = Math.max(garden.peakMag, mag); // Patung Joget: lebih peka (lihat statueLoop)
  }
  async function startShake() {
    if (garden.on) return true;
    if (!window.isSecureContext || !("DeviceMotionEvent" in window)) return false;
    try {
      const DME = /** @type {typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }} */ (DeviceMotionEvent);
      if (typeof DME.requestPermission === "function" && (await DME.requestPermission()) !== "granted") return false;
    } catch {
      return false;
    }
    window.addEventListener("devicemotion", onShake);
    garden.on = true;
    return true;
  }
  function gardenLoop() {
    garden.raf = requestAnimationFrame(gardenLoop);
    const raw = Math.max(garden.shake, garden.hold ? 0.9 : 0);
    garden.shake *= 0.9;
    garden.level = raw > garden.level ? raw : garden.level * 0.92 + raw * 0.08;
    if (garden.level < 0.03) garden.level = 0;
    $("gp-can").classList.toggle("watering", garden.level > 0.12);
    $("gp-can").style.setProperty("--lv", garden.level.toFixed(3));
    if (state?.phase !== "play") return;
    const now = Date.now();
    const lv = Math.round(garden.level * 100) / 100;
    if (now - garden.lastSent > 60 && (Math.abs(lv - garden.sent) > 0.03 || (lv > 0 && now - garden.lastSent > 250))) {
      garden.lastSent = now;
      garden.sent = lv;
      send({ t: "move", x: lv });
    }
  }
  function stopGarden() {
    if (garden.raf) cancelAnimationFrame(garden.raf);
    garden.raf = 0;
    if (garden.on) window.removeEventListener("devicemotion", onShake);
    garden.on = false;
    garden.hold = false;
    if (garden.sent > 0) send({ t: "move", x: 0 });
    garden.sent = -1;
  }
  $("gr-ready").onclick = async () => {
    buzz(30);
    keepAwake();
    const ok = await startShake();
    // sensor tidak ada / tidak mengirim data: cukup tekan-tahan penyiram
    setTimeout(() => {
      if (!ok || !garden.got) {
        $("gp-hint").textContent = "Tekan dan tahan penyiramnya!";
        $("gp-sub").classList.add("hidden");
      }
    }, 1500);
    send({ t: "ready" });
  };
  const gpPad = $("gp-pad");
  gpPad.addEventListener("pointerdown", (e) => {
    gpPad.setPointerCapture(e.pointerId);
    garden.hold = true;
    buzz(15);
  });
  for (const ev of ["pointerup", "pointercancel"]) gpPad.addEventListener(ev, () => (garden.hold = false));
  document.querySelectorAll(".seed-btn").forEach((/** @type {HTMLElement} */ b) => {
    b.onclick = () => {
      if (state?.phase !== "play" || Date.now() - garden.seedAt < 400) return;
      garden.seedAt = Date.now();
      buzz(20);
      b.classList.remove("sown");
      void b.offsetWidth;
      b.classList.add("sown");
      send({ t: "plant", seed: b.dataset.seed });
    };
  });

  function renderGarden(phase, v, mine) {
    if (phase === "intro") {
      $("gr-ready").classList.toggle("hidden", v.ready);
      $("gr-waiting").classList.toggle("hidden", !v.ready);
      setAlin($("gr-alin"), v.ready ? "idle" : "crouch");
      return show("s-garden-ready");
    }
    // tersambung ulang di tengah permainan: sensor dinyalakan dari ketukan berikutnya
    if (!garden.on && !renderGarden.asked) {
      renderGarden.asked = true;
      document.addEventListener("pointerdown", () => startShake(), { once: true });
    }
    $("gp-can").style.color = mine.color;
    $("gp-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    if (phase === "go") $("gp-hint").textContent = "Siap-siap… lihat TV!";
    else if ($("gp-hint").textContent.startsWith("Siap")) $("gp-hint").textContent = garden.got ? "Goyang HP untuk menyiram!" : "Tekan dan tahan penyiramnya!";
    document.querySelectorAll(".seed-btn").forEach((/** @type {HTMLButtonElement} */ b) => (b.disabled = phase !== "play"));
    $("gp-full").classList.toggle("hidden", !v.full);
    if (!garden.raf) gardenLoop();
    keepAwake();
    show("s-garden-play");
  }

  renderGarden.asked = false;

  // ---------- Patung Joget: kerasnya gerakan HP 0..1 ({t:"move", x} = puncak sejak kiriman terakhir) ----------
  // Sensor sama dengan Kebun Alin (startShake/onShake), tapi lebih peka: diam memegang HP ±0,1-0,5 m/s², berjoget 3-10.
  // Tanpa sensor: tekan-tahan layar = joget (0,9), lepas = diam.
  const statue = { raf: 0, level: 0, peak: 0, hold: false, lastSent: 0, sent: -1 };
  function statueLoop() {
    statue.raf = requestAnimationFrame(statueLoop);
    const mag = garden.peakMag;
    garden.peakMag = 0;
    const raw = Math.max(clamp((mag - 0.8) / 5, 0, 1), statue.hold ? 0.9 : 0);
    statue.level = raw > statue.level ? raw : statue.level * 0.85;
    if (statue.level < 0.02) statue.level = 0;
    statue.peak = Math.max(statue.peak, statue.level);
    $("sp-avatar").style.setProperty("--lv", statue.level.toFixed(3));
    const ph = state?.phase;
    if (ph !== "dance" && ph !== "freeze") return;
    const now = Date.now();
    const lv = Math.round(statue.peak * 100) / 100;
    if (now - statue.lastSent > 100 && (Math.abs(lv - statue.sent) > 0.03 || (lv > 0 && now - statue.lastSent > 250))) {
      statue.lastSent = now;
      statue.sent = lv;
      statue.peak = 0;
      send({ t: "move", x: lv });
    }
  }
  function stopStatue() {
    if (statue.raf) cancelAnimationFrame(statue.raf);
    statue.raf = 0;
    statue.hold = false;
    statue.level = statue.peak = 0;
    statue.sent = -1;
  }
  $("sr-ready").onclick = async () => {
    buzz(30);
    keepAwake();
    const ok = await startShake();
    setTimeout(() => $("sp-sub").classList.toggle("hidden", ok && garden.got), 1500);
    send({ t: "ready" });
  };
  const spPad = $("sp-pad");
  spPad.addEventListener("pointerdown", (e) => {
    spPad.setPointerCapture(e.pointerId);
    statue.hold = true;
  });
  for (const ev of ["pointerup", "pointercancel"]) spPad.addEventListener(ev, () => (statue.hold = false));

  function renderStatue(phase, v, mine) {
    if (phase === "intro") {
      $("sr-ready").classList.toggle("hidden", v.ready);
      $("sr-waiting").classList.toggle("hidden", !v.ready);
      setAlin($("sr-alin"), v.ready ? "idle" : "crouch");
      return show("s-statue-ready");
    }
    // tersambung ulang di tengah permainan: sensor dinyalakan dari ketukan berikutnya
    if (!garden.on && !renderStatue.asked) {
      renderStatue.asked = true;
      document.addEventListener("pointerdown", () => startShake(), { once: true });
    }
    const pad = $("sp-pad");
    const word = $("sp-word");
    setEmo($("sp-avatar"), mine.avatar);
    $("sp-avatar").style.color = mine.color;
    $("sp-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    const look = phase === "go" ? ["", "Siap-siap… lihat TV!"]
      : phase === "dance" ? ["dance", `${emo("🎶")} Joget!`]
      : phase === "freeze" ? [v.moved ? "freeze moved" : "freeze", v.moved ? `${emo("😆")} Ups, goyang!` : `${emo("✋")} Diam!`]
      : v.still ? ["still", `${emo("⭐")} Hebat, patung!`]
      : ["moved", `${emo("😆")} Hihi, goyang!`];
    pad.className = `statue-pad ${look[0]}`;
    if (word.dataset.k !== look[1]) {
      word.dataset.k = look[1];
      word.innerHTML = look[1];
    }
    if (!statue.raf) statueLoop();
    keepAwake();
    show("s-statue-play");
  }
  renderStatue.asked = false;

  // ---------- Ingat Kartu: buka kartu saat giliran sendiri ----------
  let mcSent = -1; // kartu yang baru diketuk (sebelum server membalas)
  function renderCards(v, players) {
    const grid = $("mc-grid");
    grid.style.setProperty("--cols", v.cols);
    if (grid.children.length !== v.cards.length) {
      grid.replaceChildren(
        ...v.cards.map((_, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "mc";
          b.innerHTML = `<span class="mnum">${i + 1}</span>`;
          b.onclick = () => {
            const cur = state?.view;
            if (!cur?.mine || cur.locked || cur.cards[i].face || mcSent === i) return;
            mcSent = i;
            buzz(20);
            b.classList.add("up", "pending");
            send({ t: "flip", i });
          };
          return b;
        }),
      );
    }
    mcSent = -1;
    v.cards.forEach((c, i) => {
      const b = /** @type {HTMLElement} */ (grid.children[i]);
      if ((c.face ?? "") !== (b.dataset.face ?? "")) {
        b.dataset.face = c.face ?? "";
        b.innerHTML = c.face ? emo(c.face) : `<span class="mnum">${i + 1}</span>`;
      }
      b.classList.remove("pending");
      b.classList.toggle("up", !!c.face);
      b.classList.toggle("open", c.open);
      b.classList.toggle("done", !!c.by);
      const by = c.by && players.find((p) => p.pid === c.by);
      b.style.setProperty("--c", by ? by.color : "#ffc145");
    });
    const turn = players.find((p) => p.pid === v.turn);
    grid.classList.toggle("off", !v.mine || v.locked);
    setEmo($("mc-who"), turn ? turn.avatar : "🃏");
    $("mc-turn").innerHTML = v.mine ? (v.locked ? "Lihat TV…" : "<b>Giliranmu!</b> Buka dua kartu") : "";
    if (!v.mine && turn) {
      $("mc-turn").textContent = `Giliran ${turn.name}`;
    }
    show("s-cards");
  }

  // ---------- Joget Alin: tombol warna (pointerdown supaya secepat mungkin) ----------
  document.querySelectorAll(".drum").forEach((/** @type {HTMLElement} */ b) => {
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (state?.phase !== "play") return;
      send({ t: "tap", lane: Number(b.dataset.lane) });
      buzz(12);
      b.classList.remove("hit");
      void b.offsetWidth;
      b.classList.add("hit");
    });
  });
  $("dr-ready").onclick = () => {
    buzz(30);
    keepAwake();
    send({ t: "ready" });
  };
  function renderDance(phase, v, mine) {
    if (phase === "intro") {
      $("dr-ready").classList.toggle("hidden", v.ready);
      $("dr-waiting").classList.toggle("hidden", !v.ready);
      setAlin($("dr-alin"), v.ready ? "idle" : "crouch");
      return show("s-dance-ready");
    }
    setEmo($("dp-avatar"), mine.avatar);
    $("dp-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    document.querySelectorAll(".drum").forEach((b) => b.classList.toggle("off", phase !== "play"));
    keepAwake();
    show("s-dance-play");
  }

  // ---------- Lukis Bersama: menggambar dengan jari; goresan dikirim potongan kecil tiap 50 ms ----------
  const pp = { c: 0, w: 1, drawing: false, prev: null, pending: [], fresh: false, round: 0, clearAt: 0, timer: 0, enabled: false };
  const ppCanvas = $("pp-canvas");
  const ppCtx = ppCanvas.getContext("2d");
  Paint.redraw(ppCtx, []);
  $("pp-colors").replaceChildren(
    ...Paint.COLORS.map((col, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pp-color${i === pp.c ? " sel" : ""}`;
      b.style.setProperty("--c", col);
      b.setAttribute("aria-label", i === Paint.COLORS.length - 1 ? "Penghapus (putih)" : `Warna ${i + 1}`);
      b.onclick = () => {
        pp.c = i;
        buzz(10);
        document.querySelectorAll(".pp-color").forEach((x, k) => x.classList.toggle("sel", k === i));
      };
      return b;
    }),
  );
  $("pp-sizes").replaceChildren(
    ...Paint.SIZES.map((_, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pp-size${i === pp.w ? " sel" : ""}`;
      b.style.setProperty("--s", `${10 + i * 10}px`);
      b.setAttribute("aria-label", ["Kecil", "Sedang", "Besar"][i]);
      b.onclick = () => {
        pp.w = i;
        buzz(10);
        document.querySelectorAll(".pp-size").forEach((x, k) => x.classList.toggle("sel", k === i));
      };
      return b;
    }),
  );
  function ppFlush() {
    if (!pp.pending.length) return;
    send({ t: "ink", c: pp.c, w: pp.w, n: pp.fresh, p: pp.pending });
    pp.fresh = false;
    pp.pending = [];
  }
  function ppPoint(e) {
    const r = ppCanvas.getBoundingClientRect();
    return [Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * 1000) / 1000, Math.round(clamp((e.clientY - r.top) / r.height, 0, 1) * 1000) / 1000];
  }
  ppCanvas.addEventListener("pointerdown", (e) => {
    if (!pp.enabled) return;
    ppCanvas.setPointerCapture(e.pointerId);
    ppFlush();
    pp.drawing = true;
    pp.fresh = true;
    const pt = ppPoint(e);
    pp.prev = Paint.seg(ppCtx, pp.c, pp.w, pt, null);
    pp.pending.push(...pt);
    if (!pp.timer) pp.timer = setInterval(ppFlush, 50);
  });
  ppCanvas.addEventListener("pointermove", (e) => {
    if (!pp.drawing) return;
    // titik di antara kejadian (layar cepat) supaya garis halus
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      const pt = ppPoint(ev);
      if (Math.abs(pt[0] - pp.prev[0]) + Math.abs(pt[1] - pp.prev[1]) < 0.004) continue;
      pp.prev = Paint.seg(ppCtx, pp.c, pp.w, pt, pp.prev);
      pp.pending.push(...pt);
      if (pp.pending.length >= 200) ppFlush();
    }
  });
  const ppEnd = () => {
    if (!pp.drawing) return;
    pp.drawing = false;
    ppFlush();
    clearInterval(pp.timer);
    pp.timer = 0;
  };
  ppCanvas.addEventListener("pointerup", ppEnd);
  ppCanvas.addEventListener("pointercancel", ppEnd);
  // Hapus: ketuk dua kali (supaya tidak terhapus tidak sengaja)
  $("pp-clear").onclick = () => {
    if (!pp.enabled) return;
    if (Date.now() - pp.clearAt > 2000) {
      pp.clearAt = Date.now();
      buzz(20);
      return toast("Tekan Hapus sekali lagi untuk menghapus", 2000);
    }
    pp.clearAt = 0;
    pp.pending = [];
    Paint.redraw(ppCtx, []);
    send({ t: "clear" });
    buzz([20, 30, 20]);
  };
  $("pp-done").onclick = () => {
    if (!pp.enabled) return;
    ppEnd();
    buzz(30);
    send({ t: "done" });
  };
  function renderPaint(phase, v) {
    // ronde baru atau HP baru tersambung: kanvas digambar ulang dari keadaan server
    if (pp.round !== v.round) {
      pp.round = v.round;
      pp.pending = [];
      Paint.redraw(ppCtx, v.art);
    }
    setEmo($("pp-emoji"), v.emoji);
    $("pp-word").textContent = v.word;
    pp.enabled = phase === "draw" && !v.done;
    const cover = $("pp-cover");
    cover.classList.toggle("hidden", pp.enabled);
    if (phase === "gallery") cover.innerHTML = `${emo("🖼")}<span>Lihat pamerannya di TV!</span>`;
    else if (v.done) cover.innerHTML = `${emo("✅")}<span>Bagus! Menunggu yang lain…</span>`;
    if (!pp.enabled) ppEnd();
    keepAwake();
    show("s-paint");
  }

  function renderThrow(phase, v, mine) {
    if (phase === "intro") {
      $("tr-ready").classList.toggle("hidden", v.ready);
      $("tr-waiting").classList.toggle("hidden", !v.ready);
      setAlin($("tr-alin"), v.ready ? "idle" : "crouch");
      return show("s-throw-ready");
    }
    setEmo($("tp-avatar"), mine.avatar);
    $("tp-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    $("tp-ball").style.setProperty("--c", mine.color);
    $("tp-hint").textContent = phase === "go" ? "Siap-siap… lihat TV!" : "Tarik ke atas, lalu lepas!";
    tpPad.classList.toggle("off", phase !== "play");
    keepAwake();
    show("s-throw-play");
  }

  // ---------- Tulis Huruf ----------
  // Tinta 0..1 di kanvas = 0..100 di panduan SVG (keduanya mengisi papan yang sama). Titik contoh di sepanjang tiap
  // goresan dianggap tertutup bila tinta lewat dalam jarak COVER_R; tulisan selesai bila tiap goresan >= DONE_AT tertutup.
  // Rapi = bagian tinta yang berada di dalam jalur (jarak <= NEAT_R).
  const WR = { COVER_R: 10, NEAT_R: 13, DONE_AT: 0.8 };
  const wrCanvas = /** @type {HTMLCanvasElement} */ ($("wrp-canvas"));
  const wrCtx = /** @type {CanvasRenderingContext2D} */ (wrCanvas.getContext("2d"));
  const wrp = {
    key: "", ch: "", color: "#9a6bff", enabled: false, drawing: false, fresh: false, sent: false, clearAt: 0, timer: 0,
    prev: /** @type {[number, number]} */ ([0, 0]), pending: /** @type {number[]} */ ([]),
    samples: /** @type {[number, number][][]} */ ([]), covered: /** @type {boolean[][]} */ ([]), inside: 0, total: 0,
  };
  function wrReset(ch, art) {
    wrp.ch = ch;
    wrp.samples = Letters.samples(ch);
    wrp.covered = wrp.samples.map((s) => s.map(() => false));
    wrp.inside = 0;
    wrp.total = 0;
    wrp.pending = [];
    wrp.sent = false;
    wrCtx.clearRect(0, 0, wrCanvas.width, wrCanvas.height);
    for (const st of art || []) {
      if (st.length >= 2) Letters.ink(wrCtx, wrp.color, st, null);
      for (let i = 0; i < st.length; i += 2) wrScore(st[i], st[i + 1]);
    }
  }
  /** Nilai satu titik tinta (0..1). */
  function wrScore(x, y) {
    const X = x * 100;
    const Y = y * 100;
    let best = Infinity;
    wrp.samples.forEach((pts, s) =>
      pts.forEach(([px, py], k) => {
        const d = Math.hypot(px - X, py - Y);
        if (d < best) best = d;
        if (d <= WR.COVER_R) wrp.covered[s][k] = true;
      }),
    );
    wrp.total++;
    if (best <= WR.NEAT_R) wrp.inside++;
  }
  function wrProgress() {
    const per = wrp.covered.map((c) => c.filter(Boolean).length / Math.max(1, c.length));
    const all = wrp.covered.flat();
    return { per, all: all.filter(Boolean).length / Math.max(1, all.length) };
  }
  function wrUpdate() {
    const { per, all } = wrProgress();
    $("wrp-fill").style.transform = `scaleX(${Math.min(1, all / WR.DONE_AT)})`;
    const now = per.findIndex((c) => c < WR.DONE_AT);
    document.querySelectorAll("#wrp-guide .lt-start").forEach((g, i) => {
      g.classList.toggle("ok", per[i] >= WR.DONE_AT);
      g.classList.toggle("now", i === now);
    });
    if (now === -1 && !wrp.sent && wrp.enabled) {
      wrp.sent = true;
      wrEnd();
      const acc = wrp.total ? wrp.inside / wrp.total : 0;
      send({ t: "done", acc: Math.round(acc * 100) / 100 });
    }
  }
  function wrFlush() {
    if (!wrp.pending.length) return;
    send({ t: "ink", n: wrp.fresh, p: wrp.pending });
    wrp.fresh = false;
    wrp.pending = [];
  }
  function wrPoint(e) {
    const r = wrCanvas.getBoundingClientRect();
    return [Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * 1000) / 1000, Math.round(clamp((e.clientY - r.top) / r.height, 0, 1) * 1000) / 1000];
  }
  wrCanvas.addEventListener("pointerdown", (e) => {
    if (!wrp.enabled) return;
    wrCanvas.setPointerCapture(e.pointerId);
    wrFlush();
    wrp.drawing = true;
    wrp.fresh = true;
    const pt = wrPoint(e);
    wrp.prev = Letters.ink(wrCtx, wrp.color, pt, null);
    wrp.pending.push(...pt);
    wrScore(pt[0], pt[1]);
    if (!wrp.timer) wrp.timer = setInterval(wrFlush, 50);
  });
  wrCanvas.addEventListener("pointermove", (e) => {
    if (!wrp.drawing) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      const pt = wrPoint(ev);
      if (Math.abs(pt[0] - wrp.prev[0]) + Math.abs(pt[1] - wrp.prev[1]) < 0.006) continue;
      // isi titik di antara supaya gerakan cepat tetap menutup jalur
      const steps = Math.ceil(Math.hypot(pt[0] - wrp.prev[0], pt[1] - wrp.prev[1]) / 0.03);
      for (let k = 1; k < steps; k++) wrScore(wrp.prev[0] + ((pt[0] - wrp.prev[0]) * k) / steps, wrp.prev[1] + ((pt[1] - wrp.prev[1]) * k) / steps);
      wrScore(pt[0], pt[1]);
      wrp.prev = Letters.ink(wrCtx, wrp.color, pt, wrp.prev);
      wrp.pending.push(...pt);
      if (wrp.pending.length >= 200) wrFlush();
    }
    wrUpdate();
  });
  function wrEnd() {
    if (!wrp.drawing) return;
    wrp.drawing = false;
    wrFlush();
    clearInterval(wrp.timer);
    wrp.timer = 0;
  }
  wrCanvas.addEventListener("pointerup", () => (wrEnd(), wrUpdate()));
  wrCanvas.addEventListener("pointercancel", () => (wrEnd(), wrUpdate()));
  $("wrp-clear").onclick = () => {
    if (!wrp.enabled) return;
    wrEnd();
    buzz([20, 30, 20]);
    send({ t: "clear" });
    wrReset(wrp.ch, []);
    wrUpdate();
  };
  function renderWrite(phase, v, mine) {
    wrp.color = mine?.color || wrp.color;
    const key = `${v.round}:${v.ch}`;
    if (wrp.key !== key) {
      wrp.key = key;
      $("wrp-guide").innerHTML = Letters.svg(v.ch);
      $("wrp-word").innerHTML = v.count
        ? `<span class="wrp-big">${escHtml(v.ch)}</span><span class="wrp-count">${Array.from({ length: v.count }, () => emo(v.item)).join("")}</span>`
        : `<span class="wrp-pic">${emo(v.emoji)}</span><span class="wrp-w"><b>${escHtml(v.word[0])}</b>${escHtml(v.word.slice(1))}</span>`;
      wrReset(v.ch, v.art);
    }
    wrp.enabled = phase === "write" && !v.done;
    if (v.done) wrp.sent = true;
    const cover = $("wrp-cover");
    cover.classList.toggle("hidden", wrp.enabled);
    if (v.done) cover.innerHTML = `${emo("⭐")}<span>${v.done.neat ? "Hebat, rapi sekali!" : "Hebat! Sudah selesai"}</span>`;
    else if (phase === "show") cover.innerHTML = `${emo("📺")}<span>Lihat tulisan semua di TV!</span>`;
    $("wrp-text").textContent = v.done ? "Lihat TV ya!" : "Mulai dari titik oranye, ikuti garis putus-putus";
    if (!wrp.enabled) wrEnd();
    wrUpdate();
    keepAwake();
    show("s-write");
  }

  // ---------- Puzzle Bersama ----------
  // Kepingan diseret ke kotak papan (atau ditekan, lalu kotaknya ditekan). Salah 2x pada kepingan yang sama: kotak
  // tujuannya berkedip sebagai bantuan.
  const pzp = {
    key: "", trayKey: "", sel: -1, wrong: /** @type {Record<number, number>} */ ({}),
    cells: /** @type {HTMLElement[]} */ ([]),
    drag: /** @type {{i: number, el: HTMLElement, x: number, y: number, clone: HTMLElement | null} | null} */ (null),
  };
  function renderPuzzle(phase, v) {
    show("s-puzzle");
    const board = $("pzp-board");
    const key = `${v.round}:${v.scene}:${v.cols}x${v.rows}`;
    if (pzp.key !== key) {
      pzp.key = key;
      pzp.trayKey = "";
      pzp.sel = -1;
      pzp.wrong = {};
      board.style.setProperty("--cols", v.cols);
      board.style.setProperty("--rows", v.rows);
      pzp.cells = v.placed.map((_, i) => {
        const c = document.createElement("div");
        c.className = "pzp-cell";
        c.dataset.i = String(i);
        c.onclick = () => pzp.sel >= 0 && !c.classList.contains("on") && placePiece(pzp.sel, i);
        return c;
      });
      board.replaceChildren(...pzp.cells);
    }
    v.placed.forEach((on, i) => {
      const c = pzp.cells[i];
      if (on && !c.classList.contains("on")) {
        c.classList.add("on");
        c.innerHTML = Puzzle.piece(v.scene, v.cols, v.rows, i);
      }
      c.classList.toggle("hint", !on && phase === "build" && (pzp.wrong[i] ?? 0) >= 2 && v.mine.includes(i));
    });
    board.classList.toggle("done", phase === "done");
    const text = $("pzp-text");
    if (phase === "done") text.innerHTML = `${emo("🎉")} Gambarnya jadi! Lihat TV`;
    else if (!v.mine.length) text.innerHTML = `${emo("✅")} Kepinganmu sudah terpasang semua! Bantu lihat TV ya`;
    else text.innerHTML = `${emo("🧩")} Seret kepinganmu ke tempatnya. Lihat bayangannya di TV!`;
    // baki tidak diganti selama ada kepingan yang sedang diseret
    if (pzp.drag) return;
    const tray = $("pzp-tray");
    const mine = phase === "build" ? v.mine : [];
    const tk = `${key}:${mine.join()}`;
    if (tk !== pzp.trayKey) {
      pzp.trayKey = tk;
      if (!mine.includes(pzp.sel)) pzp.sel = -1;
      tray.style.setProperty("--tc", String(mine.length <= 1 ? 1 : mine.length <= 4 ? 2 : mine.length <= 9 ? 3 : 4));
      tray.replaceChildren(
        ...mine.map((i) => {
          const d = document.createElement("div");
          d.className = "pzp-piece";
          d.dataset.i = String(i);
          d.style.aspectRatio = `${4 * v.rows} / ${3 * v.cols}`;
          d.innerHTML = Puzzle.piece(v.scene, v.cols, v.rows, i);
          return d;
        }),
      );
    }
    tray.querySelectorAll(".pzp-piece").forEach((d) => d.classList.toggle("sel", Number(/** @type {HTMLElement} */ (d).dataset.i) === pzp.sel));
    board.classList.toggle("choosing", pzp.sel >= 0);
  }
  function placePiece(i, cell) {
    send({ t: "place", piece: i, cell });
    pzp.sel = -1;
    $("pzp-board").classList.remove("choosing");
    const el = $("pzp-tray").querySelector(`[data-i="${i}"]`);
    if (el) el.classList.add("sent");
  }
  function puzzleWrong(i) {
    pzp.wrong[i] = (pzp.wrong[i] ?? 0) + 1;
    const el = $("pzp-tray").querySelector(`[data-i="${i}"]`);
    if (el) {
      el.classList.remove("sent", "shake");
      el.offsetWidth;
      el.classList.add("shake");
    }
    if (state) render();
  }
  {
    const tray = $("pzp-tray");
    tray.addEventListener("pointerdown", (e) => {
      const el = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest(".pzp-piece"));
      if (!el || el.classList.contains("sent") || pzp.drag) return;
      e.preventDefault();
      pzp.drag = { i: Number(el.dataset.i), el, x: e.clientX, y: e.clientY, clone: null };
    });
    window.addEventListener("pointermove", (e) => {
      const d = pzp.drag;
      if (!d) return;
      if (!d.clone && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) {
        const r = d.el.getBoundingClientRect();
        const c = /** @type {HTMLElement} */ (d.el.cloneNode(true));
        c.classList.add("pzp-float");
        c.style.width = `${r.width * 1.15}px`;
        c.style.height = `${r.height * 1.15}px`;
        document.body.append(c);
        d.clone = c;
        d.el.classList.add("lifted");
        $("pzp-board").classList.add("choosing");
        buzz(15);
      }
      if (d.clone) {
        d.clone.style.left = `${e.clientX}px`;
        d.clone.style.top = `${e.clientY}px`;
        pzp.cells.forEach((c) => c.classList.remove("over"));
        const over = /** @type {HTMLElement | null} */ (document.elementFromPoint(e.clientX, e.clientY)?.closest(".pzp-cell") ?? null);
        if (over && !over.classList.contains("on")) over.classList.add("over");
      }
    });
    const end = (e) => {
      const d = pzp.drag;
      if (!d) return;
      pzp.drag = null;
      pzp.cells.forEach((c) => c.classList.remove("over"));
      if (d.clone) {
        d.clone.remove();
        d.el.classList.remove("lifted");
        const cell = /** @type {HTMLElement | null} */ (document.elementFromPoint(e.clientX, e.clientY)?.closest(".pzp-cell") ?? null);
        if (cell && !cell.classList.contains("on") && e.type === "pointerup") placePiece(d.i, Number(cell.dataset.i));
        else $("pzp-board").classList.remove("choosing");
      } else if (e.type === "pointerup") {
        // ketuk: pilih kepingan, lalu ketuk kotaknya
        pzp.sel = pzp.sel === d.i ? -1 : d.i;
        buzz(15);
      }
      if (state) render();
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  // ---------- tampilan ----------
  let lastKey = "";
  function render() {
    const { phase, players, view } = state;
    const mine = players.find((p) => p.pid === pid) || me;
    if (state.gameId === "tangkap-buah" && ["intro", "go", "play"].includes(phase)) return renderFruit(phase, view, mine);
    if (state.gameId === "balap-putri" && ["intro", "go", "play"].includes(phase)) return renderRace(phase, view, mine);
    if (state.gameId === "lempar-bola" && ["intro", "go", "play"].includes(phase)) return renderThrow(phase, view, mine);
    if (state.gameId === "tiup-gelembung" && ["intro", "go", "play"].includes(phase)) return renderBlow(phase, view, mine);
    if (state.gameId === "kebun-alin" && ["intro", "go", "play"].includes(phase)) return renderGarden(phase, view, mine);
    if (state.gameId === "joget-alin" && ["intro", "go", "play"].includes(phase)) return renderDance(phase, view, mine);
    if (state.gameId === "patung-joget" && ["intro", "go", "dance", "freeze", "result"].includes(phase)) return renderStatue(phase, view, mine);
    if (state.gameId === "puzzle-bersama" && (phase === "build" || phase === "done")) return renderPuzzle(phase, view);
    if (state.gameId === "tulis-huruf" && (phase === "write" || phase === "show")) return renderWrite(phase, view, mine);
    wrEnd();
    stopStatue();
    renderStatue.asked = false;
    stopBlow();
    stopGarden();
    renderGarden.asked = false;
    renderBlow.asked = false;
    if (phase !== "go" && phase !== "play") stopMotion();
    if (phase === "lobby") {
      setEmo($("me-avatar"), mine.avatar);
      $("me-name").textContent = mine.name;
      $("lobby-text").textContent = players.length > 1 ? `${players.length} pemain siap. Lihat TV ya!` : "Sudah masuk! Ajak yang lain pindai TV";
      show("s-lobby");
    } else if (phase === "intro") show("s-intro");
    else if (phase === "question") renderQuestion(view);
    else if (phase === "reveal") renderReveal(view);
    else if (phase === "cards") renderCards(view, players);
    else if (phase === "draw" || phase === "gallery") renderPaint(phase, view);
    else if (phase === "end") renderEnd(players, mine);
  }

  function renderQuestion(v) {
    const prompts = {
      dengar: `${emo("🔊")} Dengar suaranya, tekan hewannya!`,
      hitung: `${emo("🧮")} Hitung di TV, berapa jumlahnya?`,
      huruf: `${emo("🔤")} Huruf depannya apa?`,
      anomali: `${emo("🔍")} Cari yang beda di TV, tekan kotak yang warnanya sama!`,
    };
    $("q-prompt").innerHTML = prompts[v.kind] ?? `${emo("👀")} Tekan hewan yang sama!`;
    const key = `${state.phase}:${v.choices.map((c) => c.id).join()}`;
    const box = $("choices");
    box.className = v.kind === "anomali" ? "choices anom" : "choices";
    box.style.setProperty("--cols", String(v.cols || 2));
    if (key !== lastKey) {
      lastKey = key;
      box.replaceChildren(
        ...v.choices.map((c) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = c.color ? "tile" : c.label ? `label ${v.kind}` : "emoji";
          b.dataset.id = c.id;
          if (c.color) b.style.setProperty("--c", c.color);
          else if (c.label) {
            // angka diberi titik kecil sebanyak angkanya supaya anak bisa menghitung
            const n = Number(c.label);
            const dots = v.kind === "hitung" && n > 0 ? `<span class="dots">${"●".repeat(n)}</span>` : "";
            b.innerHTML = `<span class="lbl">${escHtml(c.label)}</span>${dots}`;
          } else b.innerHTML = emo(c.emoji);
          b.onclick = () => {
            if (box.classList.contains("locked")) return;
            buzz(25);
            box.classList.add("locked");
            b.classList.add("mine");
            send({ t: "answer", choice: c.id });
          };
          return b;
        }),
      );
    }
    box.classList.toggle("locked", !!v.answered);
    box.querySelectorAll("button").forEach((b) => b.classList.toggle("mine", b.dataset.id === v.answered));
    show("s-question");
  }

  function renderReveal(v) {
    lastKey = "";
    const icon = $("r-icon");
    icon.classList.add("hidden");
    if (renderReveal.last !== state.view) {
      const happy = ["jempol", "tepuk-anim", "tertawa"];
      setAlin($("r-alin"), v.ok ? happy[Math.floor(Math.random() * happy.length)] : v.mine ? "kaget-anim" : "bingung");
    }
    if (v.ok) {
      setEmo(icon, "⭐");
      icon.className = "r-icon emoji hidden";
      $("r-text").textContent = "Pintar! Benar!";
      if (v.target.emoji) setEmo($("r-answer"), v.target.emoji, v.target.name);
      else $("r-answer").textContent = v.target.name;
      if (renderReveal.last !== state.view) buzz([40, 60, 40]);
    } else {
      setEmo(icon, v.mine ? "🙈" : "⏰");
      icon.className = "r-icon emoji bad hidden";
      $("r-text").textContent = v.mine ? "Hampir!" : "Waktunya habis";
      $("r-answer").innerHTML = `Jawabannya ${v.target.emoji ? emo(v.target.emoji) : ""} ${escHtml(v.target.name)}`;
    }
    // Tebak Anomali: gambar jawaban ditampilkan dengan bedanya (terbalik, miring, warna lain, ...)
    const pic = $("r-answer").querySelector("img");
    if (pic && v.target.style) pic.style.cssText = v.target.style;
    renderReveal.last = state.view;
    show("s-reveal");
  }
  renderReveal.last = undefined; // tampilan terakhir yang digambar

  function renderEnd(players, mine) {
    const sorted = [...players].sort((a, b) => b.stars - a.stars);
    const top = sorted[0] ? sorted[0].stars : 0;
    setEmo($("e-avatar"), mine.avatar);
    $("e-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    setAlin($("e-alin"), mine.stars === top && top > 0 ? "sorak-anim" : "hati");
    $("e-text").innerHTML = mine.stars === top && top > 0 ? `Bintangmu paling banyak! ${emo("👑")}` : "Hebat! Main lagi yuk!";
    show("s-end");
  }

  alinPreload(["jempol", "tepuk-anim", "tertawa", "kaget-anim", "bingung", "idle", "sorak-anim", "hati", "crouch", "kaca-pembesar"]);
  connect();
})();
