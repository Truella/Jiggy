import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { WebSocketServer } from "ws";
import { board, drop, sizes } from "./public/engine.js";
const rooms = new Map();
const server = createServer(async (req, res) => {
  let file = req.url.split("?")[0].slice(1) || "index.html";
  const mime = {
    html: "text/html",
    js: "text/javascript",
    css: "text/css",
    svg: "image/svg+xml",
    webp: "image/webp",
    woff2: "font/woff2",
    webmanifest: "application/manifest+json",
  };
  try {
    if (!/^[\w-]+\.\w+$/.test(file)) throw Error();
    const data = await readFile("public/" + file);
    res.writeHead(200, {
      "Content-Type": mime[file.split(".")[1]] || "text/plain",
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
function release(r, p) {
  for (const [key, v] of r.locks) if (v.player === p) r.locks.delete(key);
}
function sync(r, changed) {
  const scores = r.players.map((p) => ({
    name: p.name,
    score: p.score,
    online: !!p.ws,
  }));
  for (const p of r.players) {
    if (!p.ws) continue;
    const locks = [...r.locks.values()]
      .filter((v) => v.player !== p && v.player.b === p.b)
      .map((v) => v.g);
    p.ws.send(
      JSON.stringify({
        code: r.code,
        me: r.players.indexOf(p),
        scores,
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
new WebSocketServer({ server, maxPayload: 2048 }).on("connection", (ws) => {
  let r, p;
  function fail(error) {
    ws.send(JSON.stringify({ error }));
  }
  ws.on("message", (raw) => {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    const now = Date.now();
    if (!p) {
      if (
        typeof m.token !== "string" ||
        !/^[a-f0-9]{32}$/.test(m.token) ||
        typeof m.name !== "string"
      )
        return fail("Invalid player");
      if (m.code) {
        r = rooms.get(m.code);
        if (!r) return fail("Room not found");
      } else {
        if (
          rooms.size >= 100 ||
          !sizes.includes(m.n) ||
          !["Together", "Race", "Timed"].includes(m.mode) ||
          !Number.isInteger(m.img) ||
          m.img < 0 ||
          m.img >= 12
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
      p.ws = ws;
      r.empty = 0;
      sync(r);
      return;
    }
    if (
      m.type === "start" &&
      r.players[0] === p &&
      !r.start &&
      r.players.length >= 2
    ) {
      r.start = now + 3000;
      r.end = r.mode === "Timed" ? r.start + 300000 : 0;
      sync(r);
      return;
    }
    if (!r.start || now < r.start || r.done || (r.end && now >= r.end)) return;
    const piece = Number.isInteger(m.id) && p.b[m.id];
    if (!piece || piece.g < 0) return;
    const g = piece.g,
      key = (r.mode === "Together" ? "all" : r.players.indexOf(p)) + ":" + g;
    if (m.type === "grab" && !r.locks.has(key)) {
      release(r, p);
      r.locks.set(key, { player: p, g, until: now + 15000 });
    } else if (m.type === "drop" && r.locks.get(key)?.player === p) {
      release(r, p);
      p.score += drop(p.b, m.id, m.x, m.y, (k) => r.locks.has("all:" + k));
      if (p.b.every((q) => q.g < 0)) r.done = now;
    } else return;
    sync(r, p);
  });
  ws.on("close", () => {
    if (!p) return;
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
server.listen(process.env.PORT || 3000);
