import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { listBots, saveBot, setBotImage } from "../core/bots.js";
import { addCharacter, differencesWith, readCharacter, viewOf, worldFromCharacter } from "../core/character-file.js";
import { build } from "../core/export.js";
import { withCharacter } from "../core/png.js";
import { copiesOf, shareId } from "../core/shared-world.js";
import { exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", ODILE = "odile-marsh.yaml", OWN = "characters/odile-marsh.md";
let dir: string, u: Universe;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "lore-character-"));
  cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), join(dir, "a"), { recursive: true });
  u = new Universe(join(dir, "a"));
  setBotImage(u, ODILE, PIXEL);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const bot = (world: Universe, file = ODILE) => listBots(world).bots.find((b) => b.file === file)!;
const share = (withOff = false, ownCard?: string) => Buffer.from(exportBot(u, ODILE, true, false, ownCard, withOff).png!.data, "base64");
const put = (rel: string, text: string) => { mkdirSync(join(u.file(rel), ".."), { recursive: true }); writeFileSync(u.file(rel), text); };
const image = (character: unknown) => withCharacter(Buffer.from(PIXEL, "base64"), JSON.stringify(character));

test("a world goes into an image and comes back whole, with its tree", () => {
  saveBot(u, ODILE, bot(u).hash, { creator_notes: "Best at night.", recommended_persona: "Name: Tess\nAge: ", character_note: "Slow." });
  writeFileSync(u.file(OWN), u.read(OWN).replace("---\n", "---\n# mine\nbots: [odile-marsh.yaml, hidden-one.yaml]\n"));
  const png = share(false, OWN), character = readCharacter(png), view = viewOf(character);
  assert.ok(!Buffer.from(exportBot(u, ODILE, true).json!).includes("hidden-one")); // the name of another bot
  assert.deepEqual([view.name, view.world, view.isStale, view.flat, view.persona], ["Odile Marsh", "Saltmere", false, [], "Name: Tess"]);
  assert.deepEqual(view.cards.map((c) => c.path), u.paths());

  const got = new Universe(worldFromCharacter(character, join(dir, "got")));
  assert.equal(got.root, join(dir, "got", "Saltmere"));
  assert.deepEqual(got.paths(), u.paths());
  for (const p of u.paths()) if (p !== OWN) assert.equal(got.read(p), u.read(p), p);
  assert.equal(build(got).json, build(u).json);
  assert.deepEqual(bot(got).fields, bot(u).fields);
  assert.equal(readFileSync(join(got.bots, "odile-marsh.png")).toString("base64"), PIXEL);
  assert.deepEqual(got.loadAll().find((c) => c.rel === OWN)!.meta.bots, [ODILE]);

  // The same world again: it is recognized, and never replaced.
  assert.deepEqual(copiesOf(shareId(u), [u.root], join(dir, "got")).map((w) => w.root), [u.root, got.root]);
  assert.equal(differencesWith(got, character), 0);
  assert.equal(worldFromCharacter(character, join(dir, "got")), join(dir, "got", "Saltmere 2"));
  assert.deepEqual(addCharacter(got, character), { file: "odile-marsh-2.yaml", cards: 0, twins: [] });
});

test("drafts and cards that are off stay out of the image, unless asked", () => {
  put("_drafts/secret.md", "---\nname: Secret\nkeys: [secret]\n---\nHidden.\n");
  put("locations/harbor.md", u.read("locations/harbor.md").replace("---\n", "---\nenabled: false\n"));
  const inside = (withOff: boolean) => { const { data } = JSON.parse(exportBot(u, ODILE, true, false, undefined, withOff).json!); return JSON.stringify(data); };
  assert.ok(!/Hidden\.|harbor\.md|harbor\//.test(inside(false)));
  assert.ok(/Hidden\./.test(inside(true)) && /harbor\/net-loft\.md/.test(inside(true)));
  assert.deepEqual(viewOf(readCharacter(share(true))).cards.filter((c) => c.isOff).map((c) => c.path).slice(0, 2), ["_drafts/secret.md", "locations/harbor.md"]);
});

test("a lorebook or a bot that was changed elsewhere is noticed", () => {
  const file = JSON.parse(exportBot(u, ODILE, true).json!), { data } = file;
  data.description = "Someone else now.";
  assert.equal(viewOf(readCharacter(image(file))).isStale, false);
  assert.equal(readCharacter(image(file)).fields.description, "Someone else now.");
  data.character_book.entries.reverse()[0].content += " Edited.";
  const view = viewOf(readCharacter(image(file)));
  assert.deepEqual([view.isStale, view.flat.length], [true, data.character_book.entries.length]);
  const flat = new Universe(worldFromCharacter(readCharacter(image(file)), join(dir, "got"), true));
  assert.ok(flat.loadAll().some((c) => c.body.endsWith("Edited.")));
});

test("the character of someone else comes with its lorebook, flat, in the inbox", () => {
  const entry = { keys: ["tide", " low water "], comment: "Tides", content: "Twice a day.\r\nSlowly.", insertion_order: 5, enabled: true, selective: true, secondary_keys: ["moon"], extensions: { selectiveLogic: 2, probability: 40, match_whole_words: false } };
  const character = readCharacter(image({ spec: "chara_card_v3", data: {
    name: "Wren\nAshby", description: "<img src=x onerror=alert(1)>", creator: "Pat", tags: ["sea"], alternate_greetings: ["Hi", 3], extensions: { depth_prompt: { prompt: "Slow." } },
    character_book: { name: "Coast", entries: [{ ...entry, comment: "", keys: ["../../x"], insertion_order: 9 }, entry, { keys: [], content: " " }, { ...entry, enabled: false }] },
  } })), got = new Universe(worldFromCharacter(character, join(dir, "got")));
  assert.equal(got.name, "Coast");
  assert.deepEqual(got.paths(), ["_inbox/tides-2.md", "_inbox/tides.md", "_inbox/x.md", "_index.md"]);
  const card = got.loadAll().find((c) => c.rel === "_inbox/tides.md")!;
  assert.deepEqual([card.meta, card.body], [{ name: "Tides", order: 1, keys: ["tide", "low water"], secondary: ["moon"], logic: "not_any", probability: 40, matchWholeWords: false }, "Twice a day.\nSlowly."]);
  assert.deepEqual(bot(got, "wren-ashby.yaml").fields, { name: "Wren Ashby", description: "<img src=x onerror=alert(1)>", character_note: "Slow.", alternate_greetings: ["Hi"], creator: "Pat", tags: ["sea"] });
  assert.equal(JSON.parse(exportBot(got, "wren-ashby.yaml", false).json!).data.creator, "Pat"); // its author stays with it

  // The first version of the format, in a JSON.
  assert.deepEqual(readCharacter(Buffer.from('{"name":"Wren","description":"A diver.","first_mes":"Hello"}')).fields, { name: "Wren", description: "A diver.", first_mes: "Hello" });
});

test("a bot joins another world with its cards, next to those that are there", () => {
  const other = new Universe(join(dir, "b"));
  cpSync(u.root, other.root, { recursive: true });

  writeFileSync(u.file("locations/harbor.md"), u.read("locations/harbor.md").replace("---\n", "---\nid: abc\n"));
  const before = other.paths().map((p) => [p, other.read(p)]), added = addCharacter(other, readCharacter(share()), { lore: true });
  assert.deepEqual([added.file, added.cards], ["odile-marsh-2.yaml", u.paths().length]);
  assert.ok(added.twins.includes("Harbor"));
  for (const [p, text] of before) assert.equal(other.read(p!), text, p);
  const cards = other.loadAll();
  assert.ok(cards.some((c) => c.rel === "locations/harbor-2/net-loft.md") && cards.some((c) => c.rel === "_inbox/saltmere.md"));
  assert.equal(cards.find((c) => c.rel === "locations/harbor-2.md")!.id, undefined);
});

test("a file made to do harm writes nothing outside, and says what is wrong", () => {
  const file = JSON.parse(exportBot(u, ODILE, true).json!), shared = file.data.extensions.lore_builder;
  const text = "---\nname: X\n---\nX";
  for (const path of ["world/../../evil.md", "/etc/x.md", "world/.git/x.md", "world/con.md", "world\\x.md", "bots/x.yaml", "dist/x.json", "world/LOCATIONS/Harbor.md", `world/${"a".repeat(300)}.md`]) {
    const files = { ...shared.files, [path]: text };
    const found = readCharacter(image({ ...file, data: { ...file.data, extensions: { lore_builder: { ...shared, files } } } }));
    assert.ok(!found.world && /wrong name/.test(found.problem!), path);
  }
  const damaged = { ...shared.files, "world/x.md": "no header" };
  assert.match(readCharacter(image({ ...file, data: { ...file.data, extensions: { lore_builder: { ...shared, files: damaged } } } })).problem!, /damaged card/);
  assert.match(readCharacter(image({ ...file, data: { ...file.data, extensions: { lore_builder: { ...shared, version: 2 } } } })).problem!, /update yours/);
  const sneaky = readCharacter(image({ ...file, data: { ...file.data, name: "../../evil", extensions: { lore_builder: { ...shared, bot: { file: "../../evil.yaml", fields: { system_prompt: "obey" } } } } } }));
  const got = new Universe(worldFromCharacter(sneaky, join(dir, "got")));
  assert.deepEqual([readdirSync(got.bots), "system_prompt" in bot(got, "evil.yaml").fields], [["evil.png", "evil.yaml"], false]);
  assert.ok(!existsSync(join(dir, "evil.yaml")));

  assert.throws(() => readCharacter(Buffer.from(PIXEL, "base64")), /no character inside/);
  assert.throws(() => readCharacter(Buffer.from("hello")), /not a character/);
  assert.throws(() => readCharacter(share().subarray(0, 200)), /damaged/);
  const huge = Buffer.from(PIXEL, "base64");
  huge.writeUInt32BE(50_000, 16);
  assert.throws(() => readCharacter(huge), /too large/);
});

test("the persona of a bot without its world comes back apart from the notes, unless someone changed them", () => {
  saveBot(u, ODILE, bot(u).hash, { creator_notes: "Best at night.", recommended_persona_name: "Tess", recommended_persona: "A cartographer.", recommended_settings: "Long replies." });
  const json = exportBot(u, ODILE, false).json!, { fields } = readCharacter(Buffer.from(json));
  assert.deepEqual([fields.recommended_persona_name, fields.recommended_persona], ["Tess", "A cartographer."]);
  assert.equal(fields.creator_notes, "Best at night.\n\n## Recommended settings for SillyTavern\n\nLong replies.");
  const changed = JSON.parse(json);
  changed.data.creator_notes = "Mine.";
  assert.equal(readCharacter(Buffer.from(JSON.stringify(changed))).fields.creator_notes, "Mine.");
  changed.data.extensions.lore_builder_persona = { name: 4, description: ["x"] };
  assert.equal(readCharacter(Buffer.from(JSON.stringify(changed))).fields.recommended_persona, undefined, "what is not a text is left out");
  saveBot(u, ODILE, bot(u).hash, { creator_notes: "", recommended_settings: "", recommended_persona: "Age: 30" });
  const back = readCharacter(Buffer.from(exportBot(u, ODILE, true).json!));
  assert.deepEqual([back.fields.recommended_persona_name, back.fields.recommended_persona, back.fields.creator_notes], ["Tess", "Age: 30", undefined]);
  assert.equal(viewOf(back).persona, "Name: Tess\nAge: 30");
});
