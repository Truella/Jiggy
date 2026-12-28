// Start two separate local Worker runtimes over the same SQLite data.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { unstable_dev } from "wrangler";
import WebSocket from "ws";

const persistTo = await mkdtemp(join(tmpdir(), "jiggy-"));
const tokens = Array.from({ length: 2 }, () => randomBytes(16).toString("hex"));
const boot = () =>
  unstable_dev("worker.js", {
    config: "wrangler.jsonc",
    persistTo,
    persist: true,
    local: true,
    port: 0,
    logLevel: "error",
    experimental: {
      disableExperimentalWarning: true,
      watch: false,
      disableDevRegistry: true,
    },
  });
let worker;
const clients = [];
async function until(test) {
  for (let i = 0; i < 250; i++) {
    if (test()) return;
    await sleep(20);
  }
  assert.fail(String(test));
}
function send(ws, m) {
  ws.send(JSON.stringify(m));
}
async function connect(i, code, mode) {
  const host = "127.0.0.1:" + worker.port;
  const ws = new WebSocket(
    "ws://" + host + "/ws" + (code ? "?room=" + code : ""),
    { origin: "http://" + host },
  );
  clients.push(ws);
  ws.on("open", () =>
    send(ws, { code, mode, img: 1, n: 20, name: "P" + i, token: tokens[i] }),
  );
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    ws.state = { ...ws.state, ...m };
  });
  await until(() => ws.state);
  assert.ok(!ws.state.error, ws.state.error);
  return ws;
}
async function shutdown() {
  for (const ws of clients.splice(0)) ws.terminate();
  await worker?.stop();
  worker = null;
}
try {
  worker = await boot();
  const games = [];
  for (const mode of ["Together", "Timed"]) {
    const a = await connect(0, undefined, mode),
      code = a.state.code,
      b = await connect(1, code);
    send(b, { type: "ready" });
    await until(() => a.state.scores[1]?.ready);
    send(a, { type: "start" });
    games.push({ a, b, code, mode });
  }
  for (const { a, b, mode } of games) {
    await until(() => a.state.start && Date.now() > a.state.start);
    send(a, { type: "grab", id: 0 });
    send(a, { type: "drop", id: 0, x: 0, y: 0 });
    await until(() => b.state.scores[0].score === 1);
    assert.equal(b.state.b[0].tray, mode !== "Together");
  }
  await shutdown();
  worker = await boot();
  for (const { code, mode, a: old } of games) {
    const a = await connect(0, code),
      b = await connect(1, code);
    assert.equal(a.state.start, old.state.start);
    assert.equal(a.state.end, old.state.end);
    assert.equal(a.state.scores[0].score, 1);
    assert.equal(a.state.b[0].g, -1);
    assert.equal(b.state.b[0].tray, mode !== "Together");
    send(b, { type: "grab", id: 1 });
    send(b, { type: "drop", id: 1, x: 1, y: 0 });
    await until(() => a.state.scores[1].score === 1);
    assert.equal(a.state.b[1].tray, mode !== "Together");
  }
  console.log(
    "400-piece shared and timed rooms recovered across a Worker restart",
  );
} finally {
  await shutdown();
  await rm(persistTo, { recursive: true, force: true });
}
