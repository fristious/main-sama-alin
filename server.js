// Main sama Alin: server game keluarga. TV membuka /tv (layar permainan), HP membuka / (stik).
// Di internet lewat https://fristious.my.id/main/ (Caddy membuang awalan /main); semua alamat di halaman relatif.
// Satu proses Node: berkas statis + WebSocket /ws. Semua keadaan permainan ada di memori (ruang hilang saat restart).
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { WebSocketServer } from "ws";
import { createRoom, rooms } from "./game/room.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT ?? 3090);
// Alamat kode QR mengikuti alamat yang dibuka TV:
// - lewat internet (https://fristious.my.id/main/tv) -> QR ke INTERNET_URL, HP bisa ikut dari mana saja;
// - lewat rumah (https://main.fristious.my.id/tv atau http://192.168.1.99:3090/tv) -> QR ke PUBLIC_URL (HTTPS rumah,
//   supaya sensor miring HP tetap jalan).
// Caddy meneruskan Host asli, jadi alamat dibedakan dari header Host permintaan TV.
const PUBLIC_URL = (process.env.PUBLIC_URL ?? `http://${lanIp()}:${PORT}`).replace(/\/$/, "");
const INTERNET_HOST = process.env.INTERNET_HOST ?? "fristious.my.id";
const INTERNET_URL = (process.env.INTERNET_URL ?? `https://${INTERNET_HOST}/main`).replace(/\/$/, "");
const joinBase = (req) => ((req.headers.host ?? "").split(":")[0].toLowerCase() === INTERNET_HOST ? INTERNET_URL : PUBLIC_URL);

function lanIp() {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal && a.address.startsWith("192.168.")) return a.address;
  }
  return "localhost";
}

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".m4a": "audio/mp4", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json",
  ".woff2": "font/woff2", ".webp": "image/webp", ".mp4": "video/mp4",
};

// Sidik isi berkas untuk alamat skrip/CSS di halaman (tv.js?v=1a2b3c4d). Cloudflare mengganti "no-cache" kita dengan
// max-age 4 jam untuk .js/.css, jadi tanpa ini TV/HP bisa memakai skrip lama berjam-jam setelah deploy.
const stamps = new Map(); // berkas -> {mtimeMs, v}
async function stamp(file) {
  try {
    const st = await stat(file);
    const hit = stamps.get(file);
    if (hit && hit.mtimeMs === st.mtimeMs) return hit.v;
    const v = createHash("sha1").update(await readFile(file)).digest("hex").slice(0, 8);
    stamps.set(file, { mtimeMs: st.mtimeMs, v });
    return v;
  } catch {
    return null;
  }
}
/** Tambahkan ?v=<sidik> ke src="x.js" / href="x.css" lokal di HTML. */
async function stampHtml(html) {
  const refs = [...new Set([...html.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css))"/g)].map((m) => m[1]))];
  for (const ref of refs) {
    const v = await stamp(path.join(PUBLIC, ref));
    if (v) html = html.replaceAll(`"${ref}"`, `"${ref}?v=${v}"`);
  }
  return html;
}

async function serveFile(res, file, extraHeaders = {}, req = null) {
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error("bukan berkas");
    // Aset besar yang jarang berubah (Phaser, emoji, suara, logo) disimpan browser 30 hari; halaman & skrip game selalu dicek ulang.
    const rel = path.relative(PUBLIC, file);
    const longCache = /^(vendor|emoji|sounds|alin|video)\//.test(rel) || /^logo\./.test(rel);
    const cache = longCache ? "public, max-age=2592000" : "no-cache";
    const headers = { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": cache, ...extraHeaders };
    if (path.extname(file) === ".html") {
      res.writeHead(200, headers);
      return res.end(await stampHtml(await readFile(file, "utf8")));
    }
    // Permintaan sebagian (Range): pemutar video di Safari/iOS dan sebagian browser TV mewajibkannya.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req?.headers.range ?? "");
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2]));
      let end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
      if (start > end || start >= st.size) {
        res.writeHead(416, { "Content-Range": `bytes */${st.size}` });
        return res.end();
      }
      res.writeHead(206, { ...headers, "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${st.size}`, "Content-Length": end - start + 1 });
      return createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, "Accept-Ranges": "bytes", "Content-Length": st.size });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Tidak ditemukan");
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const p = url.pathname;
  if (p === "/" || p === "/main") return serveFile(res, path.join(PUBLIC, "pad.html"));
  if (p === "/tv") return serveFile(res, path.join(PUBLIC, "tv.html"));
  if (p === "/qr.svg") {
    const room = url.searchParams.get("r") ?? "";
    const svg = await QRCode.toString(`${joinBase(req)}/?r=${encodeURIComponent(room)}`, { type: "svg", margin: 1, color: { dark: "#2b2140", light: "#ffffff" } });
    res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
    return res.end(svg);
  }
  if (p === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
  }
  // Berkas statis lain di public/ (tanpa keluar dari folder)
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  return serveFile(res, file, {}, req);
});

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024 });
wss.on("connection", (ws, req) => {
  const q = new URL(req.url ?? "/", "http://x").searchParams;
  ws.isAlive = true;
  ws.on("pong", () => (ws.isAlive = true));
  if (q.get("role") === "tv") {
    // TV: pakai ruang lama bila kodenya masih ada (TV dimuat ulang), selain itu buat ruang baru.
    const room = rooms.get((q.get("room") ?? "").toUpperCase()) ?? createRoom();
    room.attachTv(ws, joinBase(req));
  } else {
    const room = rooms.get((q.get("room") ?? "").toUpperCase());
    if (!room) {
      ws.send(JSON.stringify({ t: "error", code: "no-room", msg: "Ruang tidak ditemukan. Pindai lagi kode QR di TV." }));
      return ws.close();
    }
    room.attachPad(ws, q.get("pid") ?? "");
  }
});

// Putuskan koneksi mati (HP tidur, Wi-Fi putus) supaya pemain tampil "terputus" di TV.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);

server.listen(PORT, () => console.log(`Main sama Alin: QR rumah ${PUBLIC_URL}, QR internet ${INTERNET_URL}`));
