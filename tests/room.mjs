// Run against a local Jiggy server with node tests/room.mjs.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import WebSocket from "ws";
const clients = [];
const endpoint = process.env.TEST_WS_URL || "ws://localhost:3000";
const origin = process.env.TEST_ORIGIN;
if (origin) {
  const health = await fetch(
    new URL("/healthz", endpoint.replace(/^ws/, "http")),
  );
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });
  await new Promise((resolve, reject) => {
    const blocked = new WebSocket(endpoint, {
      origin: "https://unrelated.invalid",
    });
    blocked.on("open", () => {
      blocked.close();
      reject(Error("Unexpected origin accepted"));
    });
    blocked.on("error", (error) =>
      /401/.test(error.message) ? resolve() : reject(error),
    );
  });
  console.log("Health check and origin rejection passed");
}
async function join(code, token = randomBytes(16).toString("hex")) {
  const url = new URL(endpoint);
  if (code && url.pathname === "/ws") url.searchParams.set("room", code);
  const ws = new WebSocket(url, { origin });
  clients.push(ws);
  ws.token = token;
  ws.on("message", (data) => (ws.state = JSON.parse(data)));
  ws.on("open", () =>
    ws.send(
      JSON.stringify({
        code,
        name: "Player " + clients.length,
        token,
        img: 1,
        n: 3,
        mode: "Together",
      }),
    ),
  );
  await until(() => ws.state);
  return ws;
}
async function until(check) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail(check.toString());
}
const send = (ws, type, fields = {}) =>
  ws.send(JSON.stringify({ type, ...fields }));
try {
  const host = await join(),
    { code } = host.state;
  for (let i = 1; i < 8; i++) await join(code);
  const ninth = await join(code);
  assert.match(ninth.state.error, /full/);
  await until(() => host.state.scores.filter((q) => q.ready).length === 7);
  send(clients[1], "ready");
  await until(() => !host.state.scores[1].ready);
  send(host, "start");
  send(clients[1], "remove", { index: 2 });
  send(clients[1], "ready");
  await until(() => host.state.scores.filter((q) => q.ready).length === 7);
  assert.equal(host.state.start, 0);
  send(host, "remove", { index: 7 });
  await until(() => clients[7].readyState === 3);
  const guest = await join(code);
  await until(
    () => host.state.scores.length === 8 && host.state.scores[7].ready,
  );
  send(host, "start");
  await until(() => guest.state.start && Date.now() > guest.state.start);
  send(guest, "grab", { id: 0 });
  await until(() => host.state.locks.includes(0));
  const replacement = await join(code, guest.token);
  await until(() => guest.readyState === 3);
  assert.equal(replacement.state.me, 7);
  assert.equal(replacement.state.scores.length, 8);
  assert.equal(replacement.state.scores[7].name, guest.state.scores[7].name);
  assert.equal(replacement.state.start, guest.state.start);
  assert.deepEqual(replacement.state.owners, []);
  await until(() => !host.state.locks.length);
  send(host, "grab", { id: 0 });
  send(host, "drop", { id: 0, x: 0, y: 0 });
  await until(() =>
    clients
      .slice(0, 7)
      .every((c) => c.state.scores[0].score === 1 && c.state.b[0].g === -1),
  );
  for (const [id, x, y] of [
    [1, 1, -1],
    [2, 2, -1],
    [3, 3, 0],
  ]) {
    send(host, "grab", { id });
    if (id === 2) {
      send(host, "snap", { id, x: x + 0.09, y });
      await until(() => {
        const { b, locks } = clients[1].state;
        return b[1].g === b[2].g && locks.includes(id);
      });
      assert.equal(clients[1].state.scores[0].score, 1);
    }
    send(host, "drop", { id, x, y });
    await until(() => !host.state.b[id].tray && !host.state.owners.length);
  }
  send(clients[1], "sweep");
  await until(() =>
    clients
      .slice(0, 7)
      .every(
        ({ state: { b } }) =>
          b[3].tray &&
          !b[1].tray &&
          !b[2].tray &&
          b[1].g === b[2].g &&
          b[1].y === -1 &&
          b[2].y === -1,
      ),
  );
  console.log(
    "Room capacity, permissions, readiness, lock recovery and shared scoring passed",
  );
} finally {
  for (const c of clients) c.close();
}
