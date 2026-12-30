import { DurableObject } from "cloudflare:workers";
import { photos } from "./public/photos.js";
import { sizes } from "./public/engine.js";
import {
  addPlayer,
  budget,
  disconnect,
  expire,
  makeRoom,
  play,
  sync,
} from "./rooms.js";

const cleanupDelay = 600000;
const upgrades = budget(120, 60000);
const creations = budget(30, 60000);

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/healthz")
      return Response.json(
        { status: "ok" },
        {
          headers: {
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
          },
        },
      );
    if (url.pathname !== "/ws") return new Response(null, { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response(null, { status: 426 });
    const origin = request.headers.get("Origin");
    if (origin !== url.origin && origin !== "https://jiggy-seven.vercel.app")
      return new Response(null, { status: 401 });
    const join = url.searchParams.get("room");
    if (join !== null && !/^[A-F0-9]{6}$/.test(join))
      return new Response(null, { status: 400 });
    if (!upgrades() || (!join && !creations()))
      return new Response(null, { status: 429 });
    // Decide the destination before upgrading. Only the edge chooses new codes.
    const code = join ?? crypto.randomUUID().slice(0, 6).toUpperCase();
    url.searchParams.set("code", code);
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(
      new Request(url, request),
    );
  },
};

// Store one snapshot per room. Shared boards are written once. WebSockets,
// transient locks and cursors never go into the SQLite snapshot.
export class PuzzleRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.clients = new Map();
    this.next = Infinity;
    if (
      this.sql
        .exec("SELECT name FROM sqlite_master WHERE name='game'")
        .toArray().length
    ) {
      const row = this.sql
        .exec("SELECT data FROM game WHERE id=1")
        .toArray()[0];
      if (row) {
        const r = (this.room = JSON.parse(row.data));
        r.locks = new Map();
        if (r.mode === "Together")
          for (const p of r.players) p.b = r.players[0].b;
      }
    }
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a) continue; // Superseded socket awaiting its close event.
      this.track(ws, a);
      if (!a.token) continue;
      const p = this.room?.players.find((q) => q.token === a.token);
      if (!p) {
        ws.close(4001, "No longer in room");
        continue;
      }
      p.ws = ws;
      if (a.lock)
        this.room.locks.set(a.lock.key, {
          player: p,
          g: a.lock.g,
          until: a.lock.until,
        });
    }
    // A runtime restart can drop every connection without a close event.
    const r = this.room;
    if (
      r &&
      !r.start &&
      r.players.some((p, i) => !p.ws && (i || !r.hostUntil))
    ) {
      const now = Date.now();
      for (const p of [...r.players].reverse())
        if (!p.ws && (p !== r.players[0] || !r.hostUntil))
          disconnect(r, p, now);
      this.save();
      this.schedule();
    } else if (r && !r.empty && !r.players.some((p) => p.ws)) {
      this.room.empty = Date.now();
      this.save();
    }
  }
  track(ws, a) {
    this.clients.set(ws, {
      a,
      messages: budget(80, 1000),
      actions: budget(24, 1000),
    });
  }
  save() {
    const { locks, players, ...r } = this.room;
    const data = JSON.stringify({
      ...r,
      players: players.map(({ ws, last, b, ...p }, i) => ({
        ...p,
        b: i && r.mode === "Together" ? undefined : b,
      })),
    });
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS game(id INTEGER PRIMARY KEY, data TEXT NOT NULL)",
    );
    this.sql.exec("INSERT OR REPLACE INTO game(id,data) VALUES(1,?)", data);
  }
  // One alarm for pending handshakes, expired grabs, timed finishes and cleanup.
  // An early alarm can be reused when a drag extends its lease.
  schedule() {
    const r = this.room;
    let at = Infinity;
    for (const { a } of this.clients.values())
      if (!a.token) at = Math.min(at, a.deadline);
    if (r) {
      if (r.hostUntil) at = Math.min(at, r.hostUntil);
      if (r.end && !r.done) at = Math.min(at, r.end);
      for (const l of r.locks.values()) at = Math.min(at, l.until);
      at = Math.min(
        at,
        r.empty ? r.empty + cleanupDelay : Date.now() + 86400000,
      );
    }
    if (at < this.next) {
      this.next = at;
      this.ctx.storage.setAlarm(at);
    }
  }
  fetch(request) {
    const params = new URL(request.url).searchParams;
    if (this.clients.size >= 16) return new Response(null, { status: 429 });
    const [client, ws] = Object.values(new WebSocketPair());
    const a = {
      code: params.get("code"),
      join: params.has("room"),
      deadline: Date.now() + 15000,
    };
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment(a);
    this.track(ws, a);
    this.schedule();
    return new Response(null, { status: 101, webSocket: client });
  }
  broadcast(save = true, changed) {
    const r = this.room;
    if (save) this.save();
    for (const p of r.players) {
      if (!p.ws) continue;
      const { a } = this.clients.get(p.ws);
      const entry = [...r.locks].find(([, l]) => l.player === p);
      if (!entry && !a.lock) continue;
      a.lock = entry
        ? { key: entry[0], g: entry[1].g, until: entry[1].until }
        : null;
      p.ws.serializeAttachment(a);
    }
    this.schedule();
    sync(r, changed);
  }
  webSocketMessage(ws, raw) {
    const c = this.clients.get(ws);
    if (!c || ws.readyState !== 1) return;
    if (typeof raw !== "string" || raw.length > 2048 || !c.messages())
      return ws.close(1008, "Message limit");
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    if (m.type !== "cursor" && m.type !== "social" && !c.actions())
      return ws.close(1008, "Action limit");
    const { a } = c;
    const now = Date.now();
    const fail = (error) => {
      ws.send(JSON.stringify({ error }));
      ws.close(1008, "Join rejected");
    };
    if (!a.token) {
      if (m.type === "check") {
        ws.send(JSON.stringify({ status: "ok" }));
        return ws.close(1000);
      }
      if (
        typeof m.token !== "string" ||
        !/^[a-f0-9]{32}$/.test(m.token) ||
        typeof m.name !== "string"
      )
        return fail("Invalid player");
      if (a.join) {
        if (
          m.code !== a.code ||
          !this.room ||
          (this.room.empty && now - this.room.empty >= cleanupDelay)
        )
          return fail("Room not found");
      } else {
        if (this.room) return fail("Try again");
        if (
          m.code ||
          !sizes.includes(m.n) ||
          !["Together", "Race", "Timed"].includes(m.mode) ||
          !Number.isInteger(m.img) ||
          m.img < 0 ||
          m.img >= 12 + photos.length
        )
          return fail("Cannot create room");
        this.room = makeRoom(a.code, m, now);
      }
      const r = this.room;
      expire(r, now, () => this.broadcast());
      const p = addPlayer(r, m);
      if (typeof p === "string") return fail(p);
      a.token = p.token;
      ws.serializeAttachment(a);
      p.ws = ws;
      r.empty = 0;
      return this.broadcast();
    }
    const r = this.room;
    const p = r?.players.find((q) => q.ws === ws);
    if (!p) return;
    expire(r, now, () => this.broadcast());
    play(r, p, m, now, (_, changed) =>
      this.broadcast(!["grab", "cancel", "resync"].includes(m.type), changed),
    );
    if ((m.type === "cursor" || m.type === "hold") && a.lock) {
      const held = r.locks.get(a.lock.key);
      if (held && held.until > a.lock.until) {
        a.lock.until = held.until;
        ws.serializeAttachment(a);
      }
    }
  }
  webSocketClose(ws, code) {
    // Complete the closing handshake so browser reconnects start immediately.
    if (ws.readyState === 2) ws.close(1000);
    this.clients.delete(ws);
    const r = this.room;
    const p = r?.players.find((q) => q.ws === ws);
    if (!p) return;
    disconnect(r, p, Date.now(), code === 4003);
    this.broadcast();
  }
  webSocketError(ws) {
    this.webSocketClose(ws);
    ws.close(1011, "Socket error");
  }
  async alarm() {
    this.next = Infinity;
    const now = Date.now();
    for (const [ws, { a }] of this.clients)
      if (!a.token && a.deadline <= now) {
        this.clients.delete(ws);
        ws.close(1008, "Join timeout");
      }
    const r = this.room;
    if (r?.empty && now - r.empty >= cleanupDelay) {
      this.room = null;
      await this.ctx.storage.deleteAll();
    } else if (r) expire(r, now, () => this.broadcast());
    this.schedule();
  }
}
