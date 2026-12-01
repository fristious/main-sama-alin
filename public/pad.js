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
    else if (e.t === "wrong") (buzz(120), sfx("salah", 0.7));
    else if (e.t === "magic") buzz([20, 30, 20, 30, 60]);
    else if (e.t === "finished") (buzz([60, 60, 120]), sfx("benar"));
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

  // ---------- tampilan ----------
  let lastKey = "";
  function render() {
    const { phase, players, view } = state;
    const mine = players.find((p) => p.pid === pid) || me;
    if (state.gameId === "tangkap-buah" && ["intro", "go", "play"].includes(phase)) return renderFruit(phase, view, mine);
    if (state.gameId === "balap-putri" && ["intro", "go", "play"].includes(phase)) return renderRace(phase, view, mine);
    if (phase !== "go" && phase !== "play") stopMotion();
    if (phase === "lobby") {
      setEmo($("me-avatar"), mine.avatar);
      $("me-name").textContent = mine.name;
      $("lobby-text").textContent = players.length > 1 ? `${players.length} pemain siap. Lihat TV ya!` : "Sudah masuk! Ajak yang lain pindai TV";
      show("s-lobby");
    } else if (phase === "intro") show("s-intro");
    else if (phase === "question") renderQuestion(view);
    else if (phase === "reveal") renderReveal(view);
    else if (phase === "end") renderEnd(players, mine);
  }

  function renderQuestion(v) {
    const prompts = {
      dengar: `${emo("🔊")} Dengar suaranya, tekan hewannya!`,
      hitung: `${emo("🧮")} Hitung di TV, berapa jumlahnya?`,
      huruf: `${emo("🔤")} Huruf depannya apa?`,
    };
    $("q-prompt").innerHTML = prompts[v.kind] ?? `${emo("👀")} Tekan hewan yang sama!`;
    const key = `${state.phase}:${v.choices.map((c) => c.id).join()}`;
    const box = $("choices");
    if (key !== lastKey) {
      lastKey = key;
      box.replaceChildren(
        ...v.choices.map((c) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = c.label ? `label ${v.kind}` : "emoji";
          b.dataset.id = c.id;
          if (c.label) {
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
      const happy = ["jempol", "senang", "tertawa"];
      setAlin($("r-alin"), v.ok ? happy[Math.floor(Math.random() * happy.length)] : v.mine ? "kaget-lucu" : "bingung");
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
    renderReveal.last = state.view;
    show("s-reveal");
  }
  renderReveal.last = undefined; // tampilan terakhir yang digambar

  function renderEnd(players, mine) {
    const sorted = [...players].sort((a, b) => b.stars - a.stars);
    const top = sorted[0] ? sorted[0].stars : 0;
    setEmo($("e-avatar"), mine.avatar);
    $("e-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    setAlin($("e-alin"), mine.stars === top && top > 0 ? "sorak" : "hati");
    $("e-text").innerHTML = mine.stars === top && top > 0 ? `Bintangmu paling banyak! ${emo("👑")}` : "Hebat! Main lagi yuk!";
    show("s-end");
  }

  alinPreload(["jempol", "senang", "tertawa", "kaget-lucu", "bingung", "idle", "sorak", "hati", "crouch", "kaca-pembesar"]);
  connect();
})();
