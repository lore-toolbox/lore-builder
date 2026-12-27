/** Brings in a character file, from this tool, SillyTavern or anywhere else: the bot, and the world or the flat lorebook inside. */
import { stringify } from "yaml";
import { BOT_FIELDS, GREETINGS, NOTE, PERSONA } from "./bot-fields.js";
import { addBot, listBots } from "./bots.js";
import { Card, DEFAULTS, LOGIC, LoreError, type Meta, sameValue, slug } from "./card.js";
import { addMissingLists, botsOf, createWorldCard, freePath, linkToBot, withTags } from "./edit.js";
import { cleanPng, characterIn, isPng } from "./png.js";
import { isNoImage } from "./no-image.js";
import { checkShared, copiesOf, EXTENSION, type SharedWorld, sealOf } from "./shared-world.js";
import { creatorNotes } from "./sillytavern.js";
import { INBOX, insideOf, isInside, topOf, WORLD_CARD } from "./tree.js";
import type { Universe } from "./universe.js";
import { LAYOUT } from "./upgrade.js";
import { writeWorld } from "./worlds.js";

const MAX_ENTRIES = 5000;

export interface Character {
  /** As in a file of bots/. */
  fields: Meta;
  image?: Buffer;
  /** The lorebook that SillyTavern sees, as cards of the inbox. */
  flat: Card[];
  bookName: string;
  /** The world, when the file was made by this tool. */
  world?: { name: string; cards: Card[]; shared: SharedWorld; /** The flat lorebook was changed elsewhere since. */ isStale: boolean };
  /** Why the world inside cannot be used. */
  problem?: string;
}

/** What the page shows before anything is written. */
export interface CharacterView {
  name: string; creator: string; description: string; notes: string; persona: string;
  /** The fields that have a text, by key. */
  fields: string[];
  world?: string; isStale: boolean; problem?: string;
  cards: { path: string; name: string; tags: string[]; isOff: boolean }[];
  /** The lorebook that SillyTavern sees, when it is not what `cards` shows. */
  flat: string[];
  /** The cards with a script, which JanitorAI would run after an export. */
  scripts: string[];
}

const isObject = (v: unknown): v is Meta => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/\0/g, "") : "");
const line = (v: unknown) => text(v).replace(/\s+/g, " ").trim();
const words = (v: unknown) => (Array.isArray(v) ? v.map(line) : text(v).split(",").map(line)).filter(Boolean);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : isObject(v) ? Object.values(v) : []);

export function readCharacter(file: Buffer): Character {
  const image = isPng(file) ? file : undefined, json = image ? characterIn(image) : file.toString("utf8").replace(/^﻿/, "");
  if (json === undefined) throw new LoreError("There is no character inside this image. It must be the original PNG: many sites and chat apps remove what is hidden in an image.");
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { /* handled below */ }
  // The first version of the format has its fields at the top.
  const data = isObject(raw) ? (isObject(raw.data) ? raw.data : raw) : undefined, name = line(data?.name);
  if (!data || !name) throw new LoreError(image ? "The character inside this image is damaged." : "This file is not a character. Choose a PNG or a JSON that has one.");
  const extensions = isObject(data.extensions) ? data.extensions : {}, note = isObject(extensions.depth_prompt) ? extensions.depth_prompt.prompt : "";

  let world: Character["world"], problem: string | undefined;
  const book = isObject(data.character_book) ? data.character_book : {}, entries = list(book.entries).filter(isObject);
  if (entries.length > MAX_ENTRIES) throw new LoreError("The lorebook in this file is too large.");
  if (extensions[EXTENSION] !== undefined) {
    try { const found = checkShared(extensions[EXTENSION]); world = { ...found, isStale: found.shared.seal !== sealOf(entries) }; }
    catch (e) { if (!(e instanceof LoreError)) throw e; problem = e.message; }
  }

  const fields: Meta = { name };
  for (const { key } of BOT_FIELDS) {
    const value = text(key === NOTE ? note : key === "creator_notes" ? data[key] ?? data.creatorcomment : data[key]);
    if (key !== PERSONA && value.trim()) fields[key] = value;
  }
  const greetings = list(data.alternate_greetings).filter((g) => typeof g === "string").map(text);
  if (greetings.length) fields[GREETINGS] = greetings;
  for (const key of ["creator", "character_version"]) if (line(data[key])) fields[key] = line(data[key]);
  if (words(data.tags).length && Array.isArray(data.tags)) fields.tags = words(data.tags);
  // The notes have the persona at the end: they are put apart again, unless someone changed them.
  const own = world?.shared.bot.fields;
  if (own && text(own[PERSONA]).trim() && creatorNotes(own) === text(fields.creator_notes)) {
    fields[PERSONA] = text(own[PERSONA]);
    if (text(own.creator_notes).trim()) fields.creator_notes = text(own.creator_notes);
    else delete fields.creator_notes;
  }
  return {
    fields, flat: toCards(entries), bookName: line(book.name), ...(image && !isNoImage(image) && { image: cleanPng(image) }), ...(world && { world }), ...(problem && { problem }),
  };
}

/** The entries of a lorebook that has no tree, in its order. */
function toCards(entries: Meta[]): Card[] {
  const used = new Set<string>(), order = (e: Meta) => (typeof e.insertion_order === "number" ? e.insertion_order : 0);
  const filled = entries.filter((e) => text(e.content).trim() || words(e.keys).length);
  return filled.toSorted((a, b) => order(a) - order(b)).map((e, i) => {
    const keys = words(e.keys), content = text(e.content), name = (line(e.comment) || line(e.name) || keys[0] || `Entry ${i + 1}`).slice(0, 200);
    const x = isObject(e.extensions) ? e.extensions : {}, secondary = e.selective === false ? [] : words(e.secondary_keys);
    const logic = secondary.length ? LOGIC[Number(x.selectiveLogic ?? 0)] : undefined;
    const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined), flag = (v: unknown) => (typeof v === "boolean" ? v : undefined);
    const settings: Meta = {
      constant: flag(e.constant), enabled: flag(e.enabled), case_sensitive: flag(x.case_sensitive ?? e.case_sensitive), matchWholeWords: flag(x.match_whole_words),
      probability: x.useProbability === false ? undefined : number(x.probability), minMessages: number(x.delay),
      inclusionGroupRaw: line(x.group), prioritizeInclusion: flag(x.group_override), groupWeight: number(x.group_weight),
    };
    const base = slug(name).slice(0, 80);
    let file = base;
    for (let n = 2; used.has(file); n++) file = `${base}-${n}`;
    used.add(file);
    return new Card(`${INBOX}/${file}.md`, {
      name, order: i + 1, keys, ...(secondary.length && { secondary }), ...(logic && logic !== "and_any" && { logic }),
      ...Object.fromEntries(Object.entries(settings).filter(([k, v]) => v !== undefined && !sameValue(v, DEFAULTS[k]))),
    }, content);
  });
}

export function viewOf(character: Character): CharacterView {
  const { fields, world, flat, problem } = character, cards = world?.cards ?? flat, has = (k: string) => text(fields[k]);
  const isOff = (c: Card) => !c.enabled || cards.some((p) => !p.enabled && isInside(c.rel, p.rel));
  return {
    name: String(fields.name), creator: has("creator"), description: has("description").slice(0, 600), notes: has("creator_notes").slice(0, 2000), persona: has(PERSONA).slice(0, 4000),
    fields: [...BOT_FIELDS.map((f) => f.key), GREETINGS].filter((k) => k in fields),
    ...(world && { world: world.name }), isStale: world?.isStale ?? false, ...(problem && { problem }),
    cards: cards.map((c) => ({ path: c.rel, name: c.name, tags: c.tags, isOff: isOff(c) })),
    flat: world?.isStale ? flat.map((c) => c.name) : [],
    scripts: cards.filter((c) => c.isScripted).map((c) => c.name),
  };
}

const baseOf = ({ world }: Character) => world?.shared.bot.file.replace(/\.yaml$/, "") || undefined;

/** Makes a new world in the folder `into`, with the bot. With `flat`, from the lorebook that SillyTavern sees. Returns its folder. */
export function worldFromCharacter(character: Character, into: string, flat = false): string {
  const { fields, world } = character, bot = String(fields.name);
  if (world && !flat) {
    return writeWorld(world.name, Object.entries(world.shared.files), into, (u) => { relink(u, world.shared.bot.file, addBot(u, fields, character.image, baseOf(character))); });
  }
  const name = character.bookName || bot;
  return writeWorld(name, [["world.yaml", `${stringify({ name })}generic_keys: []\nlayout: ${LAYOUT}\n`]], into, (u) => {
    createWorldCard(u, name);
    for (const c of character.flat) u.save(c);
    addBot(u, fields, character.image);
  });
}

/** The cards that remember the bot get the name of its file here. */
function relink(universe: Universe, before: string, now: string) {
  for (const c of universe.loadAll()) {
    if (!("bots" in c.meta)) continue;
    const { bots: _, ...meta } = c.meta;
    universe.save(new Card(c.rel, meta, c.body));
    if (before && botsOf(c.meta).includes(before)) linkToBot(universe, c.rel, now);
  }
}

/** How many cards of the file are not in a world, or are different there. */
export function differencesWith(universe: Universe, { world }: Character): number {
  const here = new Map(universe.load().cards.map((c) => [c.rel, c]));
  return (world?.cards ?? []).filter((c) => { const mine = here.get(c.rel); return !mine || mine.name !== c.name || mine.text !== c.text || !sameValue(mine.keys, c.keys); }).length;
}

/** A world of this computer that is a copy of the one in the file. */
export interface KnownCopy { root: string; name: string; /** How many cards of the file it does not have, or has with another text. */ differences: number; /** It has a bot of this name. */ hasBot: boolean }

export function knownCopies(character: Character, roots: string[], folder: string): KnownCopy[] {
  const name = String(character.fields.name).toLowerCase();
  return copiesOf(character.world?.shared.id ?? "", roots, folder).map((u) => ({
    root: u.root, name: u.name, differences: differencesWith(u, character), hasBot: listBots(u).bots.some((b) => b.name.trim().toLowerCase() === name),
  }));
}

export interface Added { file: string; cards: number; /** The names that the world already had: nothing is replaced. */ twins: string[] }

/** Adds the bot to a world and, with `lore`, the cards next to those that are there. Nothing that is there changes. */
export function addCharacter(universe: Universe, character: Character, { lore = false, flat = false } = {}): Added {
  const here = universe.loadAll(), cards = !lore ? [] : character.world && !flat ? character.world.cards : character.flat;
  const file = addBot(universe, character.fields, character.image, baseOf(character)), before = character.world?.shared.bot.file;
  const names = new Set(here.map((c) => c.name.trim().toLowerCase())), last = Math.max(0, ...here.map((c) => c.order).filter(Number.isFinite));
  // A card goes with what is inside it, to the same section.
  const roots = cards.filter((c) => !cards.some((p) => isInside(c.rel, p.rel)) || c.rel === WORLD_CARD), moved = new Map<string, string>();
  for (const root of roots) {
    const isWorld = root.rel === WORLD_CARD, base = isWorld ? `${INBOX}/${slug(root.name).slice(0, 80)}` : insideOf(root.rel);
    const target = freePath(universe, base);
    for (const c of isWorld ? [root] : cards.filter((c) => c === root || isInside(c.rel, root.rel))) {
      const rel = c === root ? target : insideOf(target) + c.rel.slice(insideOf(root.rel).length);
      // Its id belongs to another lorebook.
      const { id: _, bots: __, ...meta } = c.meta;
      if (Number.isFinite(c.order)) meta.order = last + c.order;
      if (before && botsOf(c.meta).includes(before)) meta.bots = [file];
      universe.save(new Card(rel, topOf(rel) === topOf(c.rel) ? meta : withTags(meta, c.tags, rel), c.body));
      moved.set(c.rel, rel);
    }
  }
  if (cards.length) addMissingLists(universe);
  return { file, cards: moved.size, twins: cards.filter((c) => names.has(c.name.trim().toLowerCase())).map((c) => c.name) };
}
