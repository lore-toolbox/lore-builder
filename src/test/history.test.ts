import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { listBots, removeBot, restoreBot, saveBot } from "../core/bots.js";
import { backUp } from "../core/backup.js";
import { Card, type Meta } from "../core/card.js";
import { duplicateWorld } from "../core/duplicate.js";
import { moveCard, removeCard, saveCard } from "../core/edit.js";
import { goBackTo, historyOf } from "../core/history.js";
import { saveNotes, versionOf } from "../core/notes.js";
import { emptyTrash, listTrash, restoreCard } from "../core/trash.js";
import { Universe } from "../core/universe.js";

const root = mkdtempSync(join(tmpdir(), "lore-history-")), dir = join(root, "world"), INN = "locations/inn.md", ODILE = "odile-marsh.yaml";
let u: Universe;
beforeEach(() => { rmSync(root, { recursive: true, force: true }); cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true }); u = new Universe(dir); });
after(() => rmSync(root, { recursive: true, force: true }));

const save = (text: string, meta: Meta = {}, rel = INN) => u.save(new Card(rel, { name: "The inn", keys: ["inn"], ...meta }, text));
const texts = (rel = INN) => historyOf(u, "world", rel).versions.map((v) => v.rows.find((r) => r.label === "Text")?.text);
const back = (i: number, rel = INN) => { const { hash, versions } = historyOf(u, "world", rel); goBackTo(u, "world", rel, versions[i]!.id, hash); };

test("each save keeps the version before it, and one can go back and forth", () => {
  save("One.");
  assert.deepEqual(texts(), []);
  const written = new Date(2026, 0, 2, 3, 4);
  utimesSync(u.file(INN), written, written);
  save("Two.");
  save("Two.");
  save("Three.", { keys: ["inn", "old inn"] });
  assert.deepEqual(texts(), ["Two.", "One."]);
  assert.equal(historyOf(u, "world", INN).versions[1]!.at, written.getTime(), "dated by when it was written");
  back(1);
  assert.equal(u.loadAll().find((c) => c.rel === INN)!.body, "One.");
  assert.deepEqual(texts(), ["Three.", "Two.", "One."]);
  back(0);
  assert.deepEqual(u.loadAll().find((c) => c.rel === INN)!.keys, ["inn", "old inn"]);
});

test("going back leaves the id, the type and the notes, and drops a link to a card that is gone", () => {
  save("One.", { links: [{ to: "characters/nobody.md", text: "her" }, { to: "characters/odile-marsh.md", text: "friend" }] });
  save("Two.", { id: "11111111-1111-4111-8111-111111111111", tags: ["location", "old"] });
  saveNotes(u, INN, "Private.");
  back(0);
  const { meta, body } = u.loadAll().find((c) => c.rel === INN)!;
  assert.deepEqual([body, meta.id, meta.tags, meta.links], ["One.", "11111111-1111-4111-8111-111111111111", ["location", "old"], [{ to: "characters/odile-marsh.md", text: "friend" }]]);
  const { hash, versions } = historyOf(u, "world", INN);
  save("Three.", meta);
  assert.throws(() => goBackTo(u, "world", INN, versions[0]!.id, hash), /changed on disk/);
  assert.throws(() => goBackTo(u, "world", INN, "../../world.yaml", versionOf(u, INN)), /no longer there/);
  assert.throws(() => historyOf(u, "world", "../world.yaml"), /no longer exists/);
  assert.throws(() => historyOf(u, "bots", "../world.yaml"), /no longer exists/);
});

test("a new id alone is not a version", () => {
  save("One.");
  save("One.", { id: "11111111-1111-4111-8111-111111111111" });
  assert.ok(!existsSync(join(dir, ".history", "world", INN)));
});

test("the history follows a card that is renamed, moved, deleted and restored", () => {
  save("One.");
  save("Inside.", { name: "Cellar" }, "locations/inn/cellar.md");
  save("Two.");
  save("Inside, changed.", { name: "Cellar" }, "locations/inn/cellar.md");
  const moved = moveCard(u, INN, versionOf(u, INN), "drafts").path;
  assert.notEqual(moved, INN);
  assert.deepEqual([texts(moved).at(-1), texts(moved.replace(".md", "/cellar.md"))], ["One.", ["Inside."]]);

  removeCard(u, moved, versionOf(u, moved), "trash");
  assert.equal(listTrash(u).length, 2, "a version is not an item of the trash can");
  save("Another card.", {}, moved);
  save("Another card, changed.", {}, moved);
  assert.deepEqual(texts(moved), ["Another card."]);
  const there = restoreCard(u, listTrash(u).find((t) => t.name === "The inn")!.file, true);
  assert.notEqual(there, moved);
  assert.equal(texts(there).at(-1), "One.");
  assert.ok(!texts(there).includes("Another card."));
  assert.deepEqual([listTrash(u).length, existsSync(u.trash) ? readdirSync(u.trash).length : 0], [0, 0]);

  removeCard(u, there, versionOf(u, there), "trash");
  emptyTrash(u);
  assert.ok(!existsSync(join(dir, ".history", "world", there)));
});

test("a bot has one too, and keeps it in the trash can", () => {
  const bot = () => listBots(u).bots.find((b) => b.file === ODILE)!, before = bot().fields.scenario, text = readFileSync(join(u.bots, ODILE), "utf8");
  saveBot(u, ODILE, bot().hash, { scenario: "Another evening." });
  const { hash, versions, now } = historyOf(u, "bots", ODILE);
  assert.deepEqual([versions.length, now.find((r) => r.label === "Scenario")!.text], [1, "Another evening."]);
  goBackTo(u, "bots", ODILE, versions[0]!.id, hash);
  assert.deepEqual([bot().fields.scenario, readFileSync(join(u.bots, ODILE), "utf8")], [before, text]);
  removeBot(u, ODILE, bot().hash);
  const file = restoreBot(u, listTrash(u).find((t) => t.kind === "bot")!.file);
  assert.equal(historyOf(u, "bots", file).versions.length, 2);
});

test("50 versions are kept, the latest ones among them, and the ones that lasted", () => {
  for (let i = 0; i <= 70; i++) {
    save(`Text ${i}.`);
    const at = new Date(Date.UTC(2026, 0, 1) + i * 1000 + (i > 5 ? 3_600_000 : 0));
    utimesSync(u.file(INN), at, at);
  }
  const all = texts();
  assert.equal(all.length, 50);
  assert.deepEqual(all.slice(0, 10), Array.from({ length: 10 }, (_, i) => `Text ${69 - i}.`));
  assert.ok(all.includes("Text 5."), "it lasted an hour");
});

test("it is not in a duplicate nor in a backup, and a duplicate has none of its own", () => {
  save("SECRETONCE.", { id: "11111111-1111-4111-8111-111111111111" });
  save("Two.", { id: "11111111-1111-4111-8111-111111111111" });
  saveCard(u, INN, versionOf(u, INN), { fields: {}, body: "Three." });
  const copies = [duplicateWorld(u, "Copy", join(root, "copy")).root, backUp(u)];
  for (const copy of copies) {
    assert.ok(!existsSync(join(copy, ".history")));
    assert.ok(readdirSync(copy, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).every((f) => !readFileSync(join(f.parentPath, f.name), "utf8").includes("SECRETONCE")));
  }
});
