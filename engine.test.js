import test from "node:test";
import assert from "node:assert/strict";
import { sizes, board, drop, snap } from "./public/engine.js";
for (const n of sizes)
  test(n + "x" + n + " matching edges, groups, scoring and completion", () => {
    const b = board(n, 42);
    assert.deepEqual(b, board(n, 42));
    for (const p of b) {
      if (p.c) assert.equal(p.edges[3], -b[p.id - 1].edges[1]);
      if (p.r) assert.equal(p.edges[0], -b[p.id - n].edges[2]);
    }
    drop(b, 1, 1, 1);
    drop(b, 0, 0, 1);
    assert.equal(b[0].g, b[1].g);
    assert.equal(drop(b, 1, 1, 0), 2);
    assert.equal(drop(b, 0, 0, 0), 0);
    for (const p of b) drop(b, p.id, p.c, p.r);
    assert.ok(b.every((p) => p.g === -1));
  });

import { scatter, returnPieces } from "./public/engine.js";
for (const n of sizes)
  test("Loose pieces and tray actions " + n, () => {
    const b = board(n, 123);
    scatter(
      b,
      b.map((p) => p.id),
    );
    assert.equal(new Set(b.map((p) => [p.x, p.y].join())).size, b.length);
    assert.ok(
      b.every((p) => !p.tray && p.g === p.id && (p.x !== p.c || p.y !== p.r)),
    );
    returnPieces(b);
    assert.ok(b.every((p) => p.tray));
    assert.equal(drop(b, 0, 0, 0), 1);
    scatter(b, [0, 1, 1, 2, 3, -1], (g) => g === 3);
    assert.deepEqual(
      b.filter((p) => !p.tray).map((p) => p.id),
      [0, 1, 2],
    );
    returnPieces(b, null, (g) => g === 2);
    assert.equal(b[0].g, -1);
    assert.equal(b[2].tray, false);
    assert.equal(b[1].tray, true);
    returnPieces(b);
    drop(b, 1, 1, 1);
    drop(b, 2, 2, 1);
    assert.equal(b[1].g, b[2].g);
    returnPieces(b, b[1].g);
    assert.ok(b.slice(1).every((p) => p.tray && p.g === p.id));
  });

test("Off-grid bridges survive sweeping and score only on placement", () => {
  for (const n of sizes) {
    const b = board(n, 123);
    drop(b, 0, -1, -1);
    drop(b, 2, 1, -1);
    assert.equal(drop(b, 1, 0.02, -1.02), 0);
    drop(b, n, n, 0);
    assert.equal(b[n].tray, false);
    returnPieces(b);
    assert.equal(b[n].tray, true);
    for (const p of b.slice(0, 3))
      assert.deepEqual([p.tray, p.g, p.x, p.y], [false, b[0].g, p.c - 1, -1]);
    assert.equal(drop(b, 1, 1, 0), 3);
  }
});

for (const n of sizes)
  test("Magnetic joins during a drag, " + n + "x" + n, () => {
    const b = board(n, 42);
    drop(b, 0, -1, 0);
    assert.equal(snap(b, 1, 0.17, 0), false);
    assert.equal(
      snap(b, 1, 0.1, 0, (g) => g === b[0].g),
      false,
    );
    assert.equal(snap(b, n + 1, 0, 1), false); // diagonal
    assert.equal(snap(b, 1, -1, 1), false); // wrong side
    assert.equal(snap(b, 1, 0.1, 0), true);
    assert.equal(b[0].g, 1);
    assert.equal(b[1].x, 0);
    returnPieces(b);
    assert.ok(!b[0].tray && !b[1].tray);
    drop(b, 2, 2, -1);
    // Drag by the far end, joining at the opposite end.
    assert.equal(snap(b, 0, 0, -0.92), true);
    assert.equal(b[2].g, 1);
    assert.equal(drop(b, 0, 0, 0), 3);
    assert.equal(snap(b, n, 0, 1), false);
  });

import { sweep, undoSweep } from "./public/engine.js";
test("Undo sweep respects the player, locks and subsequent moves", () => {
  const b = board(3, 123);
  drop(b, 0, -1, 0);
  drop(b, 5, 0, 1);
  assert.equal(sweep(b, "A"), 2);
  assert.equal(undoSweep(b, "B"), false);
  assert.equal(
    undoSweep(b, "A", (g) => g === 5),
    true,
  );
  assert.equal(b[0].tray, false);
  assert.equal(b[5].tray, true);
  assert.equal(sweep(b, "A"), 1);
  drop(b, 5, 2, 1);
  assert.equal(undoSweep(b, "A"), false);
  assert.equal(b[5].g, -1);
});
