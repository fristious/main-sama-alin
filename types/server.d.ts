// Tambahan tipe untuk server (tsconfig.server.json)
import "ws";

declare module "ws" {
  interface WebSocket {
    /** detak jantung: false setelah ping, true lagi saat pong datang (server.js) */
    isAlive?: boolean;
  }
}
