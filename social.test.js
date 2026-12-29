import test from "node:test";
import assert from "node:assert/strict";
import { addPlayer, makeRoom, play } from "./rooms.js";
import { cleanMessage } from "./public/social.js";

function match(mode = "Together") {
  const r = makeRoom("AB1234", { mode, img: 1, n: 5 }, 0);
  let updates = 0;
  const peers = Array.from({ length: 3 }, (_, i) => {
    const p = addPlayer(r, {
      name: "Player " + i,
      token: "seat" + i,
      social: i < 2 ? 1 : 0,
    });
    const packets = [];
    p.ws = { send: (data) => packets.push(JSON.parse(data)) };
    return {
      p,
      packets,
      send: (m) => play(r, p, { type: "social", ...m }, 1000, () => updates++),
    };
  });
  r.start = 100;
  return { r, peers, updates: () => updates };
}

test("Plain text is bounded, trimmed and cannot contain web links", () => {
  for (const s of [
    " ",
    "x".repeat(121),
    "https://example.org",
    "www.foo.net",
    "example.com",
    {},
    null,
  ])
    assert.equal(cleanMessage(s), "");
  assert.equal(cleanMessage("  Hi\n there!  "), "Hi there!");
  assert.equal(cleanMessage("x".repeat(120)).length, 120);
});

test("Chat never broadcasts game state or stores a transcript", () => {
  const {
    r,
    peers: [a, b, old],
    updates,
  } = match();
  const before = JSON.stringify(r);
  a.send({ kind: "text", text: " Team green ", from: 2, name: "Other" });
  a.send({ kind: "reaction", text: "👏" });
  a.send({ kind: "ping", x: 2.5, y: 4.9 });
  assert.equal(JSON.stringify(r), before);
  assert.equal(updates(), 0);
  assert.deepEqual(b.packets, [
    { event: { kind: "text", from: 0, text: "Team green" } },
    { event: { kind: "reaction", from: 0, text: "👏" } },
    { event: { kind: "ping", from: 0, x: 2.5, y: 4.9 } },
  ]);
  assert.equal(old.packets.length, 0);
  a.send({ kind: "text", text: "Too fast" });
  assert.ok(a.packets.at(-1).socialError);
  assert.equal(b.packets.length, 3);
  a.send({ type: "grab", id: 0 });
  a.send({ type: "drop", id: 0, x: 0, y: 0 });
  assert.equal(a.p.score, 1);
});

test("Only host can silence a player and mute expires on rematch", () => {
  const {
    r,
    peers: [a, b],
  } = match();
  b.send({ type: "moderate", index: 0, silenced: true });
  assert.ok(!a.p.silenced);
  a.send({ type: "moderate", index: 1, silenced: true });
  b.send({ kind: "text", text: "hidden" });
  assert.equal(a.packets.length, 0);
  assert.ok(b.packets[0].socialError);
  r.done = 900;
  a.send({ type: "rematch" });
  assert.ok(!b.p.silenced);
});

test("Reject invalid, out-of-round and competitive pointers", () => {
  for (const mode of ["Timed", "Race", "Together"]) {
    const {
      r,
      peers: [a, b],
    } = match(mode);
    a.send({ kind: "ping", x: -1, y: 1 });
    a.send({ kind: "ping", x: 5, y: 0 });
    if (mode !== "Together") a.send({ kind: "ping", x: 1, y: 1 });
    else a.send({ kind: "reaction", text: "fake" });
    r.done = 900;
    a.send({ kind: "text", text: "late" });
    assert.equal(b.packets.length, 0);
  }
});
