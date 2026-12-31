import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { shortForm, withoutShortForms, withShortForms } from "../core/accents.js";
import { Card, type Meta } from "../core/card.js";
import { applyEdit } from "../core/edit.js";
import { build } from "../core/export.js";
import { importJson } from "../core/import.js";
import { lint } from "../core/lint.js";
import { buildSillyTavern } from "../core/sillytavern.js";
import { simulate } from "../core/sim.js";
import { Universe } from "../core/universe.js";
import { readWorldInfo } from "../core/world-info.js";

const root = mkdtempSync(join(tmpdir(), "lore-accents-")), dir = join(root, "world"), PATH = "lore/bakery.md", ID = "22222222-2222-4222-8222-222222222222";
let u: Universe;
beforeEach(() => { rmSync(dir, { recursive: true, force: true }); cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true }); u = new Universe(dir); });
after(() => rmSync(root, { recursive: true, force: true }));
const save = (more: Meta = {}) => u.save(new Card(PATH, { name: "The bakery", id: ID, keys: ["pâtisserie", "bread"], ...more }, "It opens at dawn."));
const card = () => u.loadAll().find((c) => c.rel === PATH)!;
const exported = () => (JSON.parse(build(u, true).json!) as Meta[]).filter((e) => e.id);
const mine = (all = exported()) => all.find((e) => e.id === ID)!;
const has = (text: string) => simulate(text, u.loadAll()).hits.find((h) => h.path === PATH)?.triggered === true;

test("a key gives its form without accents, and an export takes both", () => {
  assert.deepEqual(["pâtisserie", "Ærø", "cœur", "garçon", "Straße", "bread", "/caf[ée]/i", "лёд", "が"].map(shortForm), ["patisserie", "Aero", "coeur", "garcon", "Strasse", undefined, undefined, undefined, undefined]);
  assert.deepEqual(withShortForms(["pâte", "sel", "Pate", "épi"]), ["pâte", "sel", "Pate", "épi", "epi"], "one that is already there does not come twice");
  assert.deepEqual(withoutShortForms(["pâte", "pate", "sel", "epi", "épi"]), ["pâte", "sel", "epi", "épi"], "only right after its key");
});

test("both exports, the simulator and the way back know the two forms", () => {
  save({ secondary: ["été"], logic: "not_any" });
  assert.deepEqual([mine().key, mine().keysRaw, mine().keysecondary], [["pâtisserie", "patisserie", "bread"], "pâtisserie, patisserie, bread", ["été", "ete"]]);
  const entries = Object.values(JSON.parse(buildSillyTavern(u).json!).entries as Record<string, Meta>), entry = entries.find((e) => e.comment === "The bakery")!;
  assert.deepEqual([entry.key, entry.keysecondary], [["pâtisserie", "patisserie", "bread"], ["été", "ete"]]);
  assert.deepEqual(["La patisserie !", "La Pâtisserie", "La patisserie en ete", "patisseries"].map(has), [true, true, false, false]);
  const back = readWorldInfo({ entries: { 0: entry } }).cards[0]!;
  assert.deepEqual([back.keys, back.secondary], [["pâtisserie", "bread"], ["été"]]);

  const before = u.read(PATH);
  assert.deepEqual(importJson(u, exported()).conflicts, []);
  assert.equal(u.read(PATH), before, "the import of its own export changes nothing");
});

test("where all the secondary keys count, they stay as they are written", () => {
  save({ secondary: ["été", "matin"], logic: "and_all" });
  assert.deepEqual(mine().keysecondary, ["été", "matin"]);
  assert.deepEqual([has("patisserie, été, matin"), has("patisserie, ete, matin")], [true, false], "as in both sites");
});

test("the lorebook of someone else comes out as it came in", () => {
  save();
  const [entry] = exported();
  for (const [i, more] of [
    { key: ["forêt"], keysRaw: "forêt" }, { key: ["forêt", "bois"], keysRaw: "forêt,bois" }, { key: ["foret", "forêt"], keysRaw: "foret, forêt" }, { key: ["forêt", "foret", "île"], keysRaw: "forêt, foret, île" },
    { key: ["forêt", "foret"], keysRaw: "forêt,foret" }, { key: ["wood"], keysRaw: "wood", keysecondary: ["été"], keysecondaryRaw: "été" }, { key: ["forêt", "foret"], keysRaw: "forêt, foret", keysecondary: ["été", "ete"], keysecondaryRaw: "été, ete", selectiveLogic: 3 },
  ].entries()) {
    const world = new Universe(join(root, `other-${i}`)), online = { ...entry, id: ID, priority: 1, insertion_order: 100, keysecondary: [], keysecondaryRaw: "", ...more };
    cpSync(join(dir, "world.yaml"), join(world.root, "world.yaml"));
    assert.deepEqual(importJson(world, [online]).errors, []);
    const again = (JSON.parse(build(world, true).json!) as Meta[]).find((e) => e.id === ID)!;
    for (const k of ["key", "keysRaw", "keysecondary", "keysecondaryRaw"]) assert.deepEqual(again[k], (online as Meta)[k], `${JSON.stringify(more)} ${k}`);
    assert.ok(!lint(world.loadAll(), world.config()).some((p) => p.message.includes("keysRaw")));
  }
});

test("a change made on JanitorAI comes back without the short form, and one removed there stays away", () => {
  save();
  const all = exported(), edit = (key: string[]) => { const next = all.map((e) => (e.id === ID ? { ...e, key, keysRaw: key.join(", ") } : e)); assert.deepEqual(importJson(u, next).conflicts, []); };
  edit(["pâtisserie", "patisserie", "bread", "flour"]);
  assert.deepEqual([card().keys, card().meta.without_accents], [["pâtisserie", "bread", "flour"], undefined]);
  edit(["pâtisserie", "bread"]);
  assert.deepEqual([card().keys, card().meta.without_accents, mine().key], [["pâtisserie", "bread"], false, ["pâtisserie", "bread"]]);
});

test("it can be turned off for a card, and the checks say when the short form is a problem", () => {
  save({ keys: ["mûr"] });
  u.save(new Card("lore/wall.md", { name: "The wall", keys: ["mur"] }, "It is old."));
  const said = () => lint(u.loadAll(), { ...u.config(), genericKeys: new Set(["mur"]) }).map((p) => p.message);
  assert.ok(said().some((m) => m.includes('the key "mûr" is the very generic "mur"')));
  assert.ok(said().some((m) => m.startsWith('key "mur" is shared')));
  u.save(applyEdit(card(), { fields: { without_accents: false } }));
  assert.ok(!said().some((m) => m.includes("mûr") || m.startsWith('key "mur" is shared')));
  assert.deepEqual([mine().key, has("un mur"), has("un fruit mûr")], [["mûr"], false, true]);
  u.save(applyEdit(card(), { fields: { without_accents: null } }));
  assert.ok(has("un mur"));
});
