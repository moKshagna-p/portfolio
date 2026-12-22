// Run with: bun test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PIXELS, ROWS, SCENES, centered, fitText, spell, terrain } from "../src/lib/scenes.ts";

test("everything you can point at has a scene, and every scene is used", () => {
  const page = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
  const list = (name) => page.slice(page.indexOf(`const ${name} = [`)).split("];")[0];
  const names = [...list("projects").matchAll(/^\s+\["([^"]+)"/gm)].map((m) => m[1]);
  const links = [...list("links").matchAll(/, "([a-z]+)", "/g)].map((m) => m[1]);
  assert.deepEqual([...names, ...links, "lights-on", "lights-off"].sort(), Object.keys(SCENES).sort());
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
  assert.deepEqual(terrain([], 3, 10), [1, 1, 1]);
  assert.deepEqual(terrain([0, 0], 2, 10), [1, 1]);
  assert.equal(Math.max(...terrain([0, 5, 90], 400, 10)), 10);
  assert.equal(terrain([1, 2, 3], 400, 10).length, 400);
});
