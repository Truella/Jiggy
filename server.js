import { photos } from "./public/photos.js";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { WebSocketServer } from "ws";
import { board, drop, sizes, scatter, returnPieces } from "./public/engine.js";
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
function resetBoards(r) {
  r.seed = Date.now();
  for (const [i, p] of r.players.entries()) {
    p.b = i && r.mode === "Together" ? r.players[0].b : board(r.n, r.seed);
    p.ready = false;
    p.score = 0;
  }
}
function release(r, p) {
  for (const [key, v] of r.locks) if (v.player === p) r.locks.delete(key);
}
function sync(r, changed) {
  const scores = r.players.map((p) => ({
    name: p.name,
    score: p.score,
    online: !!p.ws,
    ready: !!p.ready,
  }));
  for (const p of r.players) {
    if (!p.ws) continue;
    if (p.ws.bufferedAmount > 1024 * 1024) {
      p.ws.terminate();
      continue;
    }
    const locks = [...r.locks.values()]
      .filter((v) => v.player !== p && v.player.b === p.b)
      .map((v) => v.g);
    p.ws.send(
      JSON.stringify({
        code: r.code,
        me: r.players.indexOf(p),
        scores,
        minutes: r.minutes,
        owners: [...r.locks.values()]
          .filter((v) => v.player.b === p.b)
          .map((v) => [v.g, r.players.indexOf(v.player)]),
        locks,
        mode: r.mode,
        img: r.img,
        n: r.n,
        start: r.start,
        end: r.end,
        now: Date.now(),
        done: r.done,
        b: !changed || changed.b === p.b ? p.b : undefined,
      }),
    );
  }
}
// Render supplies its public URL. Local development keeps same-host LAN access.
const origins = new Set(
  (process.env.JIGGY_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);
if (process.env.RENDER_EXTERNAL_URL)
  origins.add(new URL(process.env.RENDER_EXTERNAL_URL).origin);
function budget(limit, period) {
  let tokens = limit,
    previous = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(limit, tokens + ((now - previous) * limit) / period);
    previous = now;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
}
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
    if (m.type !== "cursor" && !actions())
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
        r = {
          code,
          n: m.n,
          img: m.img,
          mode: m.mode,
          seed: now,
          minutes: 5,
          players: [],
          locks: new Map(),
          start: 0,
        };
        rooms.set(code, r);
      }
      const found = r.players.find((q) => q.token === m.token);
      if (found?.ws) return fail("Already connected");
      if (!found && (r.start || r.players.length >= 8))
        return fail("Room full or in progress");
      p = found || {
        name: m.name.trim().slice(0, 18) || "Guest " + (r.players.length + 1),
        token: m.token,
        score: 0,
        b:
          r.mode === "Together" && r.players.length
            ? r.players[0].b
            : board(r.n, r.seed),
      };
      if (!found) r.players.push(p);
      clearTimeout(joinTimeout);
      roomLog(req, m.code ? "joined" : "created");
      p.ws = ws;
      r.empty = 0;
      sync(r);
      return;
    }
    if (p.ws !== ws) return;
    const host = r.players.find((q) => q.ws);
    if (m.type === "rematch" && r.done && p === host) {
      r.players = r.players.filter((q) => q.ws);
      r.start = r.end = r.done = 0;
      r.locks.clear();
      resetBoards(r);
      sync(r);
      return;
    }
    if (!r.start) {
      if (m.type === "ready") {
        p.ready = !p.ready;
        sync(r);
        return;
      }
      if (p !== host) return;
      if (
        m.type === "remove" &&
        Number.isInteger(m.index) &&
        m.index > 0 &&
        r.players[m.index]
      ) {
        const [removed] = r.players.splice(m.index, 1);
        const peer = removed.ws;
        removed.ws = null;
        peer.close(4001, "Removed by host");
        sync(r);
        return;
      }
      if (
        m.type === "settings" &&
        sizes.includes(m.n) &&
        ["Together", "Race", "Timed"].includes(m.mode) &&
        [1, 3, 5, 10, 15].includes(m.minutes)
      ) {
        r.n = m.n;
        r.mode = m.mode;
        r.minutes = m.minutes;
        resetBoards(r);
        sync(r);
        return;
      }
    }
    if (
      m.type === "start" &&
      r.players[0] === p &&
      !r.start &&
      r.players.length >= 2 &&
      r.players.slice(1).every((q) => q.ready)
    ) {
      r.start = now + 3000;
      r.end = r.mode === "Timed" ? r.start + r.minutes * 60000 : 0;
      sync(r);
      return;
    }
    if (!r.start || now < r.start || r.done || (r.end && now >= r.end)) return;
    if (m.type === "cursor") {
      if (
        r.mode !== "Together" ||
        now - p.last < 40 ||
        (m.id != null && !Number.isInteger(m.id)) ||
        ![m.x, m.y].every((v) => Number.isFinite(v) && Math.abs(v) < 100)
      )
        return;
      p.last = now;
      const lock = r.locks.get("all:" + p.b[m.id]?.g);
      const held =
        lock?.player === p && lock.until > now && Number.isInteger(m.id);
      if (held) lock.until = now + 15000;
      const data = JSON.stringify({
        cursor: r.players.indexOf(p),
        x: m.x,
        y: m.y,
        id: held ? m.id : null,
      });
      for (const q of r.players)
        if (q !== p && q.ws && q.ws.bufferedAmount < 65536) q.ws.send(data);
      return;
    }
    const lockKey = (g) =>
      (r.mode === "Together" ? "all" : r.players.indexOf(p)) + ":" + g;
    const locked = (g) => r.locks.has(lockKey(g));
    if (m.type === "sweep" || m.type === "scatter") {
      if (m.type === "sweep") returnPieces(p.b, null, locked);
      else scatter(p.b, m.id, locked);
      sync(r, p);
      return;
    }
    const piece = Number.isInteger(m.id) && p.b[m.id];
    if (!piece || piece.g < 0) return;
    const g = piece.g,
      key = lockKey(g);
    if (m.type === "grab" && !r.locks.has(key)) {
      release(r, p);
      r.locks.set(key, { player: p, g, until: now + 15000 });
    } else if (
      ["drop", "return", "cancel"].includes(m.type) &&
      r.locks.get(key)?.player === p &&
      r.locks.get(key).until > now
    ) {
      release(r, p);
      if (m.type === "return") returnPieces(p.b, g);
      if (m.type === "drop") p.score += drop(p.b, m.id, m.x, m.y, locked);
      if (p.b.every((q) => q.g < 0)) r.done = now;
    } else return;
    sync(r, p);
  });
  ws.on("close", (code) => {
    roomLog(req, "closed_" + code);
    clearTimeout(joinTimeout);
    if (!p || p.ws !== ws) return;
    p.ws = null;
    release(r, p);
    if (!r.start) r.players.splice(r.players.indexOf(p), 1);
    if (!r.players.some((q) => q.ws)) r.empty = Date.now();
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
    let dirty = false;
    for (const [k, v] of r.locks)
      if (v.until <= now) {
        r.locks.delete(k);
        dirty = true;
      }
    if (r.end && !r.done && now >= r.end) {
      r.done = r.end;
      dirty = true;
    }
    if (dirty) sync(r);
  }
}, 500);
server.listen(Number(process.env.PORT || 3000), "0.0.0.0");
