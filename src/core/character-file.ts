/** Brings in a character file, from this tool, SillyTavern or anywhere else: the bot, and the world or the flat lorebook inside. */
import { stringify } from "yaml";
import { BOT_FIELDS, GREETINGS, NOTE, PERSONA, PERSONA_NAME, personaText, SETTINGS } from "./bot-fields.js";
import { LANGUAGE, languageOf, withoutLanguage } from "./bot-language.js";
import { addBot, listBots } from "./bots.js";
import { Card, CHILDREN, LoreError, type Meta, sameValue } from "./card.js";
import { addCards, botsOf, createWorldCard, linkToBot } from "./edit.js";
import { childrenOf, isOn } from "./export.js";
import { linksOf } from "./links.js";
import { addList, LIST } from "./sections.js";
import { hash } from "./universe.js";
import { greetingWithLevel, isNoteWithLevels, LEVELS, levelsOf } from "./levels.js";
import { cleanPng, characterIn, isPng } from "./png.js";
import { isNoImage } from "./no-image.js";
import { checkShared, copiesOf, EXTENSION, type SharedWorld, sealOf } from "./shared-world.js";
import { creatorNotes, PERSONA_EXTENSION, personaSection } from "./sillytavern.js";
import { isInside } from "./tree.js";
import type { Universe } from "./universe.js";
import { LAYOUT } from "./upgrade.js";
import { toCards } from "./world-info.js";
import { writeWorld } from "./worlds.js";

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
  name: string; creator: string; description: string; notes: string; persona: string; settings: string;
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

/** `picture`: the image of a character whose file has none, as a PNG. */
export function readCharacter(file: Buffer, picture?: Buffer): Character {
  const image = isPng(file) ? file : picture && isPng(picture) ? picture : undefined, json = image === file ? characterIn(image) : file.toString("utf8").replace(/^﻿/, "");
  if (json === undefined) throw new LoreError("There is no character inside this image. It must be the original PNG: many sites and chat apps remove what is hidden in an image.");
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { /* handled below */ }
  // The first version of the format has its fields at the top.
  const data = isObject(raw) ? (isObject(raw.data) ? raw.data : raw) : undefined, name = line(data?.name);
  if (!data || !name) throw new LoreError(image === file ? "The character inside this image is damaged." : "This file is not a character. Choose a PNG or a JSON that has one.");
  const extensions = isObject(data.extensions) ? data.extensions : {}, note = isObject(extensions.depth_prompt) ? extensions.depth_prompt.prompt : "";

  let world: Character["world"], problem: string | undefined;
  const book = isObject(data.character_book) ? data.character_book : {}, entries = list(book.entries).filter(isObject);
  if (extensions[EXTENSION] !== undefined) {
    try { const found = checkShared(extensions[EXTENSION]); world = { ...found, isStale: found.shared.seal !== sealOf(entries) }; }
    catch (e) { if (!(e instanceof LoreError)) throw e; problem = e.message; }
  }

  const fields: Meta = { name };
  for (const { key } of BOT_FIELDS) {
    const value = text(key === NOTE ? note : key === "creator_notes" ? data[key] ?? data.creatorcomment : data[key]);
    if (![PERSONA, PERSONA_NAME, SETTINGS].includes(key) && value.trim()) fields[key] = value;
  }
  const greetings = list(data.alternate_greetings).filter((g) => typeof g === "string").map(text);
  if (greetings.length) fields[GREETINGS] = greetings;
  for (const key of ["creator", "character_version"]) if (line(data[key])) fields[key] = line(data[key]);
  if (Array.isArray(data.tags)) {
    const tags = words(data.tags), language = languageOf({ tags }), others = withoutLanguage(tags, language);
    if (language !== undefined) fields[LANGUAGE] = language;
    if (others.length) fields.tags = others;
  }
  // The notes have the persona and the settings at the end: they are put apart again, unless someone changed them.
  const own = world?.shared.bot.fields, apart = extensions[PERSONA_EXTENSION];
  if (own && [PERSONA, PERSONA_NAME, SETTINGS].some((k) => text(own[k]).trim()) && creatorNotes(own) === text(fields.creator_notes)) {
    for (const k of [PERSONA, PERSONA_NAME, SETTINGS]) if (text(own[k]).trim()) fields[k] = text(own[k]);
    if (text(own.creator_notes).trim()) fields.creator_notes = text(own.creator_notes);
    else delete fields.creator_notes;
  } else if (isObject(apart)) {
    // Without its world, or with notes that changed since: the persona is taken out of the notes if it is still there as it was.
    const { name: played, description } = apart, said = { ...(line(played) && { [PERSONA_NAME]: line(played) }), ...(text(description).trim() && { [PERSONA]: text(description) }) };
    const notes = text(fields.creator_notes), section = personaSection(personaText(said)), at = `\n\n${notes}\n\n`.indexOf(`\n\n${section}\n\n`);
    Object.assign(fields, said);
    if (at >= 0) {
      const left = [notes.slice(0, at).trim(), notes.slice(at + section.length).trim()].filter(Boolean).join("\n\n");
      if (left) fields.creator_notes = left;
      else delete fields.creator_notes;
    }
  }
  // The levels are written in the note and in the first messages: what the author wrote comes back, unless someone changed them.
  const levels = own && levelsOf(own);
  if (levels) {
    fields[LEVELS] = levels;
    if (isNoteWithLevels(text(fields[NOTE]), text(own[NOTE]), levels, languageOf(own))) { if (text(own[NOTE]).trim()) fields[NOTE] = text(own[NOTE]); else delete fields[NOTE]; }
    if (text(fields.first_mes) === greetingWithLevel(text(own.first_mes), levels)) fields.first_mes = text(own.first_mes);
    const mine = list(own[GREETINGS]).map(text);
    if (sameValue(greetings, mine.map((g) => greetingWithLevel(g, levels))) && mine.length) fields[GREETINGS] = mine;
  }
  return {
    fields, flat: toCards(entries), bookName: line(book.name), ...(image && !isNoImage(image) && { image: cleanPng(image) }), ...(world && { world }), ...(problem && { problem }),
  };
}

export function viewOf(character: Character): CharacterView {
  const { fields, world, flat, problem } = character, cards = world?.cards ?? flat, has = (k: string) => text(fields[k]);
  const isOff = (c: Card) => !c.enabled || cards.some((p) => !p.enabled && isInside(c.rel, p.rel));
  return {
    name: String(fields.name), creator: has("creator"), description: has("description").slice(0, 600), notes: has("creator_notes").slice(0, 2000), persona: personaText(fields).slice(0, 4000), settings: has(SETTINGS).slice(0, 4000),
    fields: [...BOT_FIELDS.map((f) => f.key), GREETINGS].filter((k) => k in fields),
    ...(world && { world: world.name }), isStale: world?.isStale ?? false, ...(problem && { problem }),
    cards: cards.map((c) => ({ path: c.rel, name: c.name, tags: c.tags, isOff: isOff(c) })),
    flat: world?.isStale ? flat.map((c) => c.name) : [],
    scripts: cards.filter((c) => c.isScripted).map((c) => c.name),
  };
}

const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

/**
 * The same for two images that say the same: the bot, its picture, and the cards that are on, whatever the names of the
 * files and the way they are written. Undefined without a world inside.
 */
export function contentOf({ fields, image, world }: Character): string | undefined {
  if (!world) return undefined;
  const cards = world.cards.filter((c) => isOn(c, world.cards)), isHere = (path: string) => cards.some((c) => c.rel === path);
  return hash(JSON.stringify(sorted([world.name, fields, image ? hash(image.toString("base64")) : "", cards.sort((a, b) => (a.rel < b.rel ? -1 : 1)).map((c) => {
    const { bots: _, links: __, level: ___, ...meta } = c.meta, links = linksOf(c.meta).filter((l) => isHere(l.to));
    // Opening a world adds the lists that are missing.
    const body = !c.isWorld && c.isEntry && !LIST.test(c.body) && childrenOf(c, cards).length ? addList(c.body, CHILDREN) : c.body;
    return [c.rel, meta, links, c.level ? { ...c.level, bot: c.level.bot === world.shared.bot.file } : "", body.trim()];
  })])));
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
    if (!("bots" in c.meta) && !c.level) continue;
    const { bots: _, ...meta } = c.meta;
    if (before && c.level?.bot === before) meta.level = { ...c.level, bot: now };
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

export function knownCopies(character: Character, roots: string[], folder: string, given?: Record<string, string>): KnownCopy[] {
  const name = String(character.fields.name).toLowerCase();
  return copiesOf(character.world?.shared.id ?? "", roots, folder, given).map((u) => ({
    root: u.root, name: u.name, differences: differencesWith(u, character), hasBot: listBots(u).bots.some((b) => b.name.trim().toLowerCase() === name),
  }));
}

export interface Added { file: string; cards: number; /** The names that the world already had: nothing is replaced. */ twins: string[] }

/** Adds the bot to a world and, with `lore`, the cards next to those that are there. Nothing that is there changes. */
export function addCharacter(universe: Universe, character: Character, { lore = false, flat = false } = {}): Added {
  const here = universe.loadAll(), cards = !lore ? [] : character.world && !flat ? character.world.cards : character.flat;
  const file = addBot(universe, character.fields, character.image, baseOf(character)), before = character.world?.shared.bot.file;
  const names = new Set(here.map((c) => c.name.trim().toLowerCase())), moved = addCards(universe, cards, { before, now: file });
  return { file, cards: moved.size, twins: cards.filter((c) => names.has(c.name.trim().toLowerCase())).map((c) => c.name) };
}
