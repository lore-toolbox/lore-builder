import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { backUp } from "../core/backup.js";
import { upgrade } from "../core/upgrade.js";
import { build } from "../core/export.js";
import { deleteWorld, eraseWorld, listDeleted, renewDemo, restoreWorld } from "../core/deleted.js";
import { importJson } from "../core/import.js";
import { tagsIn } from "../core/bot-tags.js";
import { simulate } from "../core/sim.js";
import { lint } from "../core/lint.js";
import { imagePath, listBots, ownCardOf } from "../core/bots.js";
import { Universe } from "../core/universe.js";
import { folderName } from "../core/names.js";
import { missingOnPage, pageFile, picturePath, readPage, savePage } from "../core/page.js";
import { cardImageFiles, cardImages } from "../core/card-images.js";
import { createWorld, DEMO, demoNamed, DEMOS, exampleChat, listFolder, openDemo, openWorld, RecentWorlds, saveSettings } from "../core/worlds.js";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "lore-worlds-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("a new world has its settings and its world card, and can be exported at once", () => {
  const u = createWorld(" Isle: of \"Glass\" ", join(dir, "new folder", "glass"));
  assert.equal(u.root, join(dir, "new folder", "glass"));
  assert.equal(u.name, 'Isle: of "Glass"');
  assert.deepEqual(u.load().cards.map((c) => [c.rel, c.name]), [["_index.md", 'Isle: of "Glass"']]);
  assert.equal(build(u).count, 1);
  assert.throws(() => createWorld("Other", join(dir, "new folder")), /already exists/);
  assert.throws(() => createWorld("x", "relative/path"), /full path/);
  assert.throws(() => createWorld(" ", join(dir, "x")), /a name/);
});

test("the first import into a new world asks nothing", () => {
  const entry = (id: string, more: object) => ({ id, name: "Isle", tags: ["world"], key: [], content: "", case_sensitive: true, ...more });
  const other = entry("b", { name: "Bay", tags: ["location"], key: ["bay"], content: "Cold." });
  const into = (name: string, ...data: object[]) => {
    const u = createWorld("Isle", join(dir, name)), result = importJson(u, data);
    assert.deepEqual([result.errors, result.conflicts], [[], []]);
    return { u, result, world: u.loadAll().find((c) => c.isWorld)!, json: () => JSON.parse(build(u).json!) as Record<string, any>[] };
  };
  const list = "World: Isle\n\nLocations:\n- Bay: Mine";
  const full = into("full", entry("a", { content: list, key: ["isle", "sea"] }), other);
  assert.deepEqual([full.world.id, full.world.body], ["a", list]); // as it came
  assert.deepEqual(full.json().map((e) => [e.id, e.key, e.content, e.case_sensitive]), [["a", ["isle", "sea"], list, true], ["b", ["bay"], "Cold.", true]]);

  const constant = into("constant", entry("a", { content: "Always.", constant: true }), other);
  assert.deepEqual(constant.json().map((e) => [e.id, e.key, e.content]), [["a", [], "Always."], ["b", ["bay"], "Cold."]]);

  const data = [entry("a", {}), other], empty = into("empty", ...data);
  assert.deepEqual(empty.json().map((e) => [e.id, e.key, e.content, e.case_sensitive]),
    [["a", ["Isle"], "World: Isle\n\nLocations:\n- Bay", true], ["b", ["bay"], "Cold.", true]]);
  const again = importJson(empty.u, data);
  assert.deepEqual([again.conflicts, again.updated], [[], 0]);

  const without = into("without", other);
  assert.equal(without.result.messages.join(), "");
  assert.equal(without.json().length, 2);
});

test("the first import still asks about a world card that was edited", () => {
  const u = createWorld("Isle", join(dir, "edited")), card = u.file("_index.md");
  writeFileSync(card, readFileSync(card, "utf8").replace("World: Isle", "My own text."));
  const { conflicts } = importJson(u, [{ id: "a", name: "Isle", tags: ["world"], key: ["sea"], content: "Theirs." }]);
  assert.deepEqual(conflicts.map((c) => c.field), ["keys", "text"]);
});

test("the demo opens as a copy, which keeps its changes", () => {
  const { root } = openDemo(join(dir, "worlds")), u = new Universe(root), card = u.file("locations/harbor.md");
  assert.deepEqual(readdirSync(join(dir, "worlds")), ["Saltmere demo"]);
  assert.deepEqual(readdirSync(root).sort(), ["bots", "card-images", "notes", "page", "world", "world.yaml"]);
  assert.equal(u.name, "Saltmere");
  assert.equal(cardImages(u).size, cardImageFiles(u).length); // each one has its card
  assert.deepEqual(lint(u.loadAll(), u.config()), []);
  writeFileSync(card, "changed");
  assert.deepEqual(openDemo(join(dir, "worlds")), { root, isOld: false, isEdited: true });
  assert.equal(readFileSync(card, "utf8"), "changed");
  mkdirSync(join(dir, "other", "Saltmere demo"), { recursive: true });
  assert.equal(openDemo(join(dir, "other")).root, join(dir, "other", "Saltmere demo 2")); // not a world: left alone
});

test("a copy of an earlier demo is renewed, and goes to the trash can", () => {
  const recent = new RecentWorlds(join(dir, "recent.json")), { root } = openDemo(dir), u = new Universe(root), card = u.file("locations/harbor.md");
  const settings = () => readFileSync(u.settings, "utf8"), harbor = readFileSync(card, "utf8");
  assert.equal(renewDemo(recent, dir).root, root);
  assert.deepEqual(recent.deleted(), []); // nothing new

  // Made by a version that did not note where the copy came from
  const unmark = () => writeFileSync(u.settings, settings().replace(/^demo: .*\n/m, ""));
  unmark();
  assert.equal(openDemo(dir).isOld, false); // the same as the demo of now, and noted as such
  unmark();
  rmSync(u.bots, { recursive: true });
  assert.deepEqual(openDemo(dir), { root, isOld: true, isEdited: true });

  writeFileSync(card, "mine");
  assert.deepEqual(renewDemo(recent, dir), { root, isOld: false, isEdited: false });
  assert.deepEqual([readFileSync(card, "utf8"), existsSync(u.bots)], [harbor, true]);
  const [former] = recent.deleted();
  assert.equal(readFileSync(new Universe(former!.folder).file("locations/harbor.md"), "utf8"), "mine");
});

test("the demo comes with a page that is already started, and changing it is an edit", () => {
  const folder = join(dir, "paged"), u = new Universe(openDemo(folder).root), page = readPage(u);
  assert.equal(page.choices.picture, "map-of-saltmere.jpg");
  assert.ok(existsSync(picturePath(u, page.choices.picture)));
  assert.deepEqual(missingOnPage(u), []);
  assert.ok(pageFile(u).includes("data:image/jpeg;base64,"));
  savePage(u, page.hash, { ...page.choices, intro: "Mine." });
  assert.equal(openDemo(folder).isEdited, true);
});

test("only a copy of the demo that was edited is known as such", () => {
  const { root } = openDemo(dir), u = new Universe(root), settings = readFileSync(u.settings, "utf8");
  writeFileSync(u.settings, `${settings}share_id: 0123456789\n`); // an export is not an edit
  assert.equal(openDemo(dir).isEdited, false);
  saveSettings(u, { name: "Mine", maxTokens: null, genericKeys: [] });
  assert.equal(openDemo(dir).isEdited, true);
});

test("folder names are valid on every system", () => {
  assert.deepEqual(["a/b\\c", "..", "con", "Fin. ", "Île d'Or"].map(folderName), ["a b c", "", "con_", "Fin", "Île d'Or"]);
});

test("opening needs a world.yaml, which can be added to a folder of cards", () => {
  assert.throws(() => openWorld(dir), /no world.yaml/);
  assert.throws(() => openWorld(join(dir, "missing")), /not found/);
  mkdirSync(join(dir, "world"));
  writeFileSync(join(dir, "world", "_index.md"), "---\nname: Old World\nkeys: [old]\n---\nText\n");
  assert.deepEqual(openWorld(dir), { needsWorldFile: true, suggestedName: "Old World" });
  assert.equal(new Universe(dir).exists(), false);
  assert.deepEqual(openWorld(dir, "Old World"), { root: dir });
  assert.equal(new Universe(dir).name, "Old World");
});

test("the folder list marks worlds and hides hidden folders", () => {
  createWorld("Zed", join(dir, "Zed"));
  mkdirSync(join(dir, "plain"));
  mkdirSync(join(dir, ".hidden"));
  const list = listFolder(dir);
  assert.deepEqual(list.folders.map((f) => [f.name, f.kind]), [["plain", "folder"], ["Zed", "world"]]);
  assert.equal(list.parent, tmpdir());
  assert.equal(listFolder(join(dir, "not", "there")).path, dir);
});

test("settings are saved with their comments", () => {
  const u = createWorld("A", join(dir, "A"));
  saveSettings(u, { name: "B", maxTokens: 200, genericKeys: ["sea", "no"] });
  const { name, maxTokens, genericKeys } = u.config();
  assert.deepEqual([name, maxTokens, [...genericKeys]], ["B", 200, ["sea", "no"]]);
  assert.match(readFileSync(u.settings, "utf8"), /# Words too common/);
  assert.throws(() => saveSettings(u, { name: "", maxTokens: 200, genericKeys: [] }), /a name/);
});

test("a world follows the limit of the tool, unless it has its own", () => {
  const u = createWorld("Limit", join(dir, "limit")), save = (maxTokens: number | null) => saveSettings(u, { name: "Limit", maxTokens, genericKeys: [] });
  assert.deepEqual([u.config().maxTokens, u.config().ownMaxTokens], [400, undefined]);
  save(250);
  assert.deepEqual([u.config().maxTokens, u.config().ownMaxTokens], [250, 250]);
  save(null);
  assert.equal(u.config().ownMaxTokens, undefined);
  // The former default was written in every world. Another limit was chosen.
  for (const [old, limit] of [[300, 400], [350, 350]]) {
    writeFileSync(u.settings, `name: Limit\n# Warn\nmax_tokens: ${old}\n# Words\ngeneric_keys: [sea]\nlayout: 3\n`);
    assert.equal(upgrade(u), undefined);
    assert.equal(u.config().maxTokens, limit);
    assert.match(readFileSync(u.settings, "utf8"), /# Words\ngeneric_keys: \[sea\]\nlayout: 4/);
  }
  save(300);
  assert.equal(upgrade(u), undefined);
  assert.equal(u.config().maxTokens, 300);
});

test("recent worlds: latest first, without the ones that are gone", () => {
  const recent = new RecentWorlds(join(dir, "recent.json"));
  assert.deepEqual(recent.list(), []);
  const a = createWorld("A", join(dir, "A")), b = createWorld("B", join(dir, "B"));
  for (const u of [a, b, a]) recent.add(u.root);
  assert.deepEqual(recent.list().map((w) => w.name), ["A", "B"]);
  rmSync(a.root, { recursive: true });
  assert.deepEqual(recent.list().map((w) => w.name), ["B"]);
  writeFileSync(join(dir, "recent.json"), "damaged");
  assert.deepEqual(recent.list(), []);
});

const allFiles = (root: string) => readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(root.length + 1)).sort();

test("a deleted world is moved whole, other files stay, and it can be restored", () => {
  const recent = new RecentWorlds(join(dir, "recent.json")), root = join(dir, "worlds", "Isle"), u = createWorld("Isle", root);
  build(u);
  backUp(u);
  recent.add(root);
  const before = allFiles(root), text = readFileSync(u.settings, "utf8");
  assert.throws(() => deleteWorld(u, "isle", recent), /now called Isle/);
  assert.throws(() => deleteWorld(u, undefined, recent), /now called Isle/);
  assert.deepEqual(allFiles(root), before);

  const { folder, leftovers } = deleteWorld(u, " Isle ", recent);
  assert.deepEqual([leftovers, existsSync(root), recent.list().length], [false, false, 0]);
  assert.deepEqual(allFiles(folder), before);
  assert.deepEqual(recent.deleted(), [{ folder, from: root }]);
  assert.throws(() => restoreWorld(root, recent), /no longer there/);

  createWorld("Isle", root); // the name is free again
  const restored = restoreWorld(folder, recent);
  assert.equal(restored, `${root} 2`);
  assert.deepEqual(allFiles(restored), before);
  assert.equal(readFileSync(join(restored, "world.yaml"), "utf8"), text);
  assert.deepEqual([recent.deleted(), readdirSync(join(dir, "worlds")).sort()], [[], ["Isle", "Isle 2"]]);
});

test("deleting a world never touches the other files of its folder", () => {
  const recent = new RecentWorlds(join(dir, "recent.json")), root = join(dir, "mixed"), u = createWorld("Mixed", root);
  build(u);
  const mine = ["dist/my-app.js", "images/isle.png", "notes.txt"];
  for (const f of mine) { mkdirSync(join(root, f, ".."), { recursive: true }); writeFileSync(join(root, f), "mine"); }
  const { folder, leftovers } = deleteWorld(u, "Mixed", recent);
  assert.equal(leftovers, true);
  assert.deepEqual(allFiles(root), mine);
  assert.ok(!allFiles(folder).some((f) => mine.includes(f)));
  assert.equal(restoreWorld(folder, recent), root); // no other world there
  assert.ok(new Universe(root).exists());
  assert.ok(existsSync(join(root, "notes.txt")));
});

test("a deleted world can be erased for good, and only a deleted one", () => {
  const recent = new RecentWorlds(join(dir, "recent.json")), root = join(dir, "worlds", "Isle"), above = join(dir, "worlds", "Deleted worlds");
  const [one, two] = [1, 2].map(() => deleteWorld(createWorld("Isle", root), "Isle", recent).folder) as [string, string];
  createWorld("Isle", root);
  assert.deepEqual(listDeleted(recent).map((d) => [d.name, d.folder]), [["Isle", two], ["Isle", one]]);
  assert.ok(Math.abs(listDeleted(recent)[0]!.removedAt - Date.now()) < 60_000);
  for (const wrong of [root, above, undefined, `${one}/..`]) assert.throws(() => eraseWorld(wrong, recent), /no longer there/);
  recent.addDeleted({ folder: root, from: root }); // a damaged list
  assert.throws(() => eraseWorld(root, recent), /not in the folder/);
  writeFileSync(join(one, "notes.txt"), "mine");
  eraseWorld(one, recent);
  assert.deepEqual([allFiles(one), existsSync(two), new Universe(root).exists()], [["notes.txt"], true, true]);
  eraseWorld(two, recent);
  assert.equal(existsSync(two), false);
});

test("a world that cannot be moved whole is not changed", (t) => {
  if (process.platform === "win32" || process.getuid?.() === 0) return t.skip("needs folder permissions");
  const recent = new RecentWorlds(join(dir, "recent.json")), u = createWorld("Stuck", join(dir, "stuck"));
  build(u);
  const before = allFiles(u.root);
  chmodSync(join(u.root, "dist"), 0o500); // world/ can be moved, what is in dist/ cannot
  try { assert.throws(() => deleteWorld(u, "Stuck", recent), /Nothing was changed/); }
  finally { chmodSync(join(u.root, "dist"), 0o700); }
  assert.deepEqual(allFiles(u.root), before);
  assert.deepEqual([recent.deleted(), existsSync(join(dir, "Deleted worlds"))], [[], false]);
});

test("a copy of the demo from before it was marked as one gets its example chat", () => {
  const chats = join(dir, "chats"), folder = join(dir, "unmarked"), { root } = openDemo(folder), u = new Universe(root);
  mkdirSync(chats);
  writeFileSync(join(chats, "Evening.jsonl"), "{}");
  const unmark = () => writeFileSync(u.settings, readFileSync(u.settings, "utf8").replace(/^demo:.*\n/m, ""));
  unmark();
  assert.equal(exampleChat(u, chats), undefined);
  assert.deepEqual(openDemo(folder), { root, isOld: false, isEdited: false });
  assert.equal(exampleChat(u, chats)?.name, "Evening.jsonl");
  assert.match(readFileSync(u.settings, "utf8"), /# Words too common/);
  // Also when it was changed, and its owner keeps it.
  unmark();
  writeFileSync(u.file("locations/harbor.md"), `${readFileSync(u.file("locations/harbor.md"), "utf8")}\nMine.\n`);
  for (let i = 0; i < 2; i++) assert.deepEqual(openDemo(folder), { root, isOld: true, isEdited: true });
  assert.equal(exampleChat(u, chats)?.name, "Evening.jsonl");
});

test("each bot of the demo world has its image and its card", () => {
  const demo = new Universe(DEMO), { bots, invalid } = listBots(demo);
  assert.deepEqual([bots.map((b) => b.name), invalid], [["Bram Tillery", "Ines Corran", "Odile Marsh"], []]);
  for (const { file } of bots) assert.ok(readFileSync(imagePath(demo, file)).length < 500_000 && ownCardOf(demo, file), file);
});

test("each demo world is complete, and has nothing to report", () => {
  assert.deepEqual(DEMOS.map((d) => d.id), ["saltmere", "brackenhold"]);
  assert.throws(() => demoNamed("nowhere"), /no demo world/);
  const into = join(dir, "demos");
  for (const { id, name, root: source } of DEMOS) {
    const copy = openDemo(into, demoNamed(id).root, name), u = new Universe(copy.root), { bots, invalid } = listBots(u);
    assert.equal(copy.root, join(into, `${name} demo`));
    assert.deepEqual(openDemo(into, source, name), { root: copy.root, isOld: false, isEdited: false });
    assert.equal(u.name, name);
    assert.deepEqual(invalid, []);
    assert.ok(bots.length >= 2 && bots.every((b) => b.fields.first_mes && tagsIn(b.fields.tags).listed.length && !tagsIn(b.fields.tags).others.length));
    assert.deepEqual(lint(u.loadAll(), u.config()), [], name);
    assert.equal(exampleChat(u) !== undefined, id === "saltmere", "the chat goes with Saltmere");
  }
});

test("Brackenhold comes up in the simulator as its author wants", () => {
  const cards = new Universe(demoNamed("brackenhold").root).loadAll(), found = (text: string) => simulate(text, cards).hits.filter((h) => h.triggered).map((h) => h.name).sort();
  assert.deepEqual(found("I ask Sella to take me to the Glass Pool."), ["Glass Pool", "Sella Quickthorn"]);
  assert.deepEqual(found("Does the dragon ever wake up?"), ["Old Cinder"]);
  assert.deepEqual(found("I join the Dragon Watch tonight."), ["Dragon Watch"], "the guards, not the dragon");
  assert.deepEqual(found("What does a spell cost here?"), ["The Price"]);
});
