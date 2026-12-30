import test from "node:test";
import assert from "node:assert/strict";
import { addPlayer, disconnect, makeRoom, play } from "./rooms.js";

test("Only returning guests need to confirm for a rematch", () => {
  const r = makeRoom("ABCDEF", { mode: "Together", img: 1, n: 3 }, 1);
  function join(name) {
    const p = addPlayer(r, { name, token: name });
    p.ws = {};
    return p;
  }
  const host = join("Host");
  const act = (p, type) => play(r, p, { type }, 10, () => {});
  const guest = join("Guest");
  assert.equal(guest.ready, true);
  act(host, "start");
  assert.ok(r.start);
  r.done = 5000;
  act(host, "rematch");
  assert.equal(guest.ready, false);
  disconnect(r, guest, 6000);
  const returning = join("Guest");
  assert.equal(returning.ready, false);
  assert.equal(join("New player").ready, true);
  act(host, "start");
  assert.equal(r.start, 0);
  act(returning, "ready");
  act(host, "start");
  assert.ok(r.start);
});

import { sync, expire } from "./rooms.js";
for (const mode of ["Together", "Race", "Timed"]) {
  test(
    mode + " holds stay valid for 45 seconds, then abandoned pieces expire",
    () => {
      const r = makeRoom("AB1234", { mode, img: 2, n: 3 }, 0);
      const p = addPlayer(r, { token: "owner", name: "owner" });
      p.ws = {};
      r.start = 1;
      const action = (type, id, time) =>
        play(r, p, { type, id, x: 0, y: 0 }, time, () => {});
      action("grab", 0, 100);
      for (let i = 1; i <= 9; i++) {
        expire(r, 100 + i * 5000, () => {});
        action("hold", 0, 100 + i * 5000);
      }
      action("drop", 0, 45200);
      assert.equal(p.score, 1);
      action("grab", 1, 45300);
      expire(r, 60400, () => {});
      assert.equal(r.locks.size, 0);
    },
  );
}

test("Picture readiness and revision recovery preserve a shared 400-piece board", () => {
  const r = makeRoom("ABCDEF", { mode: "Together", img: 4, n: 20 }, 0);
  let bytes = 0,
    client,
    revision;
  for (let i = 0; i < 8; i++) {
    const p = addPlayer(r, {
      token: String(i),
      name: "Player " + i,
      patches: 1,
    });
    p.ws = {
      send(s) {
        bytes += Buffer.byteLength(s);
        if (i) return;
        const m = JSON.parse(s);
        if (m.b) {
          client = m.b;
          assert.equal(m.rev, 1);
        } else {
          assert.equal(m.rev, revision + 1);
          for (const [id, x, y, g, tray] of m.changes)
            Object.assign(client[id], { x, y, g, tray });
        }
        revision = m.rev;
      },
    };
  }
  const host = r.players[0];
  sync(r);
  play(r, host, { type: "start" }, 1, sync);
  assert.equal(r.start, 0);
  for (const p of r.players) play(r, p, { type: "loaded" }, 1, sync);
  play(r, host, { type: "start" }, 1, sync);
  assert.equal(r.start, 3001);
  bytes = 0;
  for (let id = 0; id < 400; id++) {
    for (const type of ["grab", "drop"])
      play(
        r,
        host,
        { type, id, x: id % 20, y: Math.floor(id / 20) },
        5000,
        sync,
      );
  }
  assert.deepEqual(client, host.b);
  assert.equal(host.score, 400);
  assert.ok(bytes < 21000000);
  console.log("400 pieces, eight seats, total update bytes", bytes);
  play(r, host, { type: "resync" }, 5100, sync);
  assert.equal(revision, 1);
  assert.deepEqual(client, host.b);
});

test("A lobby host can return before handoff and guests cannot take control", () => {
  const r = makeRoom("ABCDEF", { mode: "Together", img: 1, n: 3 }, 1);
  const join = (name) =>
    Object.assign(addPlayer(r, { name, token: name }), { ws: {} });
  const host = join("Host");
  const guest = join("Guest");
  const sync = () => {};
  disconnect(r, host, 100);
  play(
    r,
    guest,
    { type: "settings", mode: "Race", n: 3, minutes: 1 },
    200,
    sync,
  );
  play(r, guest, { type: "start" }, 300, sync);
  assert.equal(r.mode, "Together");
  assert.ok(!r.start);
  expire(r, 90099, sync);
  assert.equal(join("Host"), host);
  expire(r, 90100, sync);
  assert.deepEqual(r.players, [host, guest]);
  disconnect(r, host, 91000);
  let updates = 0;
  expire(r, 181000, () => updates++);
  assert.equal(updates, 1);
  assert.deepEqual(r.players, [guest]);
  join("Host");
  assert.equal(r.players[0], guest);
  disconnect(r, guest, 182000, true);
  assert.equal(r.players[0].name, "Host");
});

test("Full takes precedence over started for new players only", () => {
  const r = makeRoom("ABCDEF", { mode: "Together", img: 1, n: 3 }, 1);
  const join = (token) => addPlayer(r, { name: token, token });
  const host = join("Host");
  join("Guest");
  r.start = 100;
  assert.equal(join("Late"), "Already playing");
  r.start = 0;
  for (let i = 2; i < 8; i++) join(String(i));
  assert.equal(join("Late"), "Room full");
  r.start = 100;
  assert.equal(join("Late"), "Room full");
  assert.equal(join("Host"), host);
});
