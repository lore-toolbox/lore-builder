import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { setCardImage } from "../core/card-images.js";
import { deleteWorld, listDeleted, restoreWorld } from "../core/deleted.js";
import { listWorlds } from "../core/my-worlds.js";
import { Universe } from "../core/universe.js";
import { createWorld, listFolder, RecentWorlds } from "../core/worlds.js";

const dir = mkdtempSync(join(tmpdir(), "lore-my-worlds-")), folder = join(dir, "world-builder"), other = join(dir, "other");
const demo = fileURLToPath(new URL("../../demo", import.meta.url));
let recent: RecentWorlds;
beforeEach(() => {
  for (const f of [folder, other, join(dir, "recent.json")]) rmSync(f, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  recent = new RecentWorlds(join(dir, "recent.json"));
});
after(() => rmSync(dir, { recursive: true, force: true }));
const names = () => listWorlds(recent, folder).map((w) => w.name);

test("the page has the worlds of the usual folder and those opened from elsewhere, each once", () => {
  assert.deepEqual(listWorlds(recent, join(dir, "nowhere")), []);
  cpSync(demo, join(folder, "By hand"), { recursive: true }); // never opened
  createWorld("Isle", join(folder, "Isle"));
  createWorld("Far", join(other, "Far"));
  mkdirSync(join(folder, "Library"));
  mkdirSync(join(folder, "Half.partial"));
  writeFileSync(join(folder, "notes.txt"), "");
  for (const root of [join(folder, "Isle"), join(other, "Far"), join(other, "Gone")]) recent.add(root);
  assert.deepEqual(names().sort(), ["Far", "Isle", "Saltmere"]);
  const worlds = listWorlds(recent, folder), saltmere = worlds.find((w) => w.name === "Saltmere")!;
  assert.deepEqual(worlds.filter((w) => w.isElsewhere).map((w) => w.name), ["Far"]);
  assert.deepEqual([saltmere.cards, saltmere.bots, saltmere.picture?.of], [new Universe(saltmere.root).paths().length, ["Bram Tillery", "Ines Corran", "Odile Marsh"], "page"]);
  assert.ok(existsSync(join(saltmere.root, "page", saltmere.picture!.file)));
  assert.equal(worlds.find((w) => w.name === "Isle")!.picture, undefined);
});

test("the image of the World card is the picture of the world", () => {
  cpSync(demo, join(folder, "Saltmere"), { recursive: true });
  setCardImage(new Universe(join(folder, "Saltmere")), "_index.md", { bot: "bram-tillery.yaml" });
  assert.deepEqual([listWorlds(recent, folder)[0]!.picture?.of, listWorlds(recent, folder)[0]!.picture?.file], ["card", "_index.md"]);
});

test("without a page, a world has the image of its first bot", () => {
  cpSync(demo, join(folder, "Saltmere"), { recursive: true });
  rmSync(join(folder, "Saltmere", "page"), { recursive: true });
  assert.deepEqual([listWorlds(recent, folder)[0]!.picture?.of, listWorlds(recent, folder)[0]!.picture?.file], ["bot", "bram-tillery.yaml"]);
});

test("the page remembers more worlds from elsewhere than the recent ones", () => {
  for (let i = 1; i <= 14; i++) { createWorld(`W${i}`, join(other, `W${i}`)); recent.add(join(other, `W${i}`)); }
  assert.equal(recent.list().length, 10);
  assert.equal(listWorlds(recent, folder).length, 14);
});

test("a deleted world leaves the page, can come back, and is not offered as a folder", () => {
  const u = createWorld("Isle", join(folder, "Isle"));
  recent.add(u.root);
  deleteWorld(u, "Isle", recent);
  assert.deepEqual([names(), listDeleted(recent).map((d) => d.name)], [[], ["Isle"]]);
  const hides = (path: string) => path.endsWith("Deleted worlds");
  assert.deepEqual([listFolder(folder).folders.length, listFolder(folder, hides).folders.length], [1, 0]);
  restoreWorld(listDeleted(recent)[0]!.folder, recent);
  assert.deepEqual([names(), listDeleted(recent)], [["Isle"], []]);
});

test("a world whose settings cannot be read is there, says why, and can be deleted", () => {
  const u = createWorld("Isle", join(folder, "Isle"));
  writeFileSync(u.settings, "name: [");
  const [world] = listWorlds(recent, folder);
  assert.deepEqual([world!.name, typeof world!.problem], ["Isle", "string"]);
  deleteWorld(new Universe(world!.root), world!.name, recent);
  assert.deepEqual(names(), []);
});

test("the world that was changed last comes first", () => {
  for (const [name, year] of [["Old", 2020], ["New", 2024]] as const) {
    const u = createWorld(name, join(folder, name)), at = new Date(year, 0, 1);
    for (const f of [u.settings, ...u.paths().map((p) => u.file(p))]) utimesSync(f, at, at);
  }
  assert.deepEqual(names(), ["New", "Old"]);
});
