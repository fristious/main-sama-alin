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
    const pts = [1, 2, 3].includes(m.pts) ? m.pts : 1;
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

// ---------------------------------------------------------------------------------------------
// Lempar Bola: tiap pemain melempar bola ke ember berisi hewan di lapangan pseudo-3D (Phaser di TV). Di HP: tarik jari ke
// atas dari bola lalu lepas (arah = ke mana jari ditarik, kekuatan = seberapa jauh). TV menerbangkan bola, membantu
// membidik, dan melapor kena ("catch": ember dekat +1, ember jauh +2, bintang emas +3). Alur sama dengan Tangkap Buah.
class LemparBola extends TangkapBuah {
  static info = { id: "lempar-bola", title: "Lempar Bola", emoji: "⚽", desc: "Tarik bola ke atas dan lepas, masukkan ke ember!" };
  static PLAY_MS = 60000;
  static THROW_GAP_MS = 400; // jeda minimum antar lemparan per pemain

  constructor(room) {
    super(room);
    this.lastThrow = new Map();
  }

  onPad(p, m) {
    if (m.t !== "throw") return super.onPad(p, m);
    if (this.room.phase !== "play") return;
    const now = Date.now();
    if (now - (this.lastThrow.get(p.pid) ?? 0) < LemparBola.THROW_GAP_MS) return;
    this.lastThrow.set(p.pid, now);
    const aim = Math.max(-1, Math.min(1, Number(m.aim) || 0));
    const power = Math.max(0, Math.min(1, Number(m.power) || 0));
    this.room.sendTv({ t: "throw", pid: p.pid, aim, power });
  }
}

GAMES[LemparBola.info.id] = LemparBola;

// ---------------------------------------------------------------------------------------------
// Tiup Gelembung: tiap pemain meniup ke mikrofon HP (atau menekan-tahan tombol bila mikrofon tidak bisa dipakai);
// kerasnya tiupan 0..1 dikirim sebagai "move" (sama dengan Tangkap Buah) dan diteruskan ke TV. TV membesarkan gelembung di
// tongkat tiap pemain dan melapor gelembung yang lepas ("catch": biasa +1, emas +3). Alur sama dengan Tangkap Buah.
class TiupGelembung extends TangkapBuah {
  static info = { id: "tiup-gelembung", title: "Tiup Gelembung", emoji: "🫧", desc: "Tiup ke HP, buat gelembung sebanyak-banyaknya!" };
  static PLAY_MS = 45000; // meniup terus melelahkan: lebih pendek dari game lain
}

GAMES[TiupGelembung.info.id] = TiupGelembung;

// ---------------------------------------------------------------------------------------------
// Kebun Alin (main bersama): pemain menanam benih (tombol di HP -> "plant") dan menyiram dengan menggoyang HP atau
// menekan-tahan penyiram (kerasnya siraman 0..1 sebagai "move", sama dengan Tangkap Buah). TV menumbuhkan tanaman dan
// melapor tanaman mekar ("catch" +1 untuk penanamnya) serta kebun penuh ("garden-full": semua dapat bonus, selesai 5 dtk
// kemudian). Alur sama dengan Tangkap Buah.
class KebunAlin extends TangkapBuah {
  static info = { id: "kebun-alin", title: "Kebun Alin", emoji: "🌻", desc: "Tanam benih dan goyang HP untuk menyiram, isi kebun bersama!" };
  static PLAY_MS = 60000;
  static SEEDS = ["matahari", "tulip", "stroberi"];
  static FULL_BONUS = 2;
  static PLANT_GAP_MS = 350;

  constructor(room) {
    super(room);
    this.lastPlant = new Map();
    this.full = false;
  }

  onPad(p, m) {
    if (m.t !== "plant") return super.onPad(p, m);
    if (this.room.phase !== "play") return;
    const now = Date.now();
    if (now - (this.lastPlant.get(p.pid) ?? 0) < KebunAlin.PLANT_GAP_MS) return;
    this.lastPlant.set(p.pid, now);
    this.room.sendTv({ t: "plant", pid: p.pid, seed: KebunAlin.SEEDS.includes(m.seed) ? m.seed : null });
  }

  onTv(m) {
    if (m.t === "garden-full" && this.room.phase === "play" && !this.full) {
      this.full = true;
      for (const p of this.room.players.values()) {
        p.stars += KebunAlin.FULL_BONUS;
        this.room.padEvent(p, { t: "garden-full" });
      }
      this.room.broadcast();
      this.stop(); // batalkan batas waktu; pelangi dinikmati sebentar lalu selesai
      this.later(5000, () => this.finish());
      return;
    }
    super.onTv(m);
  }

  tvView() {
    return { ...super.tvView(), full: this.full };
  }

  /** @returns {object | null} */
  padView(p) {
    return { ...super.padView(p), full: this.full };
  }
}

GAMES[KebunAlin.info.id] = KebunAlin;

// ---------------------------------------------------------------------------------------------
// Ingat Kartu: kartu hewan berpasangan di meja (TV, CSS 3D). Bergiliran: pemain yang dapat giliran membuka 2 kartu dari
// HP-nya. Sama = +1 dan main lagi; beda = kartu terbuka sebentar (semua bisa mengingat) lalu giliran pindah.
// Ramah anak: tanpa nilai minus, waktu giliran longgar (habis = pindah giliran tanpa hukuman).
class IngatKartu {
  static info = { id: "ingat-kartu", title: "Ingat Kartu", emoji: "🃏", desc: "Buka dua kartu bergiliran, cari pasangan hewannya!" };
  static INTRO_MS = 4000;
  static TURN_MS = 25000;
  static MATCH_MS = 1300; // jeda setelah pasangan ditemukan
  static MISS_MS = 2200; // kartu yang tidak sama tetap terbuka selama ini
  static END_MS = 2500;

  constructor(room) {
    this.room = room;
    this.timers = [];
    const n = room.onlinePlayers().length;
    const pairs = n <= 2 ? 6 : n <= 4 ? 8 : 10;
    this.cols = pairs === 10 ? 5 : 4;
    const faces = shuffle(ANIMALS).slice(0, pairs);
    /** @type {{ animal: typeof ANIMALS[number], by: string | null }[]} */
    this.cards = shuffle([...faces, ...faces]).map((animal) => ({ animal, by: null }));
    this.picks = []; // indeks kartu yang sedang terbuka (maks 2)
    this.locked = false;
    this.order = shuffle(room.onlinePlayers().map((p) => p.pid));
    this.turnIdx = 0;
    this.turnEndsAt = 0;
    this.turnTimer = null;
    this.lastMatch = null; // pid yang terakhir menemukan pasangan (untuk animasi)
  }

  init() {
    this.room.phase = "intro";
    this.room.broadcast();
    this.later(IngatKartu.INTRO_MS, () => {
      this.room.phase = "cards";
      this.startTurn(0);
    });
  }

  later(ms, fn) {
    const t = setTimeout(fn, ms);
    this.timers.push(t);
    return t;
  }

  stop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  get turnPid() {
    return this.order[this.turnIdx] ?? null;
  }

  /** Giliran ke pemain berikutnya yang tersambung (pemain baru ikut di akhir antrean). */
  startTurn(idx) {
    for (const p of this.room.onlinePlayers()) if (!this.order.includes(p.pid)) this.order.push(p.pid);
    const n = this.order.length;
    for (let k = 0; k < n; k++) {
      const i = (idx + k) % n;
      if (this.room.players.get(this.order[i])?.online) {
        this.turnIdx = i;
        break;
      }
    }
    this.picks = [];
    this.locked = false;
    this.armTimer();
    this.room.broadcast();
    this.room.tvEvent({ t: "turn", pid: this.turnPid });
    const p = this.room.players.get(this.turnPid);
    if (p) this.room.padEvent(p, { t: "your-turn" });
  }

  armTimer() {
    clearTimeout(this.turnTimer);
    this.turnEndsAt = Date.now() + IngatKartu.TURN_MS;
    this.turnTimer = this.later(IngatKartu.TURN_MS, () => {
      if (this.room.phase !== "cards" || this.locked) return;
      this.startTurn(this.turnIdx + 1);
    });
  }

  onPad(p, m) {
    if (m.t !== "flip" || this.room.phase !== "cards" || this.locked) return;
    // pemain yang gilirannya terputus: siapa pun boleh melanjutkan supaya permainan tidak macet
    const turnOnline = this.room.players.get(this.turnPid)?.online;
    if (p.pid !== this.turnPid && turnOnline) return;
    if (p.pid !== this.turnPid) this.turnIdx = this.order.indexOf(p.pid);
    const i = Number(m.i);
    const c = this.cards[i];
    if (!c || c.by || this.picks.includes(i)) return;
    this.picks.push(i);
    this.room.tvEvent({ t: "flip", i, sound: c.animal.sounds ? pick(c.animal.sounds) : null });
    if (this.picks.length < 2) {
      this.armTimer(); // kartu pertama dibuka: waktu giliran diulang
      this.room.broadcast();
      return;
    }
    this.locked = true;
    clearTimeout(this.turnTimer);
    const [a, b] = this.picks.map((k) => this.cards[k]);
    if (a.animal === b.animal) {
      a.by = b.by = p.pid;
      p.stars++;
      this.lastMatch = p.pid;
      this.room.padEvent(p, { t: "correct" });
      this.room.tvEvent({ t: "match", pid: p.pid, picks: [...this.picks] });
      this.room.broadcast();
      const done = this.cards.every((x) => x.by);
      this.later(done ? IngatKartu.END_MS : IngatKartu.MATCH_MS, () => {
        if (done) return this.finish();
        // sama: main lagi
        this.picks = [];
        this.locked = false;
        this.armTimer();
        this.room.broadcast();
      });
    } else {
      this.room.tvEvent({ t: "miss", picks: [...this.picks] });
      this.room.broadcast();
      this.later(IngatKartu.MISS_MS, () => this.startTurn(this.turnIdx + 1));
    }
  }

  finish() {
    this.room.phase = "end";
    this.room.broadcast();
    this.room.tvEvent({ t: "end" });
  }

  /** Kartu untuk TV/HP: wajah hanya untuk yang sedang terbuka atau sudah berpasangan. */
  cardView() {
    return this.cards.map((c, i) => {
      const up = !!c.by || this.picks.includes(i);
      return { face: up ? c.animal.emoji : null, by: c.by, open: this.picks.includes(i) };
    });
  }

  tvView() {
    const base = { game: IngatKartu.info };
    if (this.room.phase !== "cards") return base;
    return { ...base, cards: this.cardView(), cols: this.cols, turn: this.turnPid, locked: this.locked, turnLeft: Math.max(0, this.turnEndsAt - Date.now()), turnMs: IngatKartu.TURN_MS, pairs: this.cards.length / 2, found: this.cards.filter((c) => c.by).length / 2 };
  }

  /** @returns {object | null} */
  padView(p) {
    if (this.room.phase !== "cards") return null;
    const turnOnline = this.room.players.get(this.turnPid)?.online;
    return { cards: this.cardView(), cols: this.cols, turn: this.turnPid, mine: p.pid === this.turnPid || !turnOnline, locked: this.locked };
  }
}

GAMES[IngatKartu.info.id] = IngatKartu;

// ---------------------------------------------------------------------------------------------
// Joget Alin: lagu disintesis di TV (100 BPM, ±60 dtk); not berwarna meluncur di 3 jalur. Pemain mengetuk tombol warna di HP
// ({t:"tap", lane}); TV menilai ketepatan waktu (jendela longgar, koreksi jeda otomatis) dan melapor kena ("catch" +1).
// Selesai saat lagu habis (TV kirim "song-done") atau batas aman. Alur siap/hitung mundur sama dengan Tangkap Buah.
class JogetAlin extends TangkapBuah {
  static info = { id: "joget-alin", title: "Joget Alin", emoji: "💃", desc: "Ketuk warna yang datang mengikuti musik!" };
  static PLAY_MS = 66000; // batas aman; lagu ±60 dtk
  static TAP_GAP_MS = 60;

  constructor(room) {
    super(room);
    this.lastTap = new Map();
  }

  onPad(p, m) {
    if (m.t !== "tap") return super.onPad(p, m);
    if (this.room.phase !== "play") return;
    const now = Date.now();
    if (now - (this.lastTap.get(p.pid) ?? 0) < JogetAlin.TAP_GAP_MS) return;
    this.lastTap.set(p.pid, now);
    const lane = Number(m.lane);
    if ([0, 1, 2].includes(lane)) this.room.sendTv({ t: "tap", pid: p.pid, lane });
  }

  onTv(m) {
    if (m.t === "song-done" && this.room.phase === "play") {
      this.stop();
      this.later(1500, () => this.finish());
      return;
    }
    super.onTv(m);
  }
}

GAMES[JogetAlin.info.id] = JogetAlin;

// ---------------------------------------------------------------------------------------------
// Lukis Bersama: 3 ronde bertema (gambar + kata). Semua menggambar bersamaan dengan jari di HP; goresan dikirim potongan kecil
// ({t:"ink", c, w, n, p:[x,y,...]} 0..1) dan langsung tampil di bingkai tiap pemain di TV. Ronde selesai saat waktu habis atau
// semua menekan Selesai, lalu pameran sebentar. Tanpa kompetisi: yang menggambar dapat +2 per ronde.
// Goresan disimpan di server (TV/HP yang tersambung ulang menggambar ulang dari keadaan).
const THEMES = [
  ["Matahari", "☀️"], ["Rumah", "🏠"], ["Kucing", "🐱"], ["Bunga", "🌸"], ["Mobil", "🚗"], ["Ikan", "🐟"], ["Bola", "⚽"],
  ["Kue", "🍰"], ["Pelangi", "🌈"], ["Bintang", "⭐"], ["Apel", "🍎"], ["Kapal", "🚢"], ["Balon", "🎈"],
];

class LukisBersama {
  static info = { id: "lukis-bersama", title: "Lukis Bersama", emoji: "🎨", desc: "Gambar dengan jari, lihat semua gambar di TV!" };
  static ROUNDS = 3;
  static INTRO_MS = 4000;
  static DRAW_MS = 60000;
  static GALLERY_MS = 9000;
  static STARS = 2;
  static MAX_POINTS = 8000; // titik per pemain per ronde
  static MIN_POINTS = 6; // goresan sekecil ini belum dihitung menggambar
  static COLORS = 9;
  static SIZES = 3;

  constructor(room) {
    this.room = room;
    this.timers = [];
    this.themes = shuffle(THEMES).slice(0, LukisBersama.ROUNDS);
    this.i = -1;
    /** @type {Map<string, { c: number, w: number, p: number[] }[]>} */
    this.art = new Map();
    this.points = new Map();
    this.done = new Set();
    this.endsAt = 0;
  }

  init() {
    this.room.phase = "intro";
    this.room.broadcast();
    this.later(LukisBersama.INTRO_MS, () => this.next());
  }

  later(ms, fn) {
    const t = setTimeout(fn, ms);
    this.timers.push(t);
    return t;
  }

  stop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  next() {
    this.i++;
    if (this.i >= this.themes.length) return this.finish();
    this.art = new Map();
    this.points = new Map();
    this.done = new Set();
    this.room.phase = "draw";
    this.endsAt = Date.now() + LukisBersama.DRAW_MS;
    this.deadline = this.later(LukisBersama.DRAW_MS, () => this.gallery());
    this.room.broadcast();
    this.room.tvEvent({ t: "theme" });
  }

  gallery() {
    if (this.room.phase !== "draw") return;
    clearTimeout(this.deadline);
    for (const p of this.room.players.values()) {
      if ((this.points.get(p.pid) ?? 0) >= LukisBersama.MIN_POINTS) {
        p.stars += LukisBersama.STARS;
        this.room.padEvent(p, { t: "correct" });
      }
    }
    this.room.phase = "gallery";
    this.room.broadcast();
    this.room.tvEvent({ t: "gallery" });
    this.later(LukisBersama.GALLERY_MS, () => this.next());
  }

  finish() {
    this.room.phase = "end";
    this.room.broadcast();
    this.room.tvEvent({ t: "end" });
  }

  onPad(p, m) {
    if (this.room.phase !== "draw") return;
    if (m.t === "ink") {
      const pts = Array.isArray(m.p) ? m.p.slice(0, 240).map((v) => Math.max(0, Math.min(1, Math.round(Number(v) * 1000) / 1000 || 0))) : [];
      if (pts.length < 2 || pts.length % 2) return;
      const used = this.points.get(p.pid) ?? 0;
      if (used >= LukisBersama.MAX_POINTS) return;
      this.points.set(p.pid, used + pts.length / 2);
      const c = Math.max(0, Math.min(LukisBersama.COLORS - 1, Math.floor(Number(m.c)) || 0));
      const w = Math.max(0, Math.min(LukisBersama.SIZES - 1, Math.floor(Number(m.w)) || 0));
      const list = this.art.get(p.pid) ?? [];
      const last = list[list.length - 1];
      if (m.n || !last || last.c !== c || last.w !== w) list.push({ c, w, p: pts });
      else last.p.push(...pts);
      this.art.set(p.pid, list);
      this.room.sendTv({ t: "ink", pid: p.pid, c, w, n: !!m.n, p: pts });
    } else if (m.t === "clear") {
      this.art.set(p.pid, []);
      this.room.sendTv({ t: "clear", pid: p.pid });
    } else if (m.t === "done") {
      this.done.add(p.pid);
      this.room.broadcast();
      if (this.room.onlinePlayers().every((pl) => this.done.has(pl.pid))) this.later(800, () => this.gallery());
    }
  }

  tvView() {
    const base = { game: LukisBersama.info, round: this.i + 1, rounds: this.themes.length };
    if (this.room.phase !== "draw" && this.room.phase !== "gallery") return base;
    const [word, emoji] = this.themes[this.i];
    return { ...base, word, emoji, art: Object.fromEntries(this.art), done: [...this.done], endsIn: Math.max(0, this.endsAt - Date.now()), drawMs: LukisBersama.DRAW_MS };
  }

  /** @returns {object | null} */
  padView(p) {
    if (this.room.phase !== "draw" && this.room.phase !== "gallery") return null;
    const [word, emoji] = this.themes[this.i];
    return { word, emoji, round: this.i + 1, rounds: this.themes.length, art: this.art.get(p.pid) ?? [], done: this.done.has(p.pid), endsIn: Math.max(0, this.endsAt - Date.now()) };
  }
}

GAMES[LukisBersama.info.id] = LukisBersama;

// ---------------------------------------------------------------------------------------------
// Patung Joget: musik main = semua berjoget sambil memegang HP; musik berhenti = semua diam seperti patung.
// HP mengirim kerasnya gerakan 0..1 ({t:"move", x}, dari sensor gerak atau tekan-tahan layar). Tiap ronde: +1 bila ikut
// berjoget, +1 bila berhasil diam. Yang masih bergerak tidak kehilangan apa pun, hanya ditertawakan Alin.
// Fase: intro (Siap, izin sensor) → go (aba-aba Alin) → dance ⇄ freeze → result → … → end.
class PatungJoget {
  static info = { id: "patung-joget", title: "Patung Joget", emoji: "🕺", desc: "Joget saat musik main, diam seperti patung saat musik berhenti!" };
  static ROUNDS = 6;
  static READY_MS = 30000;
  static GO_MS = 4300; // sepanjang rekaman "Siap? Satu, dua, tiga… Ayo!"
  static DANCE_MIN_MS = 5000;
  static DANCE_MAX_MS = 10000;
  static FREEZE_MS = 4000;
  static GRACE_MS = 900; // waktu bereaksi setelah musik berhenti (gerakan belum dihitung)
  static RESULT_MS = 2600;
  static MOVE_LIMIT = 0.3; // gerakan di atas ini saat "Diam!" = masih bergoyang
  static DANCE_LEVEL = 0.15; // gerakan di atas ini saat musik = sedang berjoget
  static DANCE_HITS = 3; // jumlah laporan berjoget per ronde agar dapat bintang joget

  constructor(room) {
    this.room = room;
    this.timers = [];
    this.ready = new Set();
    this.round = 0;
    this.endsAt = 0;
    this.judgeFrom = 0;
    this.danceHits = new Map(); // pid -> jumlah laporan berjoget ronde ini
    this.moved = new Set(); // bergoyang saat "Diam!" ronde ini
    this.still = []; // hasil ronde terakhir
    this.lastMove = new Map();
  }

  init() {
    this.room.phase = "intro";
    this.room.broadcast();
    this.later(PatungJoget.READY_MS, () => this.go());
  }

  later(ms, fn) {
    const t = setTimeout(fn, ms);
    this.timers.push(t);
    return t;
  }

  stop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  go() {
    if (this.room.phase !== "intro") return;
    this.stop();
    this.room.phase = "go";
    this.room.broadcast();
    this.later(PatungJoget.GO_MS, () => this.dance());
  }

  dance() {
    this.round++;
    if (this.round > PatungJoget.ROUNDS) return this.finish();
    this.danceHits = new Map();
    this.moved = new Set();
    this.still = [];
    const ms = PatungJoget.DANCE_MIN_MS + Math.random() * (PatungJoget.DANCE_MAX_MS - PatungJoget.DANCE_MIN_MS);
    this.room.phase = "dance";
    this.endsAt = Date.now() + ms;
    this.room.broadcast();
    for (const p of this.room.onlinePlayers()) this.room.padEvent(p, { t: "dance" });
    this.later(ms, () => this.freeze());
  }

  freeze() {
    this.room.phase = "freeze";
    this.judgeFrom = Date.now() + PatungJoget.GRACE_MS;
    this.endsAt = Date.now() + PatungJoget.FREEZE_MS;
    this.room.broadcast();
    for (const p of this.room.onlinePlayers()) this.room.padEvent(p, { t: "freeze" });
    this.later(PatungJoget.FREEZE_MS, () => this.result());
  }

  result() {
    this.room.phase = "result";
    this.still = [];
    for (const p of this.room.onlinePlayers()) {
      const danced = (this.danceHits.get(p.pid) ?? 0) >= PatungJoget.DANCE_HITS;
      const still = !this.moved.has(p.pid);
      p.stars += (danced ? 1 : 0) + (still ? 1 : 0);
      if (still) this.still.push(p.pid);
      this.room.padEvent(p, { t: still ? "statue" : "wobble", danced });
    }
    this.room.broadcast();
    this.room.tvEvent({ t: "statue-result", still: this.still.length, moved: this.moved.size });
    this.later(PatungJoget.RESULT_MS, () => this.dance());
  }

  finish() {
    this.room.phase = "end";
    this.room.broadcast();
    this.room.tvEvent({ t: "end" });
  }

  onPad(p, m) {
    const phase = this.room.phase;
    if (m.t === "ready" && phase === "intro") {
      this.ready.add(p.pid);
      this.room.broadcast();
      if (this.room.onlinePlayers().every((pl) => this.ready.has(pl.pid))) this.later(400, () => this.go());
      return;
    }
    if (m.t !== "move") return;
    const now = Date.now();
    if (now - (this.lastMove.get(p.pid) ?? 0) < 40) return;
    this.lastMove.set(p.pid, now);
    const x = Math.max(0, Math.min(1, Number(m.x) || 0));
    this.room.sendTv({ t: "wiggle", pid: p.pid, x });
    if (phase === "dance" && x >= PatungJoget.DANCE_LEVEL) {
      const n = (this.danceHits.get(p.pid) ?? 0) + 1;
      this.danceHits.set(p.pid, n);
      if (n === PatungJoget.DANCE_HITS) this.room.broadcast(); // tanda "sudah berjoget" di TV
    } else if (phase === "freeze" && now >= this.judgeFrom && x > PatungJoget.MOVE_LIMIT && !this.moved.has(p.pid)) {
      this.moved.add(p.pid);
      this.room.broadcast();
      this.room.tvEvent({ t: "caught-moving", pid: p.pid });
    }
  }

  tvView() {
    const danced = [...this.danceHits].filter(([, n]) => n >= PatungJoget.DANCE_HITS).map(([pid]) => pid);
    return {
      round: this.round,
      rounds: PatungJoget.ROUNDS,
      ready: [...this.ready],
      danced,
      moved: [...this.moved],
      still: this.still,
      endsIn: Math.max(0, this.endsAt - Date.now()),
      judging: this.room.phase === "freeze" && Date.now() >= this.judgeFrom,
    };
  }

  /** @returns {object | null} */
  padView(p) {
    return {
      round: this.round,
      rounds: PatungJoget.ROUNDS,
      ready: this.ready.has(p.pid),
      danced: (this.danceHits.get(p.pid) ?? 0) >= PatungJoget.DANCE_HITS,
      moved: this.moved.has(p.pid),
      still: this.still.includes(p.pid),
    };
  }
}

GAMES[PatungJoget.info.id] = PatungJoget;

// ---------------------------------------------------------------------------------------------
// Tebak Anomali: di TV berderet gambar yang sama, satu berbeda (terbalik, miring, menghadap lain, warna/ukuran lain,
// atau gambar mirip). Di HP ada kotak warna dengan susunan yang sama; pemain menekan kotak di posisi gambar yang beda.
// Makin lama makin banyak gambar dan makin halus bedanya. Alur soal/jawaban/bintang sama dengan Tebak Hewan.

// side: menghadap ke samping (dicerminkan kelihatan), color: berwarna (ganti warna kelihatan), round: bulat (diputar tidak kelihatan)
const ANOM_ITEMS = [
  { e: "🐢", side: 1, color: 1 }, { e: "🐘", side: 1 }, { e: "🐟", side: 1, color: 1 }, { e: "🐌", side: 1, color: 1 },
  { e: "🦆", side: 1, color: 1 }, { e: "🚗", side: 1, color: 1 }, { e: "🚢", side: 1 }, { e: "🐳", side: 1, color: 1 },
  { e: "🐝", side: 1, color: 1 }, { e: "🍌", side: 1, color: 1 }, { e: "🔑", side: 1, color: 1 }, { e: "🌙", side: 1, color: 1 },
  { e: "🐦", side: 1, color: 1 }, { e: "🐱", color: 1 }, { e: "🐶" }, { e: "🐸", color: 1 }, { e: "🐰" }, { e: "🦁", color: 1 },
  { e: "🐷", color: 1 }, { e: "🍓", color: 1 }, { e: "🍎", color: 1 }, { e: "🌻", color: 1, round: 1 }, { e: "⭐", color: 1 },
  { e: "🏠", color: 1 }, { e: "🎈", color: 1 }, { e: "🍄", color: 1 }, { e: "🌵", color: 1 }, { e: "🍦", color: 1 },
  { e: "🐞", color: 1 }, { e: "🐧", side: 1 },
];
// [biasa, yang beda]
const ANOM_TWINS_EASY = [["🍎", "🍏"], ["🐱", "🐯"], ["🐵", "🙈"], ["🌻", "🌼"], ["🐻", "🐼"], ["🍊", "🍋"], ["🍓", "🍒"], ["🐶", "🐱"]];
const ANOM_TWINS_HARD = [["🚗", "🚙"], ["🐥", "🐤"], ["🐔", "🐓"], ["🐟", "🐠"], ["😀", "😃"], ["🙂", "🙃"], ["🌸", "🌺"], ["🐭", "🐹"], ["🐻", "🐨"], ["⭐", "🌟"]];
// Kalimat penjelasan tiap jenis beda (TV: dengan "Yang ini…", HP: "yang …")
const ANOM_TEXT = {
  terbalik: "terbalik", miring: "miring", cermin: "menghadap ke arah lain", besar: "lebih besar", kecil: "lebih kecil",
  warna: "warnanya beda", kembar: "gambarnya beda",
};
// tiap tingkat: jumlah gambar yang mungkin dan jenis beda yang mungkin
const ANOM_LEVELS = [
  { rounds: 3, sizes: [6], kinds: ["terbalik", "warna", "besar", "kembar-mudah"] },
  { rounds: 3, sizes: [8, 9], kinds: ["cermin", "miring", "kecil", "warna-sedang", "kembar-mudah"] },
  { rounds: 2, sizes: [12], kinds: ["miring-halus", "kembar-sulit", "cermin", "warna-halus"] },
];
const ANOM_COLS = { 6: 3, 8: 4, 9: 3, 12: 4 };
// warna kotak (sama di TV dan HP supaya anak bisa mencocokkan posisi); n kotak diambil merata dari 12 warna
const ANOM_PALETTE = ["#ff6b6b", "#ff9f43", "#ffd43b", "#94d82d", "#40c057", "#20c997", "#22b8cf", "#4dabf7", "#748ffc", "#b197fc", "#f783ac", "#c08457"];

class TebakAnomali extends TebakHewan {
  static info = { id: "tebak-anomali", title: "Tebak Anomali", emoji: "🔍", desc: "Semua gambar sama, satu beda sendiri. Temukan dan tekan!" };
  static ROUNDS = 8;
  static ASK_MS = 20000;
  static REVEAL_MS = 5500;
  static INTRO_MS = 5000;

  constructor(room) {
    super(room);
    const used = new Set();
    this.rounds = ANOM_LEVELS.flatMap((lv) => shuffle(lv.kinds).slice(0, lv.rounds).map((k) => this.makeRound(k, pick(lv.sizes), used)));
    this.picks = new Map(); // pid -> nomor kotak (untuk avatar di kotak saat jawaban dibuka)
  }

  makeRound(kind, n, used) {
    const fresh = (list) => shuffle(list).find((x) => !used.has(x.e ?? x[0])) ?? pick(list);
    let base, odd, style = "";
    const [k, level] = kind.split("-");
    if (k === "kembar") {
      const [a, b] = fresh(level === "sulit" ? ANOM_TWINS_HARD : ANOM_TWINS_EASY);
      base = a;
      odd = b;
    } else {
      const ok = {
        cermin: (it) => it.side, warna: (it) => it.color, terbalik: (it) => !it.round, miring: (it) => !it.round,
      }[k] ?? (() => true);
      base = odd = fresh(ANOM_ITEMS.filter(ok)).e;
      const sign = Math.random() < 0.5 ? -1 : 1;
      if (k === "terbalik") style = "transform:rotate(180deg)";
      else if (k === "miring") style = `transform:rotate(${sign * (level === "halus" ? 22 : 45)}deg)`;
      else if (k === "cermin") style = "transform:scaleX(-1)";
      else if (k === "besar") style = "transform:scale(1.4)";
      else if (k === "kecil") style = "transform:scale(0.62)";
      else if (k === "warna") {
        const deg = level === "halus" ? 55 : level === "sedang" ? 100 : 180;
        style = `filter:hue-rotate(${sign * deg}deg) saturate(1.3)`;
      }
    }
    used.add(base);
    const choices = Array.from({ length: n }, (_, i) => ({ id: String(i), color: ANOM_PALETTE[Math.floor((i * 12) / n)] }));
    const at = Math.floor(Math.random() * n);
    return { kind: k, n, cols: ANOM_COLS[n], base, odd, style, at, choices, target: choices[at], sound: null };
  }

  next() {
    this.picks = new Map();
    super.next();
  }

  onPad(p, m) {
    if (m.t === "answer" && this.room.phase === "question" && !this.answers.has(p.pid)) this.picks.set(p.pid, Number(m.choice));
    super.onPad(p, m);
  }

  tvView() {
    const r = this.round;
    const base = { game: TebakAnomali.info, round: this.i + 1, rounds: this.rounds.length };
    if (this.room.phase === "intro" || this.room.phase === "end" || !r) return base;
    /** @type {Record<string, unknown>} */
    const view = { ...base, kind: r.kind, n: r.n, cols: r.cols, colors: r.choices.map((c) => c.color), base: r.base, odd: r.odd, style: r.style, at: r.at, text: ANOM_TEXT[r.kind], askMs: TebakAnomali.ASK_MS, answered: [...this.answers.keys()] };
    if (this.room.phase === "reveal") {
      view.results = Object.fromEntries([...this.answers.entries()].map(([pid, a]) => [pid, a.ok]));
      view.picks = Object.fromEntries(this.picks);
      view.fastest = this.fastest;
    }
    return view;
  }

  /** @returns {object | null} */
  padView(p) {
    const r = this.round;
    if (this.room.phase === "question") {
      return { kind: "anomali", cols: r.cols, choices: r.choices.map((c) => ({ id: c.id, color: c.color })), answered: this.answers.get(p.pid)?.choice ?? null, askMs: TebakAnomali.ASK_MS };
    }
    if (this.room.phase === "reveal") {
      const a = this.answers.get(p.pid);
      return { kind: "anomali", target: { id: r.target.id, emoji: r.odd, style: r.style, name: `yang ${ANOM_TEXT[r.kind]}` }, mine: a?.choice ?? null, ok: a?.ok ?? false };
    }
    return null;
  }
}

GAMES[TebakAnomali.info.id] = TebakAnomali;

// ---------------------------------------------------------------------------------------------
// Puzzle Bersama (kerja sama): gambar di TV dipecah jadi kepingan, kepingan dibagi rata ke HP pemain. Pemain menyeret
// (atau menekan lalu menekan kotak) kepingannya ke tempat yang benar di papan HP; lihat bayangan gambar di TV.
// Benar = +1 bintang, salah = kepingan kembali (tanpa minus). Gambar lengkap = semua +1 bintang. Kepingan milik pemain yang
// terputus dipindah ke pemain lain. Waktu habis: Alin melengkapi sisanya.

const PUZZLE_SCENES = ["kebun", "laut", "angkasa", "pesta", "peternakan", "hutan"]; // gambar ada di public/puzzle.js
const PUZZLE_SIZES = [[3, 2], [3, 3], [4, 3]]; // [kolom, baris] per ronde

class PuzzleBersama {
  static info = { id: "puzzle-bersama", title: "Puzzle Bersama", emoji: "🧩", desc: "Gambar dipecah, tiap pemain punya kepingan. Susun bersama di TV!" };
  static INTRO_MS = 5000;
  static BUILD_MS = 150000;
  static DONE_MS = 6500;

  constructor(room) {
    this.room = room;
    this.timers = [];
    this.scenes = shuffle(PUZZLE_SCENES).slice(0, PUZZLE_SIZES.length);
    this.i = -1;
    /** @type {{owner: string, placed: boolean, by: string | null}[]} */
    this.pieces = [];
    this.endsAt = 0;
    this.cols = 3;
    this.rows = 2;
    this.helped = false;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    this.deadline = undefined;
  }

  init() {
    this.room.phase = "intro";
    this.room.broadcast();
    this.later(PuzzleBersama.INTRO_MS, () => this.next());
    // kepingan milik pemain yang terputus pindah ke pemain lain (cek tiap 2 detik)
    this.timers.push(setInterval(() => this.rehome(), 2000));
  }

  later(ms, fn) {
    this.timers.push(setTimeout(fn, ms));
  }

  stop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  get size() {
    let k = this.i;
    // tiap pemain minimal dapat satu kepingan
    const n = this.room.onlinePlayers().length;
    while (k < PUZZLE_SIZES.length - 1 && PUZZLE_SIZES[k][0] * PUZZLE_SIZES[k][1] < n) k++;
    return PUZZLE_SIZES[k];
  }

  next() {
    this.i++;
    if (this.i >= this.scenes.length) return this.finish();
    [this.cols, this.rows] = this.size;
    const online = shuffle(this.room.onlinePlayers());
    const order = shuffle(Array.from({ length: this.cols * this.rows }, (_, k) => k));
    this.pieces = Array.from({ length: this.cols * this.rows }, () => ({ owner: "", placed: false, by: null }));
    order.forEach((k, j) => (this.pieces[k].owner = online.length ? online[j % online.length].pid : ""));
    this.endsAt = Date.now() + PuzzleBersama.BUILD_MS;
    this.room.phase = "build";
    this.room.broadcast();
    this.room.tvEvent({ t: "puzzle-start" });
    this.deadline = setTimeout(() => this.timeUp(), PuzzleBersama.BUILD_MS);
    this.timers.push(this.deadline);
  }

  rehome() {
    if (this.room.phase !== "build") return;
    const online = this.room.onlinePlayers();
    if (!online.length) return;
    const left = (pid) => this.pieces.filter((pc) => pc.owner === pid && !pc.placed).length;
    let moved = false;
    for (const pc of this.pieces) {
      if (pc.placed || online.some((p) => p.pid === pc.owner)) continue;
      pc.owner = online.reduce((a, b) => (left(b.pid) < left(a.pid) ? b : a)).pid;
      moved = true;
    }
    if (moved) this.room.broadcast();
  }

  onPad(p, m) {
    if (m.t !== "place" || this.room.phase !== "build") return;
    const k = Number(m.piece);
    const pc = this.pieces[k];
    if (!pc || pc.placed || pc.owner !== p.pid) return;
    if (Number(m.cell) !== k) {
      this.room.padEvent(p, { t: "wrong", piece: k });
      return;
    }
    pc.placed = true;
    pc.by = p.pid;
    p.stars++;
    this.room.padEvent(p, { t: "correct", piece: k });
    this.room.tvEvent({ t: "placed", pid: p.pid, piece: k });
    if (this.pieces.every((x) => x.placed)) this.complete();
    else this.room.broadcast();
  }

  timeUp() {
    if (this.room.phase !== "build") return;
    for (const pc of this.pieces) pc.placed = true; // Alin melengkapi (by tetap null)
    this.complete(true);
  }

  complete(helped = false) {
    clearTimeout(this.deadline);
    for (const p of this.room.players.values()) p.stars++;
    this.helped = helped;
    this.room.phase = "done";
    this.room.broadcast();
    this.room.tvEvent({ t: "puzzle-done", helped });
    this.later(PuzzleBersama.DONE_MS, () => this.next());
  }

  finish() {
    this.room.phase = "end";
    this.room.broadcast();
    this.room.tvEvent({ t: "end" });
  }

  tvView() {
    const base = { game: PuzzleBersama.info, round: this.i + 1, rounds: this.scenes.length };
    if (this.room.phase !== "build" && this.room.phase !== "done") return base;
    /** @type {Record<string, number>} */
    const left = {};
    for (const pc of this.pieces) if (!pc.placed) left[pc.owner] = (left[pc.owner] ?? 0) + 1;
    return {
      ...base, scene: this.scenes[this.i], cols: this.cols, rows: this.rows, placed: this.pieces.map((pc) => (pc.placed ? pc.by ?? "" : null)),
      left, buildMs: PuzzleBersama.BUILD_MS, endsIn: Math.max(0, this.endsAt - Date.now()), helped: !!this.helped,
    };
  }

  /** @returns {object | null} */
  padView(p) {
    if (this.room.phase !== "build" && this.room.phase !== "done") return null;
    return {
      round: this.i + 1, scene: this.scenes[this.i], cols: this.cols, rows: this.rows,
      placed: this.pieces.map((pc) => pc.placed), mine: this.pieces.flatMap((pc, k) => (pc.owner === p.pid && !pc.placed ? [k] : [])),
    };
  }
}

GAMES[PuzzleBersama.info.id] = PuzzleBersama;

// ---------------------------------------------------------------------------------------------
// Tulis Huruf: TV menampilkan huruf/angka berjalur titik-titik (bentuknya di public/letters.js). Tiap pemain menebalkannya
// dengan jari di HP; HP menilai seberapa tertutup jalurnya dan seberapa rapi (tinta di dalam jalur), lalu melapor "done".
// Coretan dikirim langsung ke TV (seperti Lukis Bersama). Selesai = +1 bintang, rapi = +1 lagi. Tanpa minus.

const WRITE_EASY = [["L", "Lebah", "🐝"], ["T", "Topi", "🧢"], ["I", "Ikan", "🐟"], ["H", "Harimau", "🐯"], ["E", "Es krim", "🍦"], ["A", "Apel", "🍎"], ["N", "Nanas", "🍍"], ["M", "Mobil", "🚗"], ["Z", "Zebra", "🦓"], ["K", "Kucing", "🐱"], ["W", "Wortel", "🥕"]];
const WRITE_CURVY = [["B", "Bola", "⚽"], ["C", "Ceri", "🍒"], ["D", "Domba", "🐑"], ["J", "Jeruk", "🍊"], ["O", "Onta", "🐫"], ["P", "Pisang", "🍌"], ["S", "Sapi", "🐮"], ["U", "Ular", "🐍"]];
const COUNT_ITEMS = ["🍎", "⭐", "🐟", "🎈", "🌻", "🐥"];

class TulisHuruf {
  static info = { id: "tulis-huruf", title: "Tulis Huruf", emoji: "✏️", desc: "Tebalkan huruf dan angka dengan jari, lihat tulisan semua di TV!" };
  static INTRO_MS = 5000;
  static WRITE_MS = 45000;
  static SHOW_MS = 6000;
  static MAX_POINTS = 3000; // titik tinta per pemain per ronde

  constructor(room) {
    this.room = room;
    this.timers = [];
    const easy = shuffle(WRITE_EASY);
    const curvy = shuffle(WRITE_CURVY);
    const num = (list) => ({ ch: pick(list), item: pick(COUNT_ITEMS) });
    /** @type {{ch: string, word?: string, emoji?: string, item?: string}[]} */
    this.rounds = [
      ...easy.slice(0, 2).map(([ch, word, emoji]) => ({ ch, word, emoji })),
      num(["1", "4", "7"]),
      ...curvy.slice(0, 2).map(([ch, word, emoji]) => ({ ch, word, emoji })),
      num(["2", "3", "5", "6", "8", "9"]),
    ];
    this.i = -1;
    /** @type {Map<string, number[][]>} */
    this.art = new Map();
    this.points = new Map();
    /** @type {Map<string, boolean>} pid -> rapi */
    this.done = new Map();
    this.endsAt = 0;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    this.deadline = undefined;
  }

  init() {
    this.room.phase = "intro";
    this.room.broadcast();
    this.later(TulisHuruf.INTRO_MS, () => this.next());
  }

  later(ms, fn) {
    const t = setTimeout(fn, ms);
    this.timers.push(t);
    return t;
  }

  stop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  next() {
    this.i++;
    if (this.i >= this.rounds.length) return this.finish();
    this.art = new Map();
    this.points = new Map();
    this.done = new Map();
    this.room.phase = "write";
    this.endsAt = Date.now() + TulisHuruf.WRITE_MS;
    this.deadline = this.later(TulisHuruf.WRITE_MS, () => this.show());
    this.room.broadcast();
    this.room.tvEvent({ t: "letter" });
  }

  show() {
    if (this.room.phase !== "write") return;
    clearTimeout(this.deadline);
    this.room.phase = "show";
    this.room.broadcast();
    this.room.tvEvent({ t: "letters-shown", any: this.done.size > 0 });
    this.later(TulisHuruf.SHOW_MS, () => this.next());
  }

  finish() {
    this.room.phase = "end";
    this.room.broadcast();
    this.room.tvEvent({ t: "end" });
  }

  onPad(p, m) {
    if (this.room.phase !== "write") return;
    if (m.t === "ink") {
      if (this.done.has(p.pid)) return;
      const pts = Array.isArray(m.p) ? m.p.slice(0, 240).map((v) => Math.max(0, Math.min(1, Math.round(Number(v) * 1000) / 1000 || 0))) : [];
      if (pts.length < 2 || pts.length % 2) return;
      const used = this.points.get(p.pid) ?? 0;
      if (used >= TulisHuruf.MAX_POINTS) return;
      this.points.set(p.pid, used + pts.length / 2);
      const list = this.art.get(p.pid) ?? [];
      const fresh = !!m.n || !list.length;
      if (fresh) list.push(pts);
      else list[list.length - 1].push(...pts);
      this.art.set(p.pid, list);
      this.room.sendTv({ t: "ink", pid: p.pid, n: fresh, p: pts });
    } else if (m.t === "clear") {
      if (this.done.has(p.pid)) return;
      this.art.set(p.pid, []);
      this.room.sendTv({ t: "clear", pid: p.pid });
    } else if (m.t === "done") {
      if (this.done.has(p.pid) || (this.points.get(p.pid) ?? 0) < 5) return;
      const neat = Number(m.acc) >= 0.75;
      this.done.set(p.pid, neat);
      p.stars += neat ? 2 : 1;
      this.room.padEvent(p, { t: "correct" });
      this.room.tvEvent({ t: "traced", pid: p.pid, neat });
      this.room.broadcast();
      if (this.room.onlinePlayers().every((pl) => this.done.has(pl.pid))) {
        clearTimeout(this.deadline);
        this.later(1500, () => this.show());
      }
    }
  }

  get current() {
    const r = this.rounds[this.i];
    return { ch: r.ch, word: r.word ?? null, emoji: r.emoji ?? null, item: r.item ?? null, count: r.item ? Number(r.ch) : 0 };
  }

  tvView() {
    const base = { game: TulisHuruf.info, round: this.i + 1, rounds: this.rounds.length };
    if (this.room.phase !== "write" && this.room.phase !== "show") return base;
    return { ...base, ...this.current, art: Object.fromEntries(this.art), done: Object.fromEntries(this.done), endsIn: Math.max(0, this.endsAt - Date.now()), writeMs: TulisHuruf.WRITE_MS };
  }

  /** @returns {object | null} */
  padView(p) {
    if (this.room.phase !== "write" && this.room.phase !== "show") return null;
    return { ...this.current, round: this.i + 1, rounds: this.rounds.length, art: this.art.get(p.pid) ?? [], done: this.done.has(p.pid) ? { neat: this.done.get(p.pid) } : null };
  }
}

GAMES[TulisHuruf.info.id] = TulisHuruf;
