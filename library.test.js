import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { library } from "./public/library.js";
import { photos } from "./public/photos.js";

test("Five distinct categories per day with permanent, playable IDs", () => {
  const daily = photos.slice(48);
  assert.ok(daily.length && daily.length % 5 === 0);
  const hashes = new Set();
  for (let i = 0; i < daily.length; i += 5) {
    const batch = daily.slice(i, i + 5);
    assert.equal(new Set(batch.map((p) => p.tags[0])).size, 5);
    assert.equal(new Set(batch.map((p) => p.date)).size, 1);
    if (i) assert.ok(batch[0].date > daily[i - 1].date);
    batch.forEach((p, j) => {
      assert.ok(
        p.name && p.author && ["CC0", "CC-BY-SA-4.0"].includes(p.license),
      );
      if (p.source)
        assert.ok(
          /^https:\/\/(commons\.wikimedia\.org|openverse\.org|www\.metmuseum\.org)\//.test(
            p.source,
          ),
        );
      else assert.ok(p.file);
      assert.ok(!hashes.has(p.hash));
      hashes.add(p.hash);
      for (const size of ["photo", "thumb"])
        assert.ok(existsSync("public/" + size + (60 + i + j) + ".webp"));
    });
  }
});

test("Only the oldest five retire, with no broken archives or stale New labels", () => {
  const catalog = photos.slice(0, 48);
  for (let d = 1; d <= 10; d++) {
    const date = "2026-01-" + String(d).padStart(2, "0");
    const before = library(catalog, date);
    for (const tag of ["Animals", "Colors", "Flowers", "Travel", "Water"])
      catalog.push({ date, tags: [tag] });
    const { categories, archive, fresh, featured } = library(catalog, date);
    assert.equal(categories.All.length, Math.min(100, 60 + 5 * d));
    assert.equal(fresh.length, 5);
    assert.deepEqual(fresh, categories["New Today"]);
    assert.equal(featured, 60 + 5 * (d - 1));
    assert.equal(archive.length, 60 + 5 * d);
    if (d > 8) {
      const retired = before.categories.All.filter(
        (i) => !categories.All.includes(i),
      );
      assert.equal(retired.length, 5);
      for (const id of retired) {
        assert.ok(archive.includes(id));
        assert.ok(Object.values(categories).every((ids) => !ids.includes(id)));
      }
    }
    assert.equal(library(catalog, "2027-01-01").fresh.length, 0);
  }
});
