import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { aiContext } from "../core/ai.js";
import { Card, type Meta, parseCard } from "../core/card.js";
import { addCharacter, readCharacter, worldFromCharacter } from "../core/character-file.js";
import { createCard, moveCard, removeCard, saveCard } from "../core/edit.js";
import { build, render } from "../core/export.js";
import { followed, type Link, linksOf, sentenceOf } from "../core/links.js";
import { importJson } from "../core/import.js";
import { lostLinks } from "../core/follow-links.js";
import { lostNotes, readNotes, readSecretLinks, saveNotes, saveSecretLinks, versionOf } from "../core/notes.js";
import { buildSillyTavern, exportBot } from "../core/sillytavern.js";
import { listTrash, restoreCard } from "../core/trash.js";
import { Universe } from "../core/universe.js";
import { addWorldInfo, readWorldInfo } from "../core/world-info.js";
import { DEMOS } from "../core/worlds.js";

const root = mkdtempSync(join(tmpdir(), "lore-links-")), dir = join(root, "world");
const ODILE = "characters/odile-marsh.md", BRAM = "characters/bram-tillery.md", BELL = "locations/harbor/drowned-bell.md", HARBOR = "locations/harbor.md";
let u: Universe;
beforeEach(() => {
  rmSync(root, { recursive: true, force: true });
  cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true });
  u = new Universe(dir);
  rmSync(u.notes, { recursive: true, force: true });
  for (const c of u.loadAll()) if (c.meta.links) { const { links: _, ...meta } = c.meta; u.save(new Card(c.rel, meta, c.body)); }
});
after(() => rmSync(root, { recursive: true, force: true }));
const link = (rel: string, links: Link[], secret?: Link[]) => saveCard(u, rel, versionOf(u, rel), { fields: { links: links.length ? links : null }, ...(secret && { secretLinks: secret }) });
const cardAt = (rel: string) => u.loadAll().find((c) => c.rel === rel)!, textOf = (rel: string) => render(cardAt(rel), u.loadAll()), linksAt = (rel: string) => linksOf(cardAt(rel).meta);
const DEBT = "Odile Marsh owes him money (Bram Tillery).";

test("a link is one plain sentence, whatever the language", () => {
  const odile = { name: "Odile Marsh", keys: ["Odile", "lighthouse keeper"] }, bram = { name: "Bram Tillery", keys: ["Bram", "ferryman"] };
  const said = (text: string) => sentenceOf(odile, bram, text);
  assert.equal(said("owes him money"), DEBT);
  assert.equal(said(" est  secrètement sa sœur !\n"), "Odile Marsh est secrètement sa sœur (Bram Tillery)!");
  assert.equal(said("Odile owes Bram money."), "Odile owes Bram money.");
  assert.equal(said("Bramble is their dog"), "Odile Marsh Bramble is their dog (Bram Tillery).", "a part of a word is not a name");
  assert.equal(said("  "), "");
});

test("the sentence ends the text, and counts in it; without links nothing changes", () => {
  const before = build(u, true).json, text = textOf(ODILE), size = build(u, true).tokens;
  link(ODILE, [{ to: BRAM, text: "owes him money" }]);
  assert.equal(textOf(ODILE), `${text}\n\n${DEBT}`);
  assert.ok(build(u, true).tokens > size);
  assert.ok(!textOf(BRAM).includes("owes him money"), "only on one side");
  assert.ok(buildSillyTavern(u).json!.includes(DEBT));
  assert.match(aiContext(u, { path: ODILE, idea: "More" }).text, /do not write them:\nOdile Marsh owes him money/);
  link(HARBOR, [{ to: BRAM, text: "is where he sleeps" }]);
  assert.match(textOf(HARBOR), /- .*\n\nHarbor is where he sleeps \(Bram Tillery\)\.$/, "after the list");
  link(ODILE, []); link(HARBOR, []);
  assert.equal(build(u, true).json, before);
});

test("a card that the model must not know is not named", () => {
  link(ODILE, [{ to: BRAM, text: "owes him money" }]);
  const off = (meta: Meta) => { const c = cardAt(BRAM); u.save(new Card(BRAM, { ...c.meta, ...meta }, c.body)); return textOf(ODILE).includes("money"); };
  assert.equal(off({ enabled: false }), false);
  assert.equal(off({ enabled: true, level: { bot: "odile-marsh.yaml", from: "Friends" } }), false);
  rmSync(u.file(BRAM));
  assert.equal(textOf(ODILE).includes("money"), false);
  assert.match(lostLinks(u)[0]!.message, /"owes him money" goes to a card that is not there any more: characters\/bram-tillery\.md/);
  const draft = createCard(u, { name: "The Traitor", to: "_drafts" });
  link(ODILE, [{ to: draft, text: "suspects him" }]);
  assert.ok(!build(u, true).json!.includes("suspects"));
});

test("a link for the author alone never leaves, and stays with the card", () => {
  const before = build(u, true).json;
  link(ODILE, [], [{ to: BRAM, text: "is secretly his aunt" }]);
  saveNotes(u, ODILE, "Not decided yet.");
  assert.deepEqual([readNotes(u, ODILE), readSecretLinks(u, ODILE)], ["Not decided yet.", [{ to: BRAM, text: "is secretly his aunt" }]]);
  assert.equal(build(u, true).json, before);
  const image = readCharacter(Buffer.from(exportBot(u, "odile-marsh.yaml", true).png!.data, "base64"));
  assert.ok(!JSON.stringify([image, u.read(ODILE), buildSillyTavern(u), aiContext(u, { path: ODILE, idea: "Bram" })]).includes("aunt"));
  saveNotes(u, ODILE, "");
  assert.equal(readSecretLinks(u, ODILE).length, 1, "the notes go, the links stay");
  saveNotes(u, ODILE, "---\nlinks: none\n---\nA text that looks like a header");
  assert.equal(readNotes(u, ODILE), "---\nlinks: none\n---\nA text that looks like a header");
  saveSecretLinks(u, ODILE, []); saveNotes(u, ODILE, "");
  assert.equal(existsSync(u.notesOf(ODILE)), false);
});

test("the links follow the cards that move, go to the trash can and come back", () => {
  link(ODILE, [{ to: BELL, text: "plays cards there" }], [{ to: BRAM, text: "is his aunt" }]);
  link(BRAM, [{ to: BELL, text: "owes a bill there" }]);
  removeCard(u, BRAM, versionOf(u, BRAM));
  const { path, moved } = moveCard(u, HARBOR, versionOf(u, HARBOR), "items"), bell = moved[BELL]!;
  assert.deepEqual([path, linksAt(ODILE)[0]!.to], ["items/harbor.md", bell]);
  assert.equal(lostLinks(u).length, 1); // to Bram, in the trash can
  const bramNow = createCard(u, { name: "Bram Tillery", to: "characters", file: BRAM });
  rmSync(u.file(bramNow));
  restoreCard(u, listTrash(u)[0]!.file);
  assert.deepEqual([linksAt(BRAM)[0]!.to, lostLinks(u), lostNotes(u)], [bell, [], []], "a card in the trash can follows too");

  // What contained it is gone: it comes back in the inbox, and its links with it.
  removeCard(u, bell, versionOf(u, bell));
  removeCard(u, path, versionOf(u, path), "trash");
  const back = restoreCard(u, listTrash(u).find((t) => t.path === bell)!.file);
  assert.equal(back, "_inbox/drowned-bell.md");
  assert.deepEqual([linksAt(ODILE)[0]!.to, linksAt(BRAM)[0]!.to, lostLinks(u)], [back, back, []]);
  assert.deepEqual(followed([{ to: "a", text: "" }], {}), [{ to: "a", text: "" }]);
});

/** As JanitorAI gives it back, with an id for each entry. */
const online = (): Meta[] => (JSON.parse(build(u, true).json!) as Meta[]).map((e, i) => ({ ...e, id: e.id ?? `00000000-0000-4000-8000-${String(i).padStart(12, "0")}` }));

test("a round trip with JanitorAI does not write the sentence twice", () => {
  link(ODILE, [{ to: BRAM, text: "owes him money" }]);
  link(HARBOR, [{ to: BRAM, text: "is where he sleeps" }]);
  const bodies = [ODILE, HARBOR].map((r) => cardAt(r).body), data = online();
  assert.deepEqual(importJson(u, data).conflicts, []);
  assert.deepEqual([ODILE, HARBOR].map((r) => cardAt(r).body), bodies);

  // Another name since the export: the text is still the same.
  u.save(new Card(BRAM, { ...cardAt(BRAM).meta, name: "Bram the Late" }, cardAt(BRAM).body));
  assert.deepEqual(importJson(u, data).conflicts, []);
  assert.deepEqual([ODILE, HARBOR].map((r) => cardAt(r).body), bodies);

  // The rest of the text was edited there.
  const changed = online().map((e) => (e.name === "Odile Marsh" ? { ...e, content: String(e.content).replace("61", "62") } : e));
  assert.deepEqual(importJson(u, changed).conflicts, []);
  assert.equal(cardAt(ODILE).body, bodies[0]!.replace("61", "62"));
  assert.equal(textOf(ODILE).split("owes him money").length, 2);
  assert.deepEqual(importJson(u, online()).messages.filter((m) => m.includes("odile")), []);
});

test("a sentence that was edited on JanitorAI: mine, or theirs once", () => {
  link(ODILE, [{ to: BRAM, text: "owes him money" }]);
  const { body } = cardAt(ODILE), data = online();
  importJson(u, data);
  const edited = data.map((e) => (e.name === "Odile Marsh" ? { ...e, content: String(e.content).replace("him money", "him three coins") } : e));
  const { conflicts } = importJson(u, edited);
  assert.deepEqual([conflicts.length, /sentences of its links were edited/.test(conflicts[0]!.note!)], [1, true]);
  const copy = join(root, "copy");
  cpSync(dir, copy, { recursive: true });
  importJson(new Universe(copy), edited, { keep: "local" });
  assert.equal(new Universe(copy).loadAll().find((c) => c.rel === ODILE)!.body, body);
  importJson(u, edited, { keep: "online" });
  assert.match(textOf(ODILE), /three coins \(Bram Tillery\)\.$/);
  assert.deepEqual([linksAt(ODILE), readSecretLinks(u, ODILE)], [[], [{ to: BRAM, text: "owes him money" }]]);
  assert.deepEqual(importJson(u, edited).conflicts, [], "and it is settled");
});

test("in an image, the links come with the cards, and never tell of one that stays here", () => {
  const draft = createCard(u, { name: "The Traitor", to: "_drafts" });
  link(ODILE, [{ to: BRAM, text: "owes him money" }, { to: draft, text: "suspects him" }]);
  const character = readCharacter(Buffer.from(exportBot(u, "odile-marsh.yaml", true).png!.data, "base64"));
  assert.ok(!JSON.stringify(character).includes("traitor"));
  const back = new Universe(worldFromCharacter(character, join(root, "back"))), find = (w: Universe, rel: string) => w.loadAll().find((c) => c.rel === rel)!;
  assert.deepEqual([linksOf(find(back, ODILE).meta), find(back, ODILE).body], [[{ to: BRAM, text: "owes him money" }], cardAt(ODILE).body]);
  addCharacter(back, character, { lore: true });
  assert.deepEqual(linksOf(find(back, "characters/odile-marsh-2.md").meta), [{ to: "characters/bram-tillery-2.md", text: "owes him money" }], "to the one that came with it");
  assert.equal(lostLinks(back).length, 0);

  // A lorebook has no links: the sentence is then only a part of the text.
  const flat = new Universe(join(root, "flat"));
  cpSync(back.settings, flat.settings);
  addWorldInfo(flat, readWorldInfo(JSON.parse(buildSillyTavern(u).json!)), false);
  const odile = flat.loadAll().find((c) => c.name === "Odile Marsh")!;
  assert.deepEqual([render(odile, flat.loadAll()).split(DEBT).length, linksOf(odile.meta)], [2, []]);
});

test("links that were written by hand, and are not links, break nothing", () => {
  writeFileSync(u.file(ODILE), u.read(ODILE).replace("name: Odile Marsh", "name: Odile Marsh\nlinks: Bram"));
  assert.equal(parseCard(ODILE, readFileSync(u.file(ODILE), "utf8")).name, "Odile Marsh");
  assert.ok(build(u, true).json);
});

test("the demo worlds have links that go somewhere, and one that only the author sees", () => {
  for (const { root, name } of DEMOS) {
    const demo = new Universe(root), cards = demo.loadAll();
    assert.deepEqual([...lostLinks(demo), ...lostNotes(demo)], [], name);
    assert.ok(cards.flatMap((c) => linksOf(c.meta)).length >= 2, name);
    assert.equal(cards.flatMap((c) => readSecretLinks(demo, c.rel)).length, 1, name);
  }
});
