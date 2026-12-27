import test from "node:test";
import assert from "node:assert/strict";
import { sizes, board, drop } from "./public/engine.js";
for (const n of sizes)
  test(n + "x" + n + " matching edges, groups, scoring and completion", () => {
    const b = board(n, 42);
    assert.deepEqual(b, board(n, 42));
    for (const p of b) {
      if (p.c) assert.equal(p.edges[3], -b[p.id - 1].edges[1]);
      if (p.r) assert.equal(p.edges[0], -b[p.id - n].edges[2]);
    }
    drop(b, 0, b[1].x - 1, b[1].y);
    assert.equal(b[0].g, b[1].g);
    assert.equal(drop(b, 1, 1, 0), 2);
    assert.equal(drop(b, 0, 0, 0), 0);
    for (const p of b) drop(b, p.id, p.c, p.r);
    assert.ok(b.every((p) => p.g === -1));
  });
