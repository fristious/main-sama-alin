// Nama global yang dibagi antar skrip di public/ (lihat urutan <script> di tv.html / pad.html).
export {};

/** Antarmuka arena Phaser (tv-fruit.js, tv-race.js) yang dipanggil tv.js. */
interface ArenaPlayer {
  pid: string;
  avatar: string;
  color: string;
  name: string;
}
interface ArenaOpts {
  onReady?(): void;
  onCatch?(pid: string, pts: number): void;
  onBump?(pid: string): void;
  onFinish?(pid: string, place: number): void;
  onAllDone?(): void;
  onFull?(): void;
  onSongEnd?(): void;
  audio?: AudioContext | null;
}
interface Arena {
  preload(): void;
  mount(parent: HTMLElement, players: ArenaPlayer[], opts?: ArenaOpts): Promise<void> | void;
  setPlayers(players: ArenaPlayer[]): void;
  input(pid: string, x: number): void;
  start(): void;
  stop(): void;
  destroy(): void;
  debug(): Record<string, unknown>;
}

declare global {
  // Dipasang di window oleh emoji.js / alin.js / tv-*.js dan dipanggil tanpa "window."
  var FruitGame: Arena;
  var RaceGame: Arena & { magic(pid: string): void };
  var BlowGame: Arena;
  var DanceGame: Arena & { tap(pid: string, lane: number): void; songSeconds: number };
  var Paint: { COLORS: string[]; SIZES: number[]; seg(ctx: CanvasRenderingContext2D, c: number, w: number, p: number[], prev: [number, number] | null): [number, number]; redraw(ctx: CanvasRenderingContext2D, strokes: { c: number; w: number; p: number[] }[]): void };
  var GardenGame: Arena & { plant(pid: string, seed: string | null): boolean; debug(set?: { target?: number | null }): Record<string, unknown> };
  var ThrowGame: Arena & { throwBall(pid: string, aim: number, power: number): void };
  var Puzzle: { SCENES: Record<string, { bg: string; items: [string, number, number, number][] }>; scene(id: string): string; piece(id: string, cols: number, rows: number, i: number): string };
  var Letters: {
    GLYPHS: Record<string, string[]>;
    svg(ch: string, opt?: { dots?: boolean }): string;
    samples(ch: string, step?: number): [number, number][][];
    ink(ctx: CanvasRenderingContext2D, color: string, p: number[], prev: number[] | null): [number, number];
  };
  var emo: (e: string, cls?: string) => string;
  var setEmo: (el: Element, e: string, text?: string) => void;
  var escHtml: (s: string) => string;
  var alinSrc: (pose: string) => string;
  var alinImg: (pose: string, cls?: string) => string;
  var alinPreload: (poses: string[]) => void;
  var setAlin: (el: HTMLImageElement, pose: string) => void;
  var AlinAnim: {
    preload(scene: Phaser.Scene, poses?: string[]): void;
    pose(scene: Phaser.Scene, sprite: Phaser.GameObjects.Sprite, pose: string, height: number): boolean;
  };
  var __phaserLoading: Promise<unknown> | undefined;
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }

  // Phaser 4 dimuat sebagai skrip global (vendor/phaser-4.2.1.min.js); tipe "namespace Phaser" dari paket phaser.
  // Properti tambahan yang ditempelkan arena ke objek Phaser (tv-fruit.js, tv-race.js):
  namespace Phaser.GameObjects {
    interface Sprite {
      /** Alin sedang melompat/bersorak (jangan ganti pose) */
      busy?: boolean;
      /** arah lari Alin: -1 kiri, 1 kanan */
      dir?: number;
      /** pose Alin terakhir yang dipasang lewat AlinAnim.pose (beranimasi atau gambar diam) */
      alinPose?: string;
    }
    interface Image {
      // buah (Tangkap Buah)
      alive?: boolean;
      vy?: number;
      spin?: number;
      pts?: number;
      full?: number;
      /** buah emas berdenyut */
      pulse?: boolean;
      shadow?: Image;
      // pemandangan (Balap Putri)
      bx?: number;
      /** kecepatan geser awan (Tangkap Buah) */
      speed?: number;
    }
    interface Container {
      // keranjang (Tangkap Buah)
      avatar?: Image;
      z3?: number;
      // kereta (Balap Putri)
      pid?: string;
      car?: Image;
      d?: number;
      lane?: number;
      top?: number;
      medal?: Image;
    }
    interface Graphics {
      // Phaser hanya membaca .x/.y tiap titik; berkas tipe meminta Vector2 penuh
      fillPoints(points: { x: number; y: number }[], closeShape?: boolean, closePath?: boolean, endIndex?: number): this;
    }
  }
}
