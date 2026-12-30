import {
  play,
  sync,
  expire,
  disconnect,
  addPlayer,
  makeRoom,
  budget,
} from "./rooms.js";
import { sizes } from "./public/engine.js";
import { photos } from "./public/photos.js";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { WebSocketServer } from "ws";
const rooms = new Map();
// Only emit generated references and fixed event names. Never log room
// codes, player tokens, nicknames, raw URLs or client payloads.
function roomLog(req, event) {
  const ref = /[?&]ref=([a-f0-9]{8})(?:&|$)/.exec(req.url)?.[1] || "none";
  console.info(JSON.stringify({ service: "rooms", ref, event }));
}
const server = createServer(async (req, res) => {
  if (req.url.split("?")[0] === "/healthz") {
    if (req.url.includes("?ref=")) roomLog(req, "health");
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    });
    return res.end('{"status":"ok"}');
  }
  let file = req.url.split("?")[0].slice(1) || "index.html";
  const mime = {
    html: "text/html",
    js: "text/javascript",
    json: "application/json",
    css: "text/css",
    svg: "image/svg+xml",
    webp: "image/webp",
    woff2: "font/woff2",
    webmanifest: "application/manifest+json",
  };
  try {
    if (!/^[\w-]+\.\w+$/.test(file)) throw Error();
    const data = await readFile(
      file === "qr.js"
        ? "node_modules/qrcode-generator/dist/qrcode.mjs"
        : "public/" + file,
    );
    res.writeHead(200, {
      "Content-Type": mime[file.split(".")[1]] || "text/plain",
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
// Render supplies its public URL. Local development keeps same-host LAN access.
const origins = new Set(
  (process.env.JIGGY_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);
if (process.env.RENDER_EXTERNAL_URL)
  origins.add(new URL(process.env.RENDER_EXTERNAL_URL).origin);
const upgrades = budget(120, 60000);
const creations = budget(30, 60000);
const sockets = new WebSocketServer({
  server,
  maxPayload: 2048,
  path: "/",
  verifyClient({ origin, req }) {
    if (
      origins.size
        ? !origins.has(origin)
        : origin &&
          origin !== "http://" + req.headers.host &&
          origin !== "https://" + req.headers.host
    ) {
      roomLog(req, "origin_rejected");
      return false;
    }
    if (sockets.clients.size >= 256 || !upgrades()) {
      roomLog(req, "connection_limit");
      return false;
    }
    return true;
  },
});
setInterval(() => {
  for (const ws of sockets.clients) {
    if (ws.waiting) {
      ws.terminate();
      continue;
    }
    ws.waiting = true;
    ws.ping();
  }
}, 15000);
sockets.on("connection", (ws, req) => {
  roomLog(req, "connected");
  ws.on("pong", () => (ws.waiting = false));
  let r, p;
  ws.on("error", () => ws.terminate());
  const joinTimeout = setTimeout(() => ws.terminate(), 15000);
  const messages = budget(80, 1000);
  const actions = budget(24, 1000);
  function fail(error) {
    roomLog(req, error);
    ws.send(JSON.stringify({ error }));
    ws.close(1008, "Join rejected");
  }
  ws.on("message", (raw, binary) => {
    if (ws.readyState !== 1) return;
    if (binary || !messages()) return ws.close(1008, "Message limit");
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    const now = Date.now();
    if (m.type !== "cursor" && m.type !== "social" && !actions())
      return ws.close(1008, "Action limit");
    if (!p) {
      if (m.type === "check") {
        roomLog(req, "check_ok");
        ws.send(JSON.stringify({ status: "ok" }));
        return ws.close(1000);
      }
      if (
        typeof m.token !== "string" ||
        !/^[a-f0-9]{32}$/.test(m.token) ||
        typeof m.name !== "string"
      )
        return fail("Invalid player");
      if (m.code) {
        if (typeof m.code !== "string" || !/^[A-F0-9]{6}$/.test(m.code))
          return fail("Invalid room code");
        r = rooms.get(m.code);
        if (!r) return fail("Room not found");
      } else {
        if (
          rooms.size >= 100 ||
          !sizes.includes(m.n) ||
          !["Together", "Race", "Timed"].includes(m.mode) ||
          !Number.isInteger(m.img) ||
          m.img < 0 ||
          m.img >= 12 + photos.length ||
          !creations()
        )
          return fail("Cannot create room");
        const code = randomBytes(3).toString("hex").toUpperCase();
        if (rooms.has(code)) return fail("Try again");
        r = makeRoom(code, m, now);
        rooms.set(code, r);
      }
      expire(r, now, sync);
      const result = addPlayer(r, m);
      if (typeof result === "string") return fail(result);
      p = result;
      clearTimeout(joinTimeout);
      roomLog(req, m.code ? "joined" : "created");
      p.ws = ws;
      r.empty = 0;
      sync(r);
      return;
    }
    if (p.ws !== ws) return;
    play(r, p, m, now, sync);
  });
  ws.on("close", (code) => {
    roomLog(req, "closed_" + code);
    clearTimeout(joinTimeout);
    if (!p || p.ws !== ws) return;
    disconnect(r, p, Date.now(), code === 4003);
    sync(r);
  });
});
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (r.empty && now - r.empty > 600000) {
      rooms.delete(r.code);
      continue;
    }
    expire(r, now, sync);
  }
}, 500);
server.listen(Number(process.env.PORT || 3000), "0.0.0.0");
