// Stik HP: masuk ruang (kode QR ?r=KODE), pilih hewan & nama, lalu tekan jawaban. Sambung ulang otomatis.
(() => {
  const $ = (id) => document.getElementById(id);
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const NAMES = ["Alin", "Ayah", "Bunda", "Kakak", "Kakek", "Nenek"];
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
  const buzz = (p) => navigator.vibrate && navigator.vibrate(p);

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
    if (e.t === "correct") buzz([30, 40, 30]);
    else if (e.t === "wrong") buzz(120);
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
    pick.name = e.target.value.trim();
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
  $("start-go").onclick = () => {
    buzz(30);
    send({ t: "start" });
  };
  $("again-go").onclick = () => {
    buzz(30);
    send({ t: "start" });
  };
  $("lobby-go").onclick = () => send({ t: "lobby" });

  // ---------- tampilan ----------
  let lastKey = "";
  function render() {
    const { phase, players, view } = state;
    const mine = players.find((p) => p.pid === pid) || me;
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
    $("q-prompt").innerHTML = v.kind === "dengar" ? `${emo("🔊")} Dengar suaranya, tekan hewannya!` : `${emo("👀")} Tekan hewan yang sama!`;
    const key = `${state.phase}:${v.choices.map((c) => c.id).join()}`;
    const box = $("choices");
    if (key !== lastKey) {
      lastKey = key;
      box.replaceChildren(
        ...v.choices.map((c) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "emoji";
          b.dataset.id = c.id;
          b.innerHTML = emo(c.emoji);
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
    if (v.ok) {
      setEmo(icon, "⭐");
      icon.className = "r-icon emoji";
      $("r-text").textContent = "Pintar! Benar!";
      setEmo($("r-answer"), v.target.emoji, v.target.name);
      if (renderReveal.last !== state.view) buzz([40, 60, 40]);
    } else {
      setEmo(icon, v.mine ? "🙈" : "⏰");
      icon.className = "r-icon emoji bad";
      $("r-text").textContent = v.mine ? "Hampir!" : "Waktunya habis";
      $("r-answer").innerHTML = `Jawabannya ${emo(v.target.emoji)} ${escHtml(v.target.name)}`;
    }
    renderReveal.last = state.view;
    show("s-reveal");
  }

  function renderEnd(players, mine) {
    const sorted = [...players].sort((a, b) => b.stars - a.stars);
    const top = sorted[0] ? sorted[0].stars : 0;
    setEmo($("e-avatar"), mine.avatar);
    $("e-stars").innerHTML = `${emo("⭐")} ${mine.stars}`;
    $("e-text").innerHTML = mine.stars === top && top > 0 ? `Bintangmu paling banyak! ${emo("👑")}` : "Hebat! Main lagi yuk!";
    show("s-end");
  }

  connect();
})();
