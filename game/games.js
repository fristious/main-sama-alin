// Daftar game. Tiap game: kelas dengan static info, constructor(room), onPad(player, msg), tvView(), padView(player), stop().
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
    this.room.phase = "intro";
    this.room.broadcast();
    this.later(TebakHewan.INTRO_MS, () => this.next());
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
    this.deadline = setTimeout(() => this.reveal(), TebakHewan.ASK_MS);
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
    this.later(TebakHewan.REVEAL_MS, () => this.next());
  }

  finish() {
    this.room.phase = "end";
    this.room.broadcast();
    this.room.tvEvent({ t: "end" });
  }

  tvView() {
    const r = this.round;
    const base = { game: TebakHewan.info, round: this.i + 1, rounds: this.rounds.length };
    if (this.room.phase === "intro") return base;
    if (this.room.phase === "end") return base;
    const answered = [...this.answers.keys()];
    const view = { ...base, kind: r.kind, emoji: r.target.emoji, name: r.target.name, sound: r.sound, askMs: TebakHewan.ASK_MS, answered };
    if (this.room.phase === "reveal") {
      view.results = Object.fromEntries([...this.answers.entries()].map(([pid, a]) => [pid, a.ok]));
      view.fastest = this.fastest;
    }
    return view;
  }

  padView(p) {
    const r = this.round;
    if (this.room.phase === "question") {
      return { kind: r.kind, choices: r.choices.map((c) => ({ id: c.id, emoji: c.emoji })), answered: this.answers.get(p.pid)?.choice ?? null, askMs: TebakHewan.ASK_MS };
    }
    if (this.room.phase === "reveal") {
      const a = this.answers.get(p.pid);
      return { target: { id: r.target.id, emoji: r.target.emoji, name: r.target.name }, mine: a?.choice ?? null, ok: a?.ok ?? false };
    }
    return null;
  }
}

export const GAMES = { [TebakHewan.info.id]: TebakHewan };
