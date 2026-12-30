import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { listBots, saveBot } from "../core/bots.js";
import { Card, type Meta } from "../core/card.js";
import { readCharacter, viewOf } from "../core/character-file.js";
import { build } from "../core/export.js";
import { botForJanitor, filesForJanitor } from "../core/janitor-bot.js";
import { janitorScript } from "../core/janitor-script.js";
import { LEVELS } from "../core/levels.js";
import { exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";

const root = mkdtempSync(join(tmpdir(), "lore-for-janitor-")), dir = join(root, "world"), ODILE = "odile-marsh.yaml";
let u: Universe;
beforeEach(() => {
  rmSync(dir, { recursive: true, force: true });
  cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true });
  u = new Universe(dir);
  for (const c of u.loadAll()) if (c.rel.startsWith("events/")) rmSync(join(u.world, c.rel));
});
after(() => rmSync(root, { recursive: true, force: true }));
const save = (changes: Meta) => saveBot(u, ODILE, listBots(u).bots.find((b) => b.file === ODILE)!.hash, changes);
const image = () => readCharacter(Buffer.from(exportBot(u, ODILE, true).png!.data, "base64"));
const entries = (json?: string) => (JSON.parse(json!) as Meta[]).map((e) => [e.name, e.content]);

test("the image for JanitorAI has the whole bot, without the lorebook, the world or the settings for SillyTavern", () => {
  save({ creator_notes: "Best at night.", recommended_settings: "Replies of 300 tokens." });
  const { fileName, data } = botForJanitor(u, ODILE), bot = readCharacter(Buffer.from(data, "base64")), { fields } = listBots(u).bots.find((b) => b.file === ODILE)!;
  assert.equal(fileName, "Saltmere - Odile Marsh - JanitorAI.png");
  assert.deepEqual([bot.flat, bot.world, bot.fields.creator_notes], [[], undefined, "Best at night."]);
  for (const key of ["description", "first_mes", "scenario", "mes_example"]) assert.equal(String(bot.fields[key] ?? "").trim(), String(fields[key] ?? "").trim());
});

test("the image of someone else gives the same files, and leaves nothing on this computer", () => {
  const card = u.loadAll().find((c) => c.isEntry && !c.isWorld)!;
  u.save(new Card(card.rel, { ...card.meta, id: "their-id" }, card.body));
  const before = readdirSync(tmpdir()).filter((f) => f.startsWith("lore-janitor-")).length, files = filesForJanitor(image());
  assert.equal(readdirSync(tmpdir()).filter((f) => f.startsWith("lore-janitor-")).length, before);
  assert.deepEqual(entries(files.lorebook!.json), entries(build(u).json));
  assert.ok(!files.lorebook!.json!.includes("their-id"), "the id is the one of the lorebook of its author");
  assert.deepEqual([files.world, files.cards, files.script, files.bot.fileName], ["Saltmere", files.lorebook!.count, undefined, "Saltmere - Odile Marsh - JanitorAI.png"]);
});

test("the script is there only for a world or a bot that needs one", () => {
  assert.equal(janitorScript(u, ODILE).isEmpty, true);
  u.save(new Card("events/gale.md", { name: "Gale", constant: true, probability: 20, tags: ["event"], sillytavern: { sticky: 3, cooldown: 5 } }, "A gale blows."));
  assert.equal(janitorScript(u, ODILE).isEmpty, false);
  assert.ok(filesForJanitor(image()).script!.script.includes("A gale blows."));
  rmSync(join(u.world, "events/gale.md"));
  save({ [LEVELS]: { label: "Bond", list: [{ name: "Strangers" }, { name: "Friends" }] } });
  assert.equal(janitorScript(u, ODILE).isEmpty, false);
  assert.ok(filesForJanitor(image()).script!.script.includes("Friends"));
});

test("a character without a lorebook only has its image", () => {
  const files = filesForJanitor(readCharacter(Buffer.from(JSON.stringify({ name: "Tam", description: "A ferryman." }))));
  assert.deepEqual([files.cards, files.lorebook, files.script], [0, undefined, undefined]);
  assert.equal(readCharacter(Buffer.from(files.bot.data, "base64")).fields.description, "A ferryman.");
});

test("the recommended settings go in the creator's notes, and come back apart", () => {
  save({ creator_notes: "Best at night.", recommended_persona: "Name: Tess", recommended_settings: "Replies of 300 tokens." });
  const data = JSON.parse(exportBot(u, ODILE, true).json!).data, back = image();
  assert.equal(data.creator_notes, "Best at night.\n\n## Recommended persona\n\nName: Tess\n\n## Recommended settings for SillyTavern\n\nReplies of 300 tokens.");
  assert.deepEqual([back.fields.creator_notes, back.fields.recommended_persona, viewOf(back).settings], ["Best at night.", "Name: Tess", "Replies of 300 tokens."]);
});
