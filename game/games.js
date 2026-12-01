// Daftar game. Tiap game: kelas dengan static info, constructor(room), init() (mulai), onPad(player, msg), onTv?(msg),
// tvView(), padView(player), stop().
// Ramah anak: tanpa membaca (gambar besar), waktu longgar, tidak ada nilai minus, semua yang benar dapat bintang.

const ANIMALS = [
  { id: "kucing", emoji: "🐱", name: "Kucing", sounds: ["kucing-1", "kucing-2"] },
  { id: "ayam", emoji: "🐔", name: "Ayam", sounds: ["ayam-petok", "ayam-kokok"] },
  { id: "katak", emoji: "🐸", name: "Katak", sounds: ["katak"] },
  { id: "burung", emoji: "🐦", name: "Burung", sounds: ["gereja-1", "perkutut"] },
  { id: "anjing", emoji: "🐶", name: "Anjing" },
  { id: "sapi", emoji: "🐮", name: "Sapi" },
  { id: "kambing", emoji: "🐐", name: "Kambing" },
  { id: "bebek", emoji: "🦆", name: "Bebek" },
  { id: "ikan", emoji: "🐟", name: "Ikan" },
  { id: "gajah", emoji: "🐘", name: "Gajah" },
  { id: "singa", emoji: "🦁", name: "Singa" },
  { id: "monyet", emoji: "🐵", name: "Monyet" },
  { id: "kelinci", emoji: "🐰", name: "Kelinci" },
  { id: "kuda", emoji: "🐴", name: "Kuda" },
  { id: "kupu", emoji: "🦋", name: "Kupu-kupu" },
  { id: "kura", emoji: "🐢", name: "Kura-kura" },
];

const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
/**
 * Konstanta statis kelas game ini (info, ROUNDS, ASK_MS, ...); subkelas boleh menimpanya.
 * @param {object} game
 * @returns {GameClass}
 */
const cfg = (game) => /** @type {GameClass} */ (game.constructor);

class TebakHewan {
  static info = { id: "tebak-hewan", title: "Tebak Hewan", emoji: "🐾", desc: "Lihat atau dengar hewannya, tekan gambar yang sama!" };
  static ROUNDS = 8;
  static ASK_MS = 12000;
  static REVEAL_MS = 4500;
  static INTRO_MS = 4000;

  constructor(room) {
    this.room = room;
    this.timers = [];
    // 5 ronde "lihat" + 3 ronde "dengar" (hanya hewan yang punya rekaman suara), diacak
    const soundy = ANIMALS.filter((a) => a.sounds);
    const kinds = shuffle([..."LLLLLDDD"]);
    let last = null;
    /** @type {Round[]} */
    this.rounds = kinds.map((k) => {
      let target;
      do target = k === "D" ? pick(soundy) : pick(ANIMALS);
      while (target === last);
      last = target;
      const others = shuffle(ANIMALS.filter((a) => a !== target && (k !== "D" || !a.sounds))).slice(0, 3);
      return { kind: k === "D" ? "dengar" : "lihat", target, choices: shuffle([target, ...others]), sound: target.sounds ? pick(target.sounds) : null };
    });
    this.i = -1;
    this.answers = new Map(); // pid -> {choice, ms}
  }

  /** Dipanggil ruang setelah game ini tercatat sebagai game aktif (supaya siaran pertama sudah membawa tampilannya). */
  init() {
    this.room.phase = "intro";
    this.room.broadcast();
    this.later(cfg(this).INTRO_MS, () => this.next());
  }

  later(ms, fn) {
    this.timers.push(setTimeout(fn, ms));
  }

  stop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  get round() {
    return this.rounds[this.i];
  }

  next() {
    this.i++;
    if (this.i >= this.rounds.length) return this.finish();
    this.answers = new Map();
    this.askedAt = Date.now();
    this.room.phase = "question";
    this.room.broadcast();
    this.room.tvEvent({ t: "play", sound: this.round.kind === "dengar" || Math.random() < 0.5 ? this.round.sound : null, kind: this.round.kind });
    this.deadline = setTimeout(() => this.reveal(), cfg(this).ASK_MS);
    this.timers.push(this.deadline);
  }

  onPad(p, m) {
    if (m.t !== "answer" || this.room.phase !== "question" || this.answers.has(p.pid)) return;
    const choice = this.round.choices.find((c) => c.id === m.choice);
    if (!choice) return;
    const ok = choice === this.round.target;
    this.answers.set(p.pid, { choice: choice.id, ms: Date.now() - this.askedAt, ok });
    this.room.padEvent(p, { t: ok ? "correct" : "wrong" });
    this.room.tvEvent({ t: "answered", pid: p.pid });
    this.room.broadcast();
    // Semua pemain yang tersambung sudah menjawab -> langsung buka jawaban
    if (this.room.onlinePlayers().every((pl) => this.answers.has(pl.pid))) {
      clearTimeout(this.deadline);
      this.later(600, () => this.reveal());
    }
  }

  reveal() {
    if (this.room.phase !== "question") return;
    const correct = [...this.answers.entries()].filter(([, a]) => a.ok).sort((a, b) => a[1].ms - b[1].ms);
    for (const [pid] of correct) {
      const p = this.room.players.get(pid);
      if (p) p.stars++;
    }
    this.fastest = correct[0]?.[0] ?? null;
    this.room.phase = "reveal";
    this.room.broadcast();
    this.room.tvEvent({ t: "reveal", sound: this.round.sound, correct: correct.length });
    this.later(cfg(this).REVEAL_MS, () => this.next());
  }

  finish() {
    this.room.phase = "end";
    this.room.broadcast();
    this.room.tvEvent({ t: "end" });
  }

  tvView() {
    const r = this.round;
    const base = { game: cfg(this).info, round: this.i + 1, rounds: this.rounds.length };
    if (this.room.phase === "intro") return base;
    if (this.room.phase === "end") return base;
    const answered = [...this.answers.keys()];
    /** @type {Record<string, unknown>} */
    const view = { ...base, kind: r.kind, emoji: r.target.emoji, name: r.target.name, sound: r.sound, askMs: cfg(this).ASK_MS, answered };
    if (this.room.phase === "reveal") {
      view.results = Object.fromEntries([...this.answers.entries()].map(([pid, a]) => [pid, a.ok]));
      view.fastest = this.fastest;
    }
    return view;
  }

  /** @returns {object | null} */
  padView(p) {
    const r = this.round;
    if (this.room.phase === "question") {
      return { kind: r.kind, choices: r.choices.map((c) => ({ id: c.id, emoji: c.emoji })), answered: this.answers.get(p.pid)?.choice ?? null, askMs: cfg(this).ASK_MS };
    }
    if (this.room.phase === "reveal") {
      const a = this.answers.get(p.pid);
      return { target: { id: r.target.id, emoji: r.target.emoji, name: r.target.name }, mine: a?.choice ?? null, ok: a?.ok ?? false };
    }
    return null;
  }
}

/** @type {Record<string, GameClass>} */
export const GAMES = { [TebakHewan.info.id]: TebakHewan };

// ---------------------------------------------------------------------------------------------
// Tangkap Buah: buah berjatuhan di TV (Phaser), tiap pemain menggerakkan keranjang dengan memiringkan HP
// (sensor gerak) atau menggeser jari. TV yang menjalankan simulasi dan melapor tangkapan; server mengatur
// fase (siap -> hitung mundur -> main 60 detik -> selesai) dan menjumlah bintang.
class TangkapBuah {
  static info = { id: "tangkap-buah", title: "Tangkap Buah", emoji: "🍎", desc: "Miringkan HP untuk menangkap buah yang jatuh!" };
  static READY_MS = 30000; // batas menunggu semua pemain menekan Siap
  static GO_MS = 4300; // sepanjang rekaman Alin "Siap? Satu, dua, tiga… Ayo!" (tv.js COUNT_AT)
  static PLAY_MS = 60000;

  constructor(room) {
    this.room = room;
    this.timers = [];
    this.ready = new Set();
    this.lastMove = new Map();
    this.pendingBroadcast = null;
  }

  init() {
    this.room.phase = "intro";
    this.room.broadcast();
    this.later(cfg(this).READY_MS, () => this.go());
  }

  later(ms, fn) {
    this.timers.push(setTimeout(fn, ms));
  }

  stop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    clearTimeout(this.pendingBroadcast);
  }

  go() {
    if (this.room.phase !== "intro") return;
    // Arena di TV belum siap (Phaser masih diunduh): mulai otomatis begitu TV melapor siap
    if (!this.arenaReady) {
      this.goWhenReady = true;
      return;
    }
    this.room.phase = "go";
    this.room.broadcast();
    this.later(cfg(this).GO_MS, () => this.play());
  }

  play() {
    this.room.phase = "play";
    this.endsAt = Date.now() + cfg(this).PLAY_MS;
    this.room.broadcast();
    this.later(cfg(this).PLAY_MS, () => this.finish());
  }

  finish() {
    this.room.phase = "end";
    this.room.broadcast();
    this.room.tvEvent({ t: "end" });
  }

  onPad(p, m) {
    if (m.t === "ready" && this.room.phase === "intro") {
      this.ready.add(p.pid);
      this.room.broadcast();
      if (this.room.onlinePlayers().every((pl) => this.ready.has(pl.pid))) this.later(400, () => this.go());
    } else if (m.t === "move") {
      // Kemiringan -1..1 diteruskan langsung ke TV (maks ±40x per detik per pemain)
      const now = Date.now();
      if (now - (this.lastMove.get(p.pid) ?? 0) < 25) return;
      this.lastMove.set(p.pid, now);
      const x = Math.max(-1, Math.min(1, Number(m.x) || 0));
      this.room.sendTv({ t: "input", pid: p.pid, x });
    }
  }

  onTv(m) {
    if (m.t === "arena") {
      this.arenaReady = true;
      this.room.broadcast();
      if (this.goWhenReady) this.go();
      return;
    }
    if (m.t !== "catch" || this.room.phase !== "play") return;
    const p = this.room.players.get(m.pid);
    const pts = m.pts === 3 ? 3 : 1;
    if (!p) return;
    p.stars += pts;
    this.room.padEvent(p, { t: "caught", pts });
    // Skor tampil di HP, tapi jangan siarkan keadaan untuk setiap buah: kumpulkan per 400 ms
    if (!this.pendingBroadcast) {
      this.pendingBroadcast = setTimeout(() => {
        this.pendingBroadcast = null;
        this.room.broadcast();
      }, 400);
    }
  }

  tvView() {
    return {
      game: cfg(this).info,
      ready: [...this.ready],
      arenaReady: !!this.arenaReady,
      playMs: cfg(this).PLAY_MS,
      goMs: cfg(this).GO_MS,
      endsIn: this.room.phase === "play" ? Math.max(0, this.endsAt - Date.now()) : null,
    };
  }

  /** @returns {object | null} */
  padView(p) {
    return { ready: this.ready.has(p.pid), endsIn: this.room.phase === "play" ? Math.max(0, this.endsAt - Date.now()) : null };
  }
}

GAMES[TangkapBuah.info.id] = TangkapBuah;

// ---------------------------------------------------------------------------------------------
// Balap Putri: kereta kencana tiap pemain melaju sendiri di jalan pelangi menuju istana (Phaser di TV).
// HP dipegang mendatar seperti setir (miring = belok; atau geser jari). Tombol sihir: kereta melesat dan
// bintang bertebaran di depan semua pemain. Alur sama dengan Tangkap Buah (siap -> hitung mundur -> main -> selesai);
// TV yang menjalankan balapan dan melapor bintang ("catch"), sampai istana ("finished") dan semua sudah sampai ("race-done").
class BalapPutri extends TangkapBuah {
  static info = { id: "balap-putri", title: "Balap Putri", emoji: "👸", desc: "Setir kereta kencana ke istana, pegang HP mendatar!" };
  static PLAY_MS = 100000; // batas aman; biasanya selesai saat semua sampai istana (±65 dtk)
  static MAGIC_MS = 15000; // jeda tombol sihir
  static PLACE_BONUS = [3, 2]; // bintang tambahan juara 1 dan 2; yang lain tetap dapat 1

  constructor(room) {
    super(room);
    this.magicAt = new Map(); // pid -> waktu sihir terakhir
    this.places = new Map(); // pid -> urutan sampai
  }

  onPad(p, m) {
    if (m.t !== "magic") return super.onPad(p, m);
    if (this.room.phase !== "play") return;
    const now = Date.now();
    if (now - (this.magicAt.get(p.pid) ?? -Infinity) < BalapPutri.MAGIC_MS) return;
    this.magicAt.set(p.pid, now);
    this.room.sendTv({ t: "magic", pid: p.pid });
    this.room.padEvent(p, { t: "magic" });
    this.room.broadcast();
  }

  onTv(m) {
    if (m.t === "finished" && this.room.phase === "play") {
      const p = this.room.players.get(m.pid);
      if (!p || this.places.has(p.pid)) return;
      const place = this.places.size + 1;
      this.places.set(p.pid, place);
      const bonus = BalapPutri.PLACE_BONUS[place - 1] ?? 1;
      p.stars += bonus;
      this.room.padEvent(p, { t: "finished", place, bonus });
      this.room.broadcast();
      return;
    }
    if (m.t === "race-done" && this.room.phase === "play") {
      this.stop(); // batalkan batas waktu
      this.finish();
      return;
    }
    super.onTv(m);
  }

  tvView() {
    return { ...super.tvView(), places: Object.fromEntries(this.places) };
  }

  /** @returns {object | null} */
  padView(p) {
    const last = this.magicAt.get(p.pid);
    return {
      ...super.padView(p),
      magicIn: last == null ? 0 : Math.max(0, BalapPutri.MAGIC_MS - (Date.now() - last)),
      magicMs: BalapPutri.MAGIC_MS,
      place: this.places.get(p.pid) ?? null,
    };
  }
}

GAMES[BalapPutri.info.id] = BalapPutri;

// ---------------------------------------------------------------------------------------------
// Kuis Pintar: penjumlahan sederhana (hasil maksimal 10, digambar sebagai benda yang bisa dihitung) dan
// tebak huruf awal sebuah gambar (mis. 🍎 _PEL -> A). Pilihan jawaban (angka/huruf) di HP. Alur sama dengan Tebak Hewan.
const COUNTABLES = ["🍎", "⭐", "🍓", "🐥", "🎈", "🍌", "🐟", "🌸", "🍪", "🚗"];
const WORDS = [
  ["Apel", "🍎"], ["Anggur", "🍇"], ["Ayam", "🐔"], ["Bola", "⚽"], ["Bebek", "🦆"], ["Bunga", "🌸"], ["Bulan", "🌙"],
  ["Bintang", "⭐"], ["Domba", "🐑"], ["Gajah", "🐘"], ["Ikan", "🐟"], ["Jeruk", "🍊"], ["Jam", "⏰"], ["Kucing", "🐱"],
  ["Kuda", "🐴"], ["Kue", "🍰"], ["Kunci", "🔑"], ["Kapal", "🚢"], ["Lebah", "🐝"], ["Mobil", "🚗"], ["Matahari", "☀️"],
  ["Nanas", "🍍"], ["Pisang", "🍌"], ["Payung", "☂️"], ["Rumah", "🏠"], ["Roti", "🍞"], ["Sapi", "🐮"], ["Susu", "🥛"],
  ["Semangka", "🍉"], ["Topi", "🧢"], ["Telur", "🥚"], ["Tomat", "🍅"], ["Ular", "🐍"], ["Wortel", "🥕"],
];
const LETTERS = [..."ABDGIJKLMNPRSTUW"];

class KuisPintar extends TebakHewan {
  static info = { id: "kuis-pintar", title: "Kuis Pintar", emoji: "🧮", desc: "Berhitung dan tebak huruf, jawab di HP!" };
  static ROUNDS = 8;
  static ASK_MS = 15000; // anak kecil butuh waktu menghitung
  static REVEAL_MS = 5000;
  static INTRO_MS = 4000;

  constructor(room) {
    super(room);
    // 4 soal hitung + 4 soal huruf, diacak; tidak ada soal/kata yang terulang
    const kinds = shuffle([..."HHHHAAAA"]);
    const usedSums = new Set();
    const words = shuffle(WORDS);
    this.rounds = kinds.map((k) => (k === "H" ? this.makeSum(usedSums) : this.makeLetter(words.pop())));
  }

  makeSum(used) {
    let a, b;
    do {
      a = 1 + Math.floor(Math.random() * 6);
      b = 1 + Math.floor(Math.random() * 5);
    } while (a + b > 10 || used.has(`${a}+${b}`));
    used.add(`${a}+${b}`);
    const ans = a + b;
    const opts = new Set([ans]);
    // pengecoh dekat jawaban (selisih 1-3), tetap 1..10
    while (opts.size < 4) {
      const d = ans + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 3));
      if (d >= 1 && d <= 10) opts.add(d);
    }
    const target = { id: String(ans), label: String(ans) };
    const choices = shuffle([...opts]).map((n) => (n === ans ? target : { id: String(n), label: String(n) }));
    return { kind: "hitung", a, b, item: pick(COUNTABLES), target, choices, sound: null };
  }

  makeLetter([word, emoji]) {
    const L = word[0].toUpperCase();
    const others = shuffle(LETTERS.filter((x) => x !== L)).slice(0, 3);
    const target = { id: L, label: L };
    const choices = shuffle([target, ...others.map((x) => ({ id: x, label: x }))]);
    return { kind: "huruf", word, emoji, target, choices, sound: null };
  }

  tvView() {
    const r = this.round;
    const base = { game: KuisPintar.info, round: this.i + 1, rounds: this.rounds.length };
    if (this.room.phase === "intro" || this.room.phase === "end" || !r) return base;
    /** @type {Record<string, unknown>} */
    const view = { ...base, kind: r.kind, askMs: KuisPintar.ASK_MS, answered: [...this.answers.keys()] };
    if (r.kind === "hitung") Object.assign(view, { a: r.a, b: r.b, item: r.item });
    else Object.assign(view, { emoji: r.emoji, rest: r.word.slice(1).toUpperCase() });
    if (this.room.phase === "reveal") {
      view.answer = r.target.label;
      if (r.kind === "huruf") view.word = r.word;
      view.results = Object.fromEntries([...this.answers.entries()].map(([pid, a]) => [pid, a.ok]));
      view.fastest = this.fastest;
    }
    return view;
  }

  /** @returns {object | null} */
  padView(p) {
    const r = this.round;
    if (this.room.phase === "question") {
      return { kind: r.kind, choices: r.choices.map((c) => ({ id: c.id, label: c.label })), answered: this.answers.get(p.pid)?.choice ?? null, askMs: KuisPintar.ASK_MS };
    }
    if (this.room.phase === "reveal") {
      const a = this.answers.get(p.pid);
      const name = r.kind === "hitung" ? `${r.a} + ${r.b} = ${r.target.label}` : `${r.target.label} untuk ${r.word}`;
      return { kind: r.kind, target: { id: r.target.id, label: r.target.label, emoji: r.kind === "huruf" ? r.emoji : null, name }, mine: a?.choice ?? null, ok: a?.ok ?? false };
    }
    return null;
  }
}

GAMES[KuisPintar.info.id] = KuisPintar;
