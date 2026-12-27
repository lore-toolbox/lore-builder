import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Meta } from "../core/card.js";
import { createBot } from "../core/bots.js";
import { build } from "../core/export.js";
import { importJson } from "../core/import.js";
import { buildSillyTavern, exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";
import { addWorldInfo, readWorldInfo, viewWorldInfo, worldFromWorldInfo } from "../core/world-info.js";
import { entriesOf, worldNameOf } from "../core/world-info-format.js";

let dir: string, u: Universe;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "lore-world-info-"));
  cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), join(dir, "a"), { recursive: true });
  u = new Universe(join(dir, "a"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** An entry as SillyTavern 1.20.1 creates it. */
const entry = (uid: number, comment: string, own: Meta = {}): Meta => ({
  uid, displayIndex: uid, key: [comment.toLowerCase()], keysecondary: [], comment, content: `About ${comment}.`, constant: false, vectorized: false, selective: true,
  selectiveLogic: 0, addMemo: true, order: 100, position: 0, disable: false, ignoreBudget: false, excludeRecursion: false, preventRecursion: false,
  matchPersonaDescription: false, matchCharacterDescription: false, matchCharacterPersonality: false, matchCharacterDepthPrompt: false, matchScenario: false, matchCreatorNotes: false,
  delayUntilRecursion: 0, probability: 100, useProbability: true, depth: 4, outletName: "", group: "", groupOverride: false, groupWeight: 100, scanDepth: null,
  caseSensitive: null, matchWholeWords: null, useGroupScoring: null, automationId: "", role: 0, sticky: null, cooldown: null, delay: null, characterFilter: [], triggers: [], ...own,
});
const file = (...entries: Meta[]) => ({ entries: Object.fromEntries(entries.map((e) => [String(e.uid), e])) as Record<string, Meta> });
const filter = { isExclude: true, names: ["Wren"], tags: [] };
const SAMPLE = file(
  entry(0, "Last", { order: 300, position: 4, depth: 2, role: 1, sticky: 3, cooldown: 0, characterFilter: filter, someday: { new: ["yes"] } }),
  entry(1, "Always", { key: [], constant: true, order: 50 }),
  entry(2, "Off", { disable: true, keysecondary: ["night", "fog"], selectiveLogic: 3, probability: 40, caseSensitive: true, matchWholeWords: false, group: "sky", groupWeight: 7, delay: 5 }),
  entry(3, "No key", { key: [] }),
  entry(4, "By meaning", { key: [], vectorized: true, preventRecursion: true }),
  entry(5, "Unused", { selective: false, keysecondary: ["moon"], key: ["/tid(e|es),  low/i"], excludeRecursion: true, delayUntilRecursion: 2 }),
  entry(6, "", { key: ["a key", "b"], content: "Line\r\ntwo" }), entry(7, "", { key: [], content: "" }),
);
const exported = (w: Universe, chain = false) => Object.values(JSON.parse(buildSillyTavern(w, chain).json!).entries) as Meta[];

test("a World Info file becomes cards of the inbox, and what nothing triggers a draft", () => {
  const read = readWorldInfo(SAMPLE, "Coast - SillyTavern (1).json"), view = viewWorldInfo(read), w = new Universe(worldFromWorldInfo(read, dir));
  assert.equal(w.name, "Coast");
  assert.deepEqual(w.paths(), ["_drafts/no-key.md", "_inbox/a-key.md", "_inbox/always.md", "_inbox/by-meaning.md", "_inbox/last.md", "_inbox/off.md", "_inbox/unused.md", "_index.md"]);
  const of = (rel: string) => w.loadAll().find((c) => c.rel === rel)!;
  assert.deepEqual(of("_inbox/off.md").meta, { name: "Off", order: 2, keys: ["off"], secondary: ["night", "fog"], logic: "and_all",
    enabled: false, case_sensitive: true, matchWholeWords: false, probability: 40, minMessages: 5, inclusionGroupRaw: "sky", groupWeight: 7 });
  assert.deepEqual(of("_inbox/last.md").meta, { name: "Last", order: 7, keys: ["last"], sillytavern: { position: 4, depth: 2, role: 1, sticky: 3, characterFilter: filter, someday: { new: ["yes"] } } });
  assert.deepEqual([of("_inbox/always.md").meta, of("_inbox/a-key.md").body], [{ name: "Always", order: 1, keys: [], constant: true }, "Line\ntwo"]);
  assert.deepEqual(of("_inbox/unused.md").secondary, []);
  assert.deepEqual([view.regex, view.kept.vectorized, view.cards.filter((c) => c.isDraft).map((c) => c.name)], [1, 1, ["No key"]]);
  assert.ok(!("selective" in view.kept));
});

test("back in SillyTavern, every setting of an entry is there again", () => {
  const w = new Universe(worldFromWorldInfo(readWorldInfo(SAMPLE, "Coast.json"), dir)), all = exported(w, true);
  // Numbered again in the same order, with the usual values where the global setting decided.
  const same = (e: Meta) => { const { uid: _, displayIndex: __, order: ___, caseSensitive, matchWholeWords, characterFilter, cooldown, ...rest } = e;
    return { ...rest, caseSensitive: caseSensitive ?? false, matchWholeWords: matchWholeWords ?? true, cooldown: cooldown || null, characterFilter: Array.isArray(characterFilter) ? undefined : characterFilter }; };
  const before = Object.values(SAMPLE.entries).filter((e) => e.comment);
  for (const e of before) {
    const now = all.find((a) => a.comment === e.comment)!;
    assert.deepEqual(same(now), { ...same(e), ...(e.comment === "No key" && { disable: true }) }, String(e.comment));
  }
  assert.deepEqual(all.toSorted((a, b) => Number(a.order) - Number(b.order)).map((e) => e.comment), ["Always", "Off", "No key", "By meaning", "Unused", "a key", "Last", "Coast"]); // and the card of the new world
  assert.equal(exported(w).every((e) => e.preventRecursion === true), true);
  // Inside a character, all but what SillyTavern has no place for there, which is told.
  const inside = exportBot(w, createBot(w, "Wren"), true), last = JSON.parse(inside.json!).data.character_book.entries.find((e: Meta) => e.comment === "Last");
  assert.deepEqual([last.extensions.position, last.extensions.sticky, last.extensions.depth, last.position], [4, 3, 2, "after_char"]);
  assert.deepEqual(inside.notKept, [{ path: "_inbox/last.md", message: "characterFilter, someday: only a World Info file has a place for this" }]);
});

test("the settings of SillyTavern survive an exchange with JanitorAI, which does not get them", () => {
  const w = new Universe(worldFromWorldInfo(readWorldInfo(file(entry(0, "Tide", { position: 1, sticky: 4 })), "Coast.json"), dir));
  const online = (JSON.parse(build(w).json!) as Meta[]).map((e, i) => ({ ...e, id: `online-${i + 1}` }));
  assert.ok(!JSON.stringify(online).includes("sticky"));
  assert.deepEqual(importJson(w, online).errors, []);
  assert.deepEqual(w.loadAll().find((c) => c.name === "Tide")!.meta.sillytavern, { position: 1, sticky: 4 });
});

test("added to a world, the cards replace nothing, and those already there can stay out", () => {
  const before = u.paths().map((p) => [p, u.read(p)]), last = Math.max(...u.loadAll().map((c) => c.order).filter(Number.isFinite));
  const back = JSON.parse(buildSillyTavern(u).json!), known = Object.keys(back.entries).length;
  back.entries[known] = entry(known, "Tide pool");
  const read = readWorldInfo(back, "Saltmere - SillyTavern.json"), view = viewWorldInfo(read, u);
  assert.deepEqual(view.cards.filter((c) => !c.isTwin).map((c) => c.name), ["Tide pool"]);
  assert.equal(addWorldInfo(u, read, true), 1);
  assert.deepEqual(before.filter(([p, text]) => u.read(p!) !== text), []);
  assert.ok(u.loadAll().find((c) => c.rel === "_inbox/tide-pool.md")!.order > last);
  assert.equal(addWorldInfo(u, read, false), known + 1);
  assert.ok(u.paths().includes("_inbox/tide-pool-2.md"));
});

test("only the lorebooks of SillyTavern are taken for one", () => {
  assert.equal(entriesOf(JSON.parse(build(u).json!)), undefined);
  assert.equal(entriesOf({ entries: JSON.parse(build(u).json!) }), undefined);
  for (const no of [null, [], {}, { entries: {} }, { entries: null }, { name: "Wren", first_mes: "Hello" }, JSON.parse(exportBot(u, "odile-marsh.yaml", true).json!)]) assert.equal(entriesOf(no), undefined);
  const book = { keys: ["tide"], content: "Twice a day.", enabled: false, insertion_order: 1, position: "after_char", extensions: { sticky: 2 } };
  for (const yes of [{ entries: [book] }, { spec: "lorebook_v3", data: { name: "Coast", entries: [book] } }]) {
    assert.deepEqual(readWorldInfo(yes).cards.map((c) => c.meta), [{ name: "tide", order: 1, keys: ["tide"], enabled: false, sillytavern: { sticky: 2, position: 1 } }]);
  }
  assert.throws(() => readWorldInfo({ entries: { 0: entry(0, "", { key: [], content: " " }) } }), /empty/);
  assert.throws(() => readWorldInfo({}), /not a World Info/);
  assert.deepEqual(["Coast.json", "Coast - SillyTavern.json", "My. coast.JSON"].map(worldNameOf), ["Coast", "Coast", "My. coast"]);
});

test("a card without a key is fine if SillyTavern has another way to trigger it", () => {
  const w = new Universe(worldFromWorldInfo(readWorldInfo(file(entry(0, "Mark", { key: [], content: "@@depth 2\n@@activate\nFog." }), entry(1, "Not a mark", { key: [], content: "Fog.\n@@activate" })), "Coast.json"), dir));
  assert.deepEqual(w.paths(), ["_drafts/not-a-mark.md", "_inbox/mark.md", "_index.md"]);
  assert.deepEqual(build(w).errors, []);
});
