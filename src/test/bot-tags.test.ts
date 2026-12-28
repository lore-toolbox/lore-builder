import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BOT_TAGS, tagIcon, tagsIn } from "../core/bot-tags.js";
import { addBot, listBots, saveBot } from "../core/bots.js";
import { readCharacter } from "../core/character-file.js";
import { describe } from "../core/library.js";
import { formatIndex, readIndex } from "../core/library-index.js";
import { galleryReadme, worldReadme } from "../core/readme.js";
import { exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";

test("the tags of the list are known in any spelling, and the others are kept apart", () => {
  assert.deepEqual(tagsIn(["pirates", "slice-of-life", "FANTASY", "fantasy", "Sci Fi", 1920, null, " "]), { listed: ["Fantasy", "Sci-fi", "Slice of life"], others: ["pirates", "1920"] });
  assert.deepEqual(tagsIn("horror, foggy"), { listed: ["Horror"], others: ["foggy"] });
  assert.deepEqual(tagsIn(["Drama", "slow-burn"]), { listed: ["Slow burn"], others: ["Drama"] }, "one that left the list stays in the file");
  assert.deepEqual(tagsIn(undefined), { listed: [], others: [] });
});

test("each tag has its own emoji", () => {
  assert.equal(new Set(BOT_TAGS.map(tagIcon).filter(Boolean)).size, BOT_TAGS.length);
  assert.equal(tagIcon("Drama"), "");
});

test("the tags of a bot go to its file for SillyTavern, back from it, and to the library", () => {
  const dir = mkdtempSync(join(tmpdir(), "lore-tags-"));
  try {
    cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true });
    const u = new Universe(dir), bot = listBots(u).bots.find((b) => b.file === "odile-marsh.yaml")!;
    assert.throws(() => saveBot(u, bot.file, bot.hash, { tags: "Horror" }), /list of texts/);
    saveBot(u, bot.file, bot.hash, { tags: ["Horror", "lighthouse"] });
    const image = Buffer.from(exportBot(u, bot.file, true).png!.data, "base64"), character = readCharacter(image);
    assert.deepEqual(character.fields.tags, ["Horror", "lighthouse"]);
    const again = addBot(u, character.fields);
    assert.deepEqual(listBots(u).bots.find((b) => b.file === again)!.fields.tags, ["Horror", "lighthouse"]);

    const { image: shown, key } = describe("odile.png", image)!, entry = { ...shown, key, id: "a".repeat(40), size: image.length };
    assert.deepEqual(shown.tags, ["Horror"], "only those of the list");
    assert.deepEqual(readIndex(formatIndex([entry]))![0]!.tags, ["Horror"]);
    const { tags: _, ...without } = entry;
    assert.equal(readIndex(formatIndex([without]))![0]!.tags, undefined, "a list from an earlier version");
    assert.match(worldReadme("Saltmere", [{ image: shown, path: "bots/Odile.png" }]), /Tags: 👻 Horror\n/);
    assert.match(galleryReadme([{ name: "Saltmere", bots: [shown] }]), /<sub>👻 Horror<\/sub>/);
    assert.ok(!galleryReadme([{ name: "Saltmere", bots: [without] }]).includes("<sub>"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
