// Bentuk kelas game di game/games.js (dipakai game/room.js). Berkas global: tanpa import/export.

interface GameInfo {
  id: string;
  title: string;
  emoji: string;
  desc: string;
}

/** Instance game yang sedang berjalan di sebuah ruang. */
interface GameInstance {
  init(): void;
  onPad(player: object, msg: object): void;
  onTv?(msg: object): void;
  tvView(): object;
  padView(player: object): object | null;
  stop(): void;
}

/** Kelas game: konstanta statis + pembuat instance. Konstanta waktu dalam milidetik. */
interface GameClass {
  new (room: object): GameInstance;
  info: GameInfo;
  ROUNDS?: number;
  ASK_MS?: number;
  REVEAL_MS?: number;
  INTRO_MS?: number;
  READY_MS?: number;
  GO_MS?: number;
  PLAY_MS?: number;
  MAGIC_MS?: number;
  PLACE_BONUS?: number[];
}

/** Pilihan jawaban: hewan (Tebak Hewan) atau angka/huruf (Kuis Pintar). */
interface Choice {
  id: string;
  emoji?: string;
  name?: string;
  label?: string;
  color?: string;
  sounds?: string[];
}

/** Satu ronde soal (Tebak Hewan: lihat/dengar; Kuis Pintar: hitung/huruf). */
interface Round {
  kind: string;
  target: Choice;
  choices: Choice[];
  sound: string | null;
  // Kuis Pintar "hitung": a + b benda (item); "huruf": huruf depan word (emoji)
  a?: number;
  b?: number;
  item?: string;
  word?: string;
  emoji?: string;
  // Tebak Anomali: n kotak (cols kolom) berisi base, kotak ke-at berisi odd dengan gaya CSS style
  n?: number;
  cols?: number;
  base?: string;
  odd?: string;
  style?: string;
  at?: number;
}
