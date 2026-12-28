import assert from "node:assert/strict";
import { test } from "node:test";
import { layOut, type Pull } from "../core/map-layout.js";

const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

test("linked cards are together, the others apart, and the picture is always the same", () => {
  // Two groups of five, and two cards without a link.
  const links: Pull[] = [0, 5].flatMap((from) => [1, 2, 3, 4].map((n) => ({ a: from, b: from + n, pull: 1 })));
  const points = layOut(12, links);
  assert.deepEqual(points, layOut(12, links));
  assert.ok(points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  const inGroup = far(points[0]!, points[1]!), between = far(points[0]!, points[5]!);
  assert.ok(inGroup < between, `${inGroup} < ${between}`);
  const lowest = Math.max(...points.slice(0, 10).map((p) => p.y));
  assert.ok(points[10]!.y > lowest && points[11]!.y > lowest);
});

test("no two balls are on top of each other, with 1, 10, 150 or 800 cards", () => {
  assert.deepEqual(layOut(0, []), []);
  for (const count of [1, 10, 150, 800]) {
    // Each one is inside another, and every third one names the first.
    const links = Array.from({ length: count - 1 }, (_, i) => ({ a: i + 1, b: Math.floor(i / 6), pull: 0.4 })).concat(Array.from({ length: Math.floor((count - 1) / 3) }, (_, i) => ({ a: i * 3 + 1, b: 0, pull: 1 })));
    const start = performance.now(), points = layOut(count, links), took = performance.now() - start;
    let closest = Infinity;
    points.forEach((p, i) => points.forEach((q, j) => { if (j > i) closest = Math.min(closest, far(p, q)); }));
    assert.ok(closest > 20, `${count} cards: ${closest}`);
    assert.ok(took < 5000, `${count} cards: ${took} ms`);
  }
});
