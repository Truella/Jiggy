import { cleanMessage, reactions } from "./public/social.js";
import {
  sweep,
  undoSweep,
  board,
  drop,
  snap,
  sizes,
  scatter,
  returnPieces,
} from "./public/engine.js";
function resetBoards(r) {
  r.seed = Date.now();
  for (const [i, p] of r.players.entries()) {
    p.b = i && r.mode === "Together" ? r.players[0].b : board(r.n, r.seed);
    p.score = 0;
  }
}
function release(r, p) {
  for (const [key, v] of r.locks) if (v.player === p) r.locks.delete(key);
}
// A socket starts with a snapshot, including after a Worker wakes up.
// Only coordinates, membership and group can change within one board.
const baselines = new WeakMap();
function packet(p) {
  if (!p.patches) return { b: p.b };
  const last = baselines.get(p.ws);
  const full = last?.board !== p.b;
  const prev = full ? [] : last.values;
  const changes = [];
  for (const q of p.b) {
    const old = prev[q.id];
    if (
      old &&
      old[1] === q.x &&
      old[2] === q.y &&
      old[3] === q.g &&
      old[4] === q.tray
    )
      continue;
    const entry = [q.id, q.x, q.y, q.g, q.tray];
    prev[q.id] = entry;
    if (!full) changes.push(entry);
  }
  const rev = full ? 1 : last.rev + 1;
  baselines.set(p.ws, { board: p.b, values: prev, rev });
  return full ? { b: p.b, rev } : { changes, rev };
}
function sync(r, changed) {
  const scores = r.players.map((p) => ({
    name: p.name,
    score: p.score,
    online: !!p.ws,
    ready: !!p.ready,
    loading: !!p.loading,
    silenced: p.silenced || undefined,
  }));
  for (const p of r.players) {
    if (!p.ws) continue;
    if (p.ws.bufferedAmount > 1024 * 1024) {
      if (p.ws.terminate) p.ws.terminate();
      else p.ws.close(4010, "Slow connection");
      continue;
    }
    const locks = [...r.locks.values()]
      .filter((v) => v.player !== p && v.player.b === p.b)
      .map((v) => v.g);
    p.ws.send(
      JSON.stringify({
        code: r.code,
        social: p.social || undefined,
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
        ...(!changed || changed.b === p.b ? packet(p) : {}),
      }),
    );
  }
}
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
// The live channel has no history. Only send to clients that negotiated it.
// A burst of three events is followed by one new allowance every two seconds.
const socialLimits = new WeakMap();
function relay(r, p, m) {
  const fail = (reason) => p.ws.send(JSON.stringify({ socialError: reason }));
  if (p.silenced) return fail("The host muted your chat for this round.");
  if (!socialLimits.has(p)) socialLimits.set(p, budget(3, 6000));
  if (!socialLimits.get(p)())
    return fail("Give others a moment. Try again in a few seconds.");
  const event = { from: r.players.indexOf(p), kind: m.kind };
  if (event.kind === "ping") {
    if (
      r.mode !== "Together" ||
      ![m.x, m.y].every((v) => Number.isFinite(v) && v >= 0 && v < r.n)
    )
      return;
    event.x = m.x;
    event.y = m.y;
  } else if (event.kind === "reaction") {
    if (!reactions.includes(m.text)) return;
    event.text = m.text;
  } else if (event.kind === "text") {
    event.text = cleanMessage(m.text);
    if (!event.text) return fail("Send 1–120 characters without links.");
  } else return;
  const data = JSON.stringify({ event });
  for (const q of r.players)
    if (q.social && q.ws && (q.ws.bufferedAmount ?? 0) < 65536) q.ws.send(data);
}
function play(r, p, m, now, sync) {
  if (m.type === "resync") {
    baselines.delete(p.ws);
    sync(r, p);
    return;
  }
  if (m.type === "loaded" && p.loading) {
    p.loading = false;
    sync(r);
    return;
  }
  const host = r.start ? r.players.find((q) => q.ws) : r.players[0];
  if (m.type === "rematch" && r.done && p === host) {
    // A returning guest still needs to confirm if they reopen the lobby.
    r.previousRound = r.players.map((q) => q.token);
    r.players = r.players.filter((q) => q.ws);
    for (const guest of r.players) {
      guest.ready = false;
      delete guest.silenced;
    }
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
      peer?.close(4001, "Removed by host");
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
    !r.players.some((q) => q.loading) &&
    r.players.slice(1).every((q) => q.ready)
  ) {
    delete r.previousRound;
    r.start = now + 3000;
    r.end = r.mode === "Timed" ? r.start + r.minutes * 60000 : 0;
    sync(r);
    return;
  }
  if (!r.start || now < r.start || r.done || (r.end && now >= r.end)) return;
  if (m.type === "social" || m.type === "moderate") {
    if (!p.social || !p.ws || !r.players.includes(p)) return;
    if (m.type === "social") return relay(r, p, m);
    const target = Number.isInteger(m.index) && r.players[m.index];
    if (
      host === p &&
      target &&
      target !== p &&
      typeof m.silenced === "boolean" &&
      !!target.silenced !== m.silenced
    ) {
      target.silenced = m.silenced;
      sync(r);
    }
    return;
  }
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
      if (q !== p && q.ws && (q.ws.bufferedAmount ?? 0) < 65536)
        q.ws.send(data);
    return;
  }
  const lockKey = (g) =>
    (r.mode === "Together" ? "all" : r.players.indexOf(p)) + ":" + g;
  const locked = (g) => r.locks.has(lockKey(g));
  if (m.type === "undoSweep" || m.type === "sweep" || m.type === "scatter") {
    if (m.type === "undoSweep") {
      if (!undoSweep(p.b, p, locked))
        return p.ws.send(JSON.stringify({ denied: "undoSweep" }));
    } else if (m.type === "sweep") {
      const swept = sweep(p.b, p, locked);
      if (p.patches) p.ws.send(JSON.stringify({ swept }));
    } else scatter(p.b, m.id, locked);
    sync(r, p);
    return;
  }
  const piece = Number.isInteger(m.id) && p.b[m.id];
  if (!piece || piece.g < 0) return;
  const g = piece.g,
    key = lockKey(g);
  if (m.type === "hold") {
    const lock = r.locks.get(key);
    if (lock?.player === p && lock.until > now) lock.until = now + 15000;
    return;
  }
  if (m.type === "grab" && !r.locks.has(key)) {
    release(r, p);
    r.locks.set(key, { player: p, g, until: now + 15000 });
  } else if (m.type === "snap") {
    const held = r.locks.get(key);
    if (
      held?.player !== p ||
      held.until <= now ||
      !snap(p.b, m.id, m.x, m.y, locked)
    )
      return;
    held.until = now + 15000;
  } else if (
    ["drop", "return", "cancel"].includes(m.type) &&
    r.locks.get(key)?.player === p &&
    r.locks.get(key).until > now
  ) {
    release(r, p);
    if (m.type === "return") returnPieces(p.b, g);
    if (m.type === "drop") p.score += drop(p.b, m.id, m.x, m.y, locked);
    if (p.b.every((q) => q.g < 0)) r.done = now;
  } else {
    if (["grab", "snap", "drop", "return"].includes(m.type) && p.patches)
      p.ws.send(JSON.stringify({ denied: m.type, id: m.id }));
    return;
  }
  sync(r, p);
}
function expire(r, now, sync) {
  let dirty = false;
  if (r.hostUntil && now >= r.hostUntil) {
    delete r.hostUntil;
    if (!r.start && !r.players[0]?.ws) r.players.shift();
    dirty = true;
  }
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
const HOST_GRACE_MS = 90_000;
function disconnect(r, p, now, left = false) {
  p.ws = null;
  release(r, p);
  if (!r.start) {
    if (!left && p === r.players[0]) r.hostUntil = now + HOST_GRACE_MS;
    else r.players.splice(r.players.indexOf(p), 1);
  }
  if (!r.players.some((q) => q.ws)) r.empty = now;
}
function addPlayer(r, m) {
  const found = r.players.find((q) => q.token === m.token);
  if (found?.ws) {
    // The player secret proves ownership even when a suspended tab still
    // has a socket. Detach it before close can trigger any cleanup.
    const previous = found.ws;
    found.ws = null;
    release(r, found);
    previous.serializeAttachment?.(null);
    previous.close(4001, "Room moved to another tab");
  }
  if (!found && r.players.length >= 8) return "Room full";
  if (!found && r.start) return "Already playing";
  if (found && found === r.players[0]) delete r.hostUntil;
  const p = found || {
    name: m.name.trim().slice(0, 18) || "Guest " + (r.players.length + 1),
    token: m.token,
    ready: r.players.length > 0 && !r.previousRound?.includes(m.token),
    score: 0,
    b:
      r.mode === "Together" && r.players.length
        ? r.players[0].b
        : board(r.n, r.seed),
  };
  p.social = m.social === 1;
  p.patches = m.patches === 1;
  p.loading = p.patches && !r.start;
  if (!found) r.players.push(p);
  return p;
}
function makeRoom(code, m, now) {
  return {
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
}
export { play, sync, expire, disconnect, addPlayer, makeRoom, budget };
