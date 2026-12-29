import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { LANGUAGE_CODES, languageLabel, languageName, languageOf, tagsWithLanguage, withoutLanguage } from "../core/bot-language.js";
import { BOT_TAGS, tagsIn } from "../core/bot-tags.js";
import { createBot, listBots, removeBot, saveBot } from "../core/bots.js";
import { readCharacter } from "../core/character-file.js";
import { describe } from "../core/library.js";
import { formatIndex, readIndex } from "../core/library-index.js";
import { galleryReadme, worldReadme } from "../core/readme.js";
import { exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";
import { createWorld, saveSettings } from "../core/worlds.js";

const cardWith = (tags: unknown) => readCharacter(Buffer.from(JSON.stringify({ spec: "chara_card_v2", data: { name: "Tamsin", tags } }))).fields;

test("each language has a name of its own, which is not one of the tags of the library", () => {
  assert.equal(new Set(LANGUAGE_CODES.map(languageName)).size, LANGUAGE_CODES.length);
  assert.deepEqual(tagsIn(LANGUAGE_CODES.map(languageName)).listed, []);
  assert.ok(!LANGUAGE_CODES.some((code) => BOT_TAGS.includes(languageName(code))));
  assert.equal(languageLabel("fr"), "French (Français)");
  assert.equal(languageLabel("en"), "English");
});

test("the language is the one of the bot, or else its first tag that names one", () => {
  assert.equal(languageOf({ language: "fr", tags: ["German"] }), "fr");
  assert.equal(languageOf({ language: "Italiano" }), "it");
  assert.equal(languageOf({ language: "xx", tags: ["Fantasy", " español ", "German"] }), "es");
  for (const nothing of [{}, { language: null }, { language: 3 }, { language: "constructor" }, { tags: ["Fantasy", "French toast", "fr"] }]) assert.equal(languageOf(nothing), undefined);
  assert.deepEqual(tagsWithLanguage({ language: "en", tags: ["sailor", "French", "Horror"] }), ["Horror", "English", "sailor", "French"], "what a reader finds first is the language of the bot");
  assert.deepEqual(tagsWithLanguage({ tags: ["sailor"] }), ["sailor"]);
  assert.deepEqual(withoutLanguage(["sailor", "French", "German"], "any"), ["sailor"]);
});

test("a tag that names a language fills the field of an imported bot, and leaves its tags", () => {
  assert.deepEqual(cardWith(["Fantasy", "Français", "sailor"]), { name: "Tamsin", language: "fr", tags: ["Fantasy", "sailor"] });
  assert.deepEqual(cardWith(["French"]), { name: "Tamsin", language: "fr" });
  assert.deepEqual(cardWith(["sailor"]), { name: "Tamsin", tags: ["sailor"] });
  assert.deepEqual(cardWith("French"), { name: "Tamsin" });
});

test("the language of a bot goes to its file, back from it, and to the library", () => {
  const dir = mkdtempSync(join(tmpdir(), "lore-language-"));
  try {
    cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true });
    const u = new Universe(dir), file = "odile-marsh.yaml", bot = () => listBots(u).bots.find((b) => b.file === file)!;
    assert.throws(() => saveBot(u, file, bot().hash, { language: "xx" }), /not a language of the list/);
    assert.throws(() => saveBot(u, file, bot().hash, { language: ["fr"] }), /must be a text/);
    saveBot(u, file, bot().hash, { language: "fr", tags: ["Horror", "lighthouse"] });
    for (const withLorebook of [true, false]) {
      const { json, png } = exportBot(u, file, withLorebook), { fields } = readCharacter(Buffer.from(png!.data, "base64"));
      assert.deepEqual(JSON.parse(json!).data.tags, ["Horror", "French", "lighthouse"]);
      assert.deepEqual([fields.language, fields.tags], ["fr", ["Horror", "lighthouse"]]);
    }
    const image = Buffer.from(exportBot(u, file, true).png!.data, "base64"), { image: shown, key } = describe("odile.png", image)!, entry = { ...shown, key, id: "a".repeat(40), size: image.length };
    assert.deepEqual([shown.language, shown.tags], ["fr", ["Horror"]]);
    assert.equal(readIndex(formatIndex([entry]))![0]!.language, "fr");
    assert.equal(readIndex(formatIndex([{ ...entry, language: "xx" }]))![0]!.language, undefined, "one that a later version may have");
    const { language: _, ...without } = entry;
    assert.ok(!formatIndex([without]).includes("language"));
    assert.match(worldReadme("Saltmere", [{ image: shown, path: "bots/Odile.png" }]), /Language: French\n/);
    assert.ok(!galleryReadme([{ name: "Saltmere", bots: [shown] }]).includes("French"));
    assert.match(galleryReadme([{ name: "Saltmere", bots: [shown, { ...shown, path: "b.png", language: "en" }] }]), /<sub>French<\/sub>/);

    saveBot(u, file, bot().hash, { language: "" });
    assert.ok(!("language" in bot().fields));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a new bot starts with the language of the others, or else the one that AI writes in", () => {
  const dir = mkdtempSync(join(tmpdir(), "lore-language-"));
  try {
    const u = createWorld("Fernmoor", join(dir, "world")), bot = (file: string) => listBots(u).bots.find((b) => b.file === file)!;
    const make = (name: string) => { const file = createBot(u, name); return [file, bot(file).fields.language] as const; };
    const speaks = (file: string, language: string) => saveBot(u, file, bot(file).hash, { language });
    const settings = (language: string) => saveSettings(u, { name: "Fernmoor", maxTokens: null, genericKeys: [], language });
    const [first, none] = make("One");
    assert.equal(none, undefined);
    settings("French");
    assert.equal(make("Two")[1], "fr");
    speaks(first, "de");
    const [third] = make("Three");
    speaks(third, "de");
    assert.equal(make("Four")[1], "de", "most of them, whatever the world says");
    assert.equal(bot("two.yaml").fields.language, "fr", "a bot that is there does not change");
    for (const { file } of listBots(u).bots) removeBot(u, file, bot(file).hash);
    settings("Catalan");
    assert.equal(make("Five")[1], undefined, "not in the list of the library");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
