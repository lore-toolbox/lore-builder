/** The worlds of this computer, for the page My worlds: those of the usual folder, and those that were opened from elsewhere. */
import { readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { listBots } from "./bots.js";
import { cardImages, imageVersion } from "./card-images.js";
import { DELETED_FOLDER } from "./deleted.js";
import { pageFiles, readPage } from "./page.js";
import { WORLD_CARD } from "./tree.js";
import { Universe } from "./universe.js";
import { defaultFolder } from "./settings-folder.js";
import { type RecentWorlds, type WorldInfo, worldInfo } from "./worlds.js";

/** `picture`: the image of its World card, or else one of its page, or else the image of its first bot that has one. `problem`: why it cannot be opened. */
export interface WorldTile extends WorldInfo { cards: number; bots: string[]; picture?: { of: "card" | "page" | "bot"; file: string; version: string }; isElsewhere: boolean; problem?: string }

/** The folders of the worlds. A copy made by hand in the usual folder is there too. `library` is not a world, wherever it is. */
export function worldFolders(recent: RecentWorlds, folder = defaultFolder()): string[] {
  let inside: string[] = [];
  try { inside = readdirSync(folder).filter((n) => !n.startsWith(".") && n !== DELETED_FOLDER && !n.endsWith(".partial")).map((n) => join(folder, n)); } catch { /* not made yet */ }
  const roots = [...recent.all(), ...inside].flatMap((path) => {
    try { const u = new Universe(path); return u.exists() && basename(dirname(u.root)) !== DELETED_FOLDER ? [u.root] : []; } catch { return []; }
  });
  return [...new Set(roots)];
}

function pictureOf(universe: Universe): WorldTile["picture"] {
  const own = cardImages(universe).get(WORLD_CARD);
  if (own !== undefined) return { of: "card", file: WORLD_CARD, version: imageVersion(universe, own) };
  const file = pagePictureOf(universe);
  if (file !== undefined) return { of: "page", file, version: file };
  const bot = listBots(universe).bots.find((b) => b.image !== undefined);
  return bot && { of: "bot", file: bot.file, version: bot.image! };
}

/** The picture that the author chose for the page of the world, or else the first one there. */
export function pagePictureOf(universe: Universe): string | undefined {
  let chosen: unknown;
  try { chosen = readPage(universe).choices.picture; } catch { /* the page has a problem of its own */ }
  const files = pageFiles(universe).map((f) => f.slice("page/".length)).filter((f) => /^[^.].*\.(jpe?g|png)$/i.test(f));
  return files.find((f) => f === chosen) ?? files.sort()[0];
}

/** Last edited first. */
export function listWorlds(recent: RecentWorlds, folder = defaultFolder()): WorldTile[] {
  return worldFolders(recent, folder).flatMap((root): WorldTile[] => {
    const universe = new Universe(root), isElsewhere = dirname(root) !== new Universe(folder).root;
    try {
      const info = worldInfo(root), cards = universe.paths().length;
      try { universe.config(); } catch (e) { return [{ ...info, cards, bots: [], isElsewhere, problem: (e as Error).message }]; }
      const picture = pictureOf(universe);
      return [{ ...info, cards, bots: listBots(universe).bots.map((b) => b.name), isElsewhere, ...(picture && { picture }) }];
    } catch { return []; } // it goes away while it is read
  }).sort((a, b) => b.lastEdited - a.lastEdited);
}
