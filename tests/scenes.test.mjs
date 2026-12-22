// Run with: bun test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { spread } from "../src/lib/light.ts";
import { moon } from "../src/lib/moon.ts";
import { PIXELS, ROWS, SCENES, centered, fitText, pinColumns, spell, terrain } from "../src/lib/scenes.ts";

const github = JSON.parse(readFileSync(new URL("../src/lib/github.json", import.meta.url), "utf8"));

test("everything you can point at has a scene, and every scene is used", () => {
  const page = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
  const names = Object.keys(github.started);
  const links = [...page.matchAll(/^\s+\["\w+", .*, "([a-z]+)", /gm)].map((m) => m[1]);
  assert.deepEqual([...names, ...links].sort(), Object.keys(SCENES).sort());
});

test("pins stay in order, in range and apart", () => {
  const days = Object.values(github.started)
    .map((started) => github.counts.length - 1 - (Date.parse(github.end) - Date.parse(started)) / 864e5)
    .sort((a, b) => a - b);
  for (const width of [47, 56, 85, 200, 400]) {
    const at = pinColumns(days, terrain(github.counts, width, 7));
    at.forEach((c, i) => assert.ok(c < width && (!i || c - at[i - 1] >= 2), `${at} in ${width}`));
  }
});

for (const [name, scene] of Object.entries(SCENES)) {
  test(`${name} sits mid-stage and never changes its pixel count`, () => {
    for (const width of [47, 76]) {
      const mid = centered(scene, width);
      const count = mid(0, width).length;
      assert.ok(count <= PIXELS, `${count} cells, only ${PIXELS} pixels`);
      for (let t = 0; t < 12; t += 0.05) {
        const cells = mid(t, width);
        assert.equal(cells.length, count);
        const out = cells.find(([x, y]) => !(x >= 0 && x < width && y >= 0 && y < ROWS));
        assert.ok(!out, `(${out}) at ${t}s, width ${width}`);
      }
    }
  });
}

test("typed text keeps its newest letters and stays within the pixels", () => {
  const text = fitText("mmmmmmmmmmmmmmmmmmmmmmmmmhi", 76);
  assert.ok(text.endsWith("hi"));
  assert.ok(spell(text)(0, 76).length <= PIXELS);
});

test("terrain copes with no data, quiet years and very wide screens", () => {
  const heights = (...args) => terrain(...args).map((c) => c.height);
  assert.deepEqual(heights([], 3, 10), [1, 1, 1]);
  assert.deepEqual(heights([0, 0], 2, 10), [1, 1]);
  assert.equal(Math.max(...heights([0, 5, 90], 400, 10)), 10);
  // No day is lost or counted twice when several share a column.
  assert.equal(terrain(github.counts, 85, 7).reduce((n, c) => n + c.count, 0), github.counts.reduce((a, b) => a + b));
});

test("the moon matches real nights", () => {
  const at = (day) => moon(Date.parse(day));
  // Dates from published eclipses: lunar ones are full moons, solar ones new.
  assert.ok(at("2025-09-07T18:11Z").full > 0.98);
  assert.ok(at("2024-04-08T18:21Z").full < 0.02);
  const waxing = at("2024-04-15T19:13Z"); // first quarter: right half lit
  assert.ok(waxing.lit(0.5, 0) && !waxing.lit(-0.5, 0));
});

test("the light starts at nothing, takes the lamp whole, only grows, and covers any screen", () => {
  const area = (path) => [...path.matchAll(/h(\d+)v(\d+)/g)].reduce((n, [, w, h]) => n + w * h, 0);
  for (const [w, h, size] of [[320, 568, 5], [390, 664, 7], [844, 340, 4], [1440, 900, 15], [2560, 1300, 16]]) {
    const block = size * 2;
    const frames = spread({ x: w / 2, y: 40, radius: 30 }, w, h, block, { x: 24, y: 71 }, 40).map(area);
    assert.equal(frames[0], 0);
    assert.ok(frames[1] >= Math.PI * (30 - block) ** 2);
    frames.forEach((a, i) => assert.ok(!i || a >= frames[i - 1]));
    assert.ok(frames.at(-1) >= w * h);
  }
});
