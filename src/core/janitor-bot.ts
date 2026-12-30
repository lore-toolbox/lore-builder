/**
 * A bot for JanitorAI. It takes the bot from a PNG in the format of SillyTavern, but not the lorebook inside it (seen on their site
 * on 2026-12-30). So there are up to three files: the bot, the lorebook, and the script for what a lorebook cannot do there.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listBots } from "./bots.js";
import { Card } from "./card.js";
import { type Character, viewOf, worldFromCharacter } from "./character-file.js";
import { build, type BuildResult } from "./export.js";
import { janitorScript, type ScriptResult } from "./janitor-script.js";
import { janitorBotFile } from "./names.js";
import { exportBot } from "./sillytavern.js";
import { Universe } from "./universe.js";

/** A PNG, in base64. */
export interface BotImage { fileName: string; data: string }

/** The image with the bot only: the lorebook would not be read, and would only show its secrets. */
export function botForJanitor(universe: Universe, file: string): BotImage {
  const { png } = exportBot(universe, file, false, false, undefined, false, undefined, true);
  return { fileName: janitorBotFile(universe.name, listBots(universe).bots.find((b) => b.file === file)!.name), data: png!.data };
}

export interface JanitorFiles { world: string; bot: BotImage; cards: number; lorebook?: BuildResult; script?: ScriptResult; /** The cards with a script of their author, which JanitorAI would run. */ scripts: string[] }

/** The same from the image of someone else, without adding anything to the worlds of this computer. */
export function filesForJanitor(character: Character): JanitorFiles {
  const work = mkdtempSync(join(tmpdir(), "lore-janitor-"));
  try {
    const isFlat = !character.world || character.world.isStale, universe = new Universe(worldFromCharacter(character, work, isFlat)), { file } = listBots(universe).bots[0]!;
    // A lorebook without a tree gets a card for its world here, which its author did not write.
    if (isFlat) for (const c of universe.loadAll()) if (c.isWorld) rmSync(join(universe.world, c.rel));
    // The ids are those of the lorebook of its author.
    for (const c of universe.loadAll()) if (c.id) { const { id: _, ...meta } = c.meta; universe.save(new Card(c.rel, meta, c.body)); }
    const cards = universe.loadAll().filter((c) => c.isEntry).length, script = janitorScript(universe, file);
    return { world: universe.name, bot: botForJanitor(universe, file), cards, scripts: viewOf(character).scripts, ...(cards && { lorebook: build(universe) }), ...(!script.isEmpty && { script }) };
  } finally { rmSync(work, { recursive: true, force: true }); }
}
