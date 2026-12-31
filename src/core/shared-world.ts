/**
 * The world inside a bot's file. SillyTavern only knows a flat lorebook, so what it has no place for, such as the tree,
 * goes with it in `extensions.lore_builder` of the character: the files of the world, as they are on disk.
 * SillyTavern keeps the extensions that it does not know.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isMap, parse, parseDocument } from "yaml";
import { Card, formatCard, LoreError, type Meta, parseCard } from "./card.js";
import { botsOf } from "./edit.js";
import { isOn } from "./export.js";
import { linksOf } from "./links.js";
import { hash, Universe, writeAtomic } from "./universe.js";
import { isWorldFile } from "./world-files.js";

export const EXTENSION = "lore_builder";
const VERSION = 1, MAX_FILES = 5000, MAX_PATH = 200;

export interface SharedWorld {
  version: number;
  /** The same in every copy of a world, so that two of its bots do not make two worlds. */
  id: string;
  /** world.yaml and the cards, by path from the folder of the world. */
  files: Record<string, string>;
  /** Its file here, for the cards that remember it, and the fields that a character has no place for. */
  bot: { file: string; fields: Meta };
  /** Of the lorebook next to it, to see whether it was changed elsewhere since. */
  seal: string;
}

/** Entries of a character book, by what matters of them. SillyTavern writes them again with other fields and another order. */
export const sealOf = (entries: Meta[]) => hash(JSON.stringify(entries
  .map((e) => JSON.stringify([e.comment ?? e.name ?? "", e.keys ?? [], e.secondary_keys ?? [], String(e.content ?? "").trim(), e.enabled !== false])).sort()));

const settingsOf = (text: string): Meta => {
  try { const read = parse(text, { maxAliasCount: 10 }); return read && typeof read === "object" && !Array.isArray(read) ? read as Meta : {}; }
  catch { return {}; }
};
/** The id of a world in its settings. */
export const idIn = (text: string) => { const id = settingsOf(text).share_id; return typeof id === "string" && /^[\w-]{8,64}$/.test(id) ? id : ""; };

/** The id of a world, empty until it is shared for the first time. */
export function shareId(universe: Universe): string {
  try { return idIn(readFileSync(universe.settings, "utf8")); } catch { return ""; }
}

/** The id for a world that has none yet. Without `write`, it only goes in the image, and the world stays as it is. */
export interface NewShareId { id: string; write: boolean }

/** The id of a world and its settings with it, given to the world if it has none. */
function giveShareId(universe: Universe, given: NewShareId = { id: randomUUID(), write: true }): { id: string; settings: string } {
  const text = readFileSync(universe.settings, "utf8"), known = shareId(universe), { id } = given;
  if (known) return { id: known, settings: text };
  universe.config(); // refuses to touch an unreadable file
  const doc = parseDocument(text);
  if (doc.contents !== null && !isMap(doc.contents)) throw new LoreError("world.yaml has no settings.");
  let settings = `${text.trimEnd()}\n# Recognizes this world in the images that share it\nshare_id: ${id}\n`;
  if (doc.has("share_id")) { doc.set("share_id", id); settings = doc.toString({ lineWidth: 0 }); }
  if (idIn(settings) !== id) throw new LoreError("world.yaml is written in a way that cannot be changed from here.");
  if (given.write) writeAtomic(universe.settings, settings);
  return { id, settings };
}

/** The settings of a world as they are once it has this id. Changes nothing. */
export const settingsWith = (universe: Universe, id: string) => giveShareId(universe, { id, write: false }).settings;

/** Gives its id to a world that has none yet. */
export const keepShareId = (universe: Universe, id: string) => { giveShareId(universe, { id, write: true }); };

/** The world as it goes in the file of a bot. The private notes are never in it. The drafts and the cards that are off stay out, unless `withOff`. */
export function shareWorld(universe: Universe, bot: { file: string; fields: Meta }, cards: Card[], withOff: boolean, seal: string, given?: NewShareId): SharedWorld {
  const { id, settings } = giveShareId(universe, given), files: Record<string, string> = { "world.yaml": settings };
  const isIn = (c?: Card) => c !== undefined && isWorldFile(`world/${c.rel}`) && (withOff || isOn(c, cards));
  for (const c of cards.filter(isIn)) {
    const path = `world/${c.rel}`;
    const text = universe.read(c.rel), bots = botsOf(c.meta), { bots: _, ...meta } = c.meta, isOfOther = c.level && c.level.bot !== bot.file;
    if (isOfOther) meta.level = { ...c.level, bot: "" }; // it still waits, for nobody
    // A link to a card that stays here would tell that it exists.
    const links = linksOf(c.meta), shown = links.filter((l) => isIn(cards.find((o) => o.rel === l.to))), hidesLink = shown.length < links.length;
    if (hidesLink && shown.length) meta.links = shown;
    else if (hidesLink) delete meta.links;
    // The other bots are not in this file: their names stay here.
    files[path] = isOfOther || hidesLink || bots.some((b) => b !== bot.file)
      ? formatCard(new Card(c.rel, bots.includes(bot.file) ? { ...meta, bots: [bot.file] } : meta, c.body), text) : text;
  }
  return { version: VERSION, id, files, bot, seal };
}

/** Checks what comes from a file that anyone may have made. Throws if it cannot be used. */
export function checkShared(raw: unknown): { shared: SharedWorld; cards: Card[]; name: string } {
  const wrong = (what: string) => new LoreError(`The world inside this file cannot be read (${what}).`);
  const isObject = (v: unknown): v is Meta => typeof v === "object" && v !== null && !Array.isArray(v);
  if (!isObject(raw) || !isObject(raw.files) || !isObject(raw.bot)) throw wrong("incomplete");
  if (raw.version !== VERSION) throw wrong("made with another version of Lore Builder: update yours");
  const files = Object.entries(raw.files), seen = new Set<string>(), cards: Card[] = [];
  if (files.length > MAX_FILES) throw wrong("too many cards");
  for (const [path, text] of files) {
    // On Windows and Mac, two names can be the same file.
    const same = path.normalize("NFC").toLowerCase();
    if (typeof text !== "string" || path.length > MAX_PATH || !isWorldFile(path) || !/^world(\.yaml$|\/)/.test(path) || seen.has(same)) throw wrong("a file with a wrong name");
    seen.add(same);
    if (path === "world.yaml") continue;
    const rel = path.slice("world/".length);
    try { cards.push(parseCard(rel, text)); } catch { throw wrong("a damaged card"); }
  }
  const settings = settingsOf(String(raw.files["world.yaml"] ?? "")), name = typeof settings.name === "string" ? settings.name.trim() : "";
  if (!name) throw wrong("no name");
  const { file, fields } = raw.bot;
  return {
    name, cards, shared: {
      version: VERSION, id: idIn(String(raw.files["world.yaml"])), files: raw.files as Record<string, string>, seal: String(raw.seal ?? ""),
      bot: { file: typeof file === "string" && isWorldFile(`bots/${file}`) && file.endsWith(".yaml") ? file : "", fields: isObject(fields) ? fields : {} },
    },
  };
}

/**
 * The worlds of this computer that are copies of a shared one: among `roots`, and in the folder of new worlds.
 * `given` are the ids of those that have an image, but do not have it in their settings yet.
 */
export function copiesOf(id: string, roots: string[], folder: string, given: Record<string, string> = {}): Universe[] {
  if (!id) return [];
  let near: string[] = [];
  try { near = existsSync(folder) ? readdirSync(folder).map((d) => join(folder, d)) : []; } catch { /* cannot be read */ }
  return [...new Set([...roots, ...near])].map((r) => new Universe(r)).filter((u) => u.exists() && (shareId(u) || given[u.root]) === id);
}
