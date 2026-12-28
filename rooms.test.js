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
