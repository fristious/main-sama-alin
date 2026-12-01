// Ruang permainan: satu TV + beberapa HP. Menyimpan pemain dan menjalankan game yang dipilih.
import { randomBytes, randomUUID } from "node:crypto";
import { GAMES } from "./games.js";

export const rooms = new Map();

const AVATARS = ["🐱", "🐶", "🐰", "🐻", "🐼", "🦊", "🐯", "🐸", "🐵", "🐥", "🦁", "🐨"];
const COLORS = ["#ff7a59", "#4fb3ff", "#7bd389", "#ffc145", "#b892ff", "#ff6fb5", "#2ec4b6", "#f4845f"];
const MAX_PLAYERS = 8;

function newCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // tanpa I/O supaya tidak tertukar dengan 1/0
  let c;
  do c = Array.from(randomBytes(4), (b) => A[b % A.length]).join("");
  while (rooms.has(c));
  return c;
}

const MAX_ROOMS = 20;

export function createRoom() {
  // Batas ruang (situs terbuka di internet): buang ruang tertua yang TV-nya tidak tersambung.
  if (rooms.size >= MAX_ROOMS) {
    const idle = [...rooms.values()].find((r) => !r.tv) ?? rooms.values().next().value;
    idle.destroy();
  }
  const room = new Room(newCode());
  rooms.set(room.code, room);
  return room;
}

class Room {
  constructor(code) {
    this.code = code;
    this.joinUrl = "";
    this.tv = null;
    this.players = new Map(); // pid -> {pid, name, avatar, color, stars, ws, online}
    this.phase = "lobby";
    this.game = null; // instance game yang sedang berjalan
    this.gameId = "tebak-hewan";
    this.idleTimer = null;
  }

  // ---------- koneksi ----------
  // baseUrl: alamat untuk HP (QR), mengikuti alamat yang dibuka TV (internet atau rumah).
  attachTv(ws, baseUrl) {
    this.joinUrl = `${baseUrl}/?r=${this.code}`;
    if (this.tv && this.tv !== ws) this.tv.close();
    this.tv = ws;
    clearTimeout(this.idleTimer);
    ws.on("message", (raw) => this.onTv(parse(raw)));
    ws.on("close", () => {
      if (this.tv !== ws) return;
      this.tv = null;
      // TV hilang 30 menit -> ruang dihapus
      this.idleTimer = setTimeout(() => this.destroy(), 30 * 60 * 1000);
    });
    send(ws, { t: "room", code: this.code, joinUrl: this.joinUrl, qr: `qr.svg?r=${this.code}`, games: Object.values(GAMES).map((g) => g.info) });
    this.broadcast();
  }

  attachPad(ws, pid) {
    let p = pid && this.players.get(pid);
    if (p) {
      if (p.ws && p.ws !== ws) p.ws.close();
      p.ws = ws;
      p.online = true;
    }
    ws.on("message", (raw) => this.onPad(ws, parse(raw)));
    ws.on("close", () => {
      for (const pl of this.players.values()) {
        if (pl.ws === ws) {
          pl.online = false;
          pl.ws = null;
          if (this.phase === "lobby") setTimeout(() => !pl.online && this.phase === "lobby" && this.players.delete(pl.pid) && this.broadcast(), 60000);
          this.broadcast();
        }
      }
    });
    send(ws, { t: "hello", code: this.code, avatars: AVATARS, taken: this.takenAvatars(), pid: p?.pid ?? null });
    if (p) {
      send(ws, { t: "you", player: publicPlayer(p) });
      this.broadcast();
    }
  }

  takenAvatars() {
    return [...this.players.values()].map((p) => p.avatar);
  }

  // ---------- pesan ----------
  onTv(m) {
    if (!m) return;
    if (m.t === "start") this.start(m.game);
    else if (m.t === "lobby") this.toLobby();
    else this.game?.onTv?.(m);
  }

  onPad(ws, m) {
    if (!m) return;
    const me = [...this.players.values()].find((p) => p.ws === ws);
    if (m.t === "join" && !me) {
      if (this.players.size >= MAX_PLAYERS) return send(ws, { t: "error", msg: "Ruang sudah penuh (8 pemain)." });
      const avatar = AVATARS.includes(m.avatar) && !this.takenAvatars().includes(m.avatar) ? m.avatar : AVATARS.find((a) => !this.takenAvatars().includes(a));
      const name = String(m.name ?? "").trim().slice(0, 14) || "Pemain";
      const p = { pid: randomUUID(), name, avatar, color: COLORS[this.players.size % COLORS.length], stars: 0, ws, online: true };
      this.players.set(p.pid, p);
      send(ws, { t: "you", player: publicPlayer(p) });
      this.tvEvent({ t: "joined", player: publicPlayer(p) });
      this.broadcast();
      return;
    }
    if (!me) return;
    if (m.t === "start") this.start(m.game);
    else if (m.t === "lobby") this.toLobby();
    else if (this.game) this.game.onPad(me, m);
  }

  // ---------- alur ----------
  start(gameId) {
    if (this.phase !== "lobby" && this.phase !== "end") return;
    if (![...this.players.values()].some((p) => p.online)) return;
    const G = GAMES[gameId] ?? GAMES[this.gameId];
    this.gameId = G.info.id;
    for (const p of this.players.values()) p.stars = 0;
    this.game?.stop?.();
    this.game = new G(this);
    this.game.init();
  }

  toLobby() {
    this.game?.stop?.();
    this.game = null;
    this.phase = "lobby";
    // pemain yang sudah lama terputus dibuang
    for (const [pid, p] of this.players) if (!p.online) this.players.delete(pid);
    this.broadcast();
  }

  destroy() {
    this.game?.stop?.();
    for (const p of this.players.values()) p.ws?.close();
    rooms.delete(this.code);
  }

  // ---------- kirim ----------
  onlinePlayers() {
    return [...this.players.values()].filter((p) => p.online);
  }

  /** Keadaan umum ke TV dan semua HP; tiap HP juga dapat tampilan khusus dari game (padView). */
  broadcast() {
    const players = [...this.players.values()].map(publicPlayer);
    const base = { t: "state", phase: this.phase, gameId: this.gameId, players };
    const tvView = this.game?.tvView?.() ?? null;
    send(this.tv, { ...base, view: tvView });
    for (const p of this.players.values()) send(p.ws, { ...base, view: this.game?.padView?.(p) ?? null });
  }

  /** Kejadian sesaat untuk TV (suara, animasi). */
  tvEvent(ev) {
    send(this.tv, { t: "event", ev });
  }

  padEvent(p, ev) {
    send(p.ws, { t: "event", ev });
  }

  /** Pesan cepat ke TV tanpa membungkus (mis. masukan kemiringan HP, puluhan kali per detik). */
  sendTv(obj) {
    send(this.tv, obj);
  }
}

function publicPlayer(p) {
  return { pid: p.pid, name: p.name, avatar: p.avatar, color: p.color, stars: p.stars, online: p.online };
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function parse(raw) {
  try {
    const m = JSON.parse(String(raw));
    return m && typeof m === "object" ? m : null;
  } catch {
    return null;
  }
}
