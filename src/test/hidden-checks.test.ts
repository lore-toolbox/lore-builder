import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { Card, type Meta } from "../core/card.js";
import { hideCheck, sortChecks } from "../core/hidden-checks.js";
import { lint, type Problem } from "../core/lint.js";
import { Universe } from "../core/universe.js";
import { createWorld } from "../core/worlds.js";

const root = mkdtempSync(join(tmpdir(), "lore-hidden-"));
let u: Universe;
beforeEach(() => {
  rmSync(join(root, "Isle"), { recursive: true, force: true });
  u = createWorld("Isle", join(root, "Isle"));
  writeFileSync(u.settings, "# mine\nname: Isle\nlayout: 4\ngeneric_keys: [inn, sea]\nmax_tokens: 100\n");
});
after(() => rmSync(root, { recursive: true, force: true }));

const save = (meta: Meta, text = "A quiet place.", path = "locations/inn.md") => u.save(new Card(path, { name: "The inn", keys: ["inn"], ...meta }, text));
const checks = (more: Problem[] = []) => { const cards = u.loadAll(); return sortChecks(u, [...lint(cards, u.config()), ...more], cards); };
const counts = () => { const { shown, hidden } = checks(); return [shown.length, hidden.length]; };

test("a warning stays hidden until what causes it changes, and can be shown again", () => {
  save({});
  const { mark } = checks().shown[0]!;
  assert.deepEqual(mark, { card: "The inn", says: 'very generic key "inn"' });
  hideCheck(u, mark!);
  hideCheck(u, mark!);
  assert.deepEqual(counts(), [0, 1]);
  assert.match(readFileSync(u.settings, "utf8"), /^# mine\nname: Isle/);
  assert.equal(u.config().name, "Isle");

  save({ keys: ["inn", "sea"] });
  assert.deepEqual([checks().shown.map((p) => p.message), checks().hidden.length], [['very generic key "sea"'], 1], "another word is another warning");
  save({}, "Another text.");
  assert.deepEqual(counts(), [0, 1]);
  rmSync(u.file("locations/inn.md"));
  save({}, undefined, "locations/harbor/inn.md");
  assert.equal(checks().hidden.length, 1, "a card that moves keeps it");
  save({ name: "The tavern" }, undefined, "locations/harbor/inn.md");
  assert.equal(checks().hidden.length, 0, "another card");

  save({}, undefined, "locations/harbor/inn.md");
  hideCheck(u, mark!, true);
  assert.equal(checks().hidden.length, 0);
  assert.ok(!readFileSync(u.settings, "utf8").includes("fine_checks"));
});

test("a long text can be corrected without its warning, and comes back when it grows", () => {
  const long = (words: number) => save({ keys: ["old inn"] }, "word ".repeat(words));
  long(120);
  hideCheck(u, checks().shown[0]!.mark!);
  assert.deepEqual(counts(), [0, 1]);
  for (const [words, isHidden] of [[125, true], [100, true], [160, false]] as const) {
    long(words);
    assert.equal(checks().hidden.length === 1, isHidden, `${words}`);
  }
});

test("an error and a card that is gone always show", () => {
  save({ keys: [] });
  const gone: Problem = { level: "warning", message: "It is gone", goneId: "1" };
  const { shown } = checks([gone]);
  assert.deepEqual(shown.map((p) => [p.level, p.mark]), [["error", undefined], ["warning", undefined]]);
  hideCheck(u, { card: "The inn", says: shown[0]!.message });
  hideCheck(u, { says: gone.message });
  assert.deepEqual([checks([gone]).shown.length, checks([gone]).hidden.length], [2, 0]);
});
