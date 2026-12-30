/** The bots: the characters one chats with, in bots/<name>.yaml next to world/. They are never part of the lorebook. */
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { Document, isMap, parseDocument } from "yaml";
import { BOT_FIELDS, GREETINGS } from "./bot-fields.js";
import { isLanguage, LANGUAGE, languageOf, languageOfTag } from "./bot-language.js";
import { TAGS } from "./bot-tags.js";
import { Card, compare, LoreError, type Meta, sameValue, slug } from "./card.js";
import { botsOf, ConflictError, linkToBot, moveFile, trashStamp } from "./edit.js";
import { render } from "./export.js";
import { indexOfLevel, LEVELS, levelsOf, levelsProblem } from "./levels.js";
import { cleanPng } from "./png.js";
import { isOfType, withoutEmptyHeadings } from "./sections.js";
import { WORLD_CARD } from "./tree.js";
import { hash, type Universe, writeAtomic } from "./universe.js";
import { keepVersion, restoreHistory, trashHistory } from "./versions.js";

/** `fields` has the name, those of BOT_FIELDS, the other greetings, and any field added by hand. */
export interface Bot {
  file: string; hash: string; name: string; fields: Meta;
  /** Changes with its image. Missing without one. */
  image?: string;
}

const pathOf = (universe: Universe, file: string) => {
  if (!/^[^/\\\0:]+\.yaml$/.test(file) || file.startsWith(".")) throw new LoreError(`invalid bot file: ${file}`);
  return join(universe.bots, file);
};
/** The image of a bot is next to it: bots/<name>.png. */
export const imagePath = (universe: Universe, file: string) => pathOf(universe, file).replace(/\.yaml$/, ".png");
const isText = (v: unknown) => typeof v === "string";

function parseDoc(text: string): Document {
  const doc = parseDocument(text.replace(/^﻿/, "").replace(/\r\n?/g, "\n"));
  if (doc.errors.length) throw new LoreError(`invalid YAML: ${doc.errors[0]!.message}`);
  if (!isMap(doc.contents)) throw new LoreError("it has no fields");
  return doc as unknown as Document;
}

export function parseBot(file: string, text: string): Bot {
  const fields = parseDoc(text).toJS() as Meta;
  for (const { key } of BOT_FIELDS) if (fields[key] != null && !isText(fields[key])) throw new LoreError(`${key} must be a text`);
  const greetings = fields[GREETINGS];
  if (greetings != null && !(Array.isArray(greetings) && greetings.every(isText))) throw new LoreError(`${GREETINGS} must be a list of texts`);
  return { file, hash: hash(text), name: fields.name ? String(fields.name) : file.replace(/\.yaml$/, ""), fields };
}

export const botFiles = (universe: Universe) => !existsSync(universe.bots) ? []
  : readdirSync(universe.bots, { withFileTypes: true }).filter((f) => f.isFile() && /^[^.].*\.yaml$/.test(f.name)).map((f) => f.name).sort(compare);

export function listBots(universe: Universe): { bots: Bot[]; invalid: { file: string; message: string }[] } {
  const bots: Bot[] = [], invalid: { file: string; message: string }[] = [];
  for (const file of botFiles(universe)) {
    try {
      const image = statSync(imagePath(universe, file), { throwIfNoEntry: false });
      bots.push({ ...parseBot(file, readFileSync(pathOf(universe, file), "utf8")), ...(image && { image: `${image.mtimeMs}-${image.size}` }) });
    }
    catch (e) {
      if (!(e instanceof LoreError)) throw e;
      invalid.push({ file, message: e.message });
    }
  }
  return { bots: bots.sort((a, b) => a.name.localeCompare(b.name)), invalid };
}

function freeFile(universe: Universe, base: string): string {
  let free = `${base}.yaml`;
  for (let n = 2; existsSync(join(universe.bots, free)) || existsSync(imagePath(universe, free)); n++) free = `${base}-${n}.yaml`;
  return free;
}

function write(universe: Universe, file: string, doc: Document, fields: Meta) {
  const text = doc.toString({ lineWidth: 0 });
  // Better to refuse than to lose something silently.
  const { fields: now } = parseBot(file, text);
  const lost = Object.keys(fields).find((k) => !sameValue(now[k], fields[k]));
  if (lost) throw new LoreError(`${file}: "${lost}" cannot be saved without changing it`);
  keepVersion(universe.root, "bots", file, text);
  writeAtomic(pathOf(universe, file), text);
}

function checkName(name: unknown): string {
  if (!isText(name) || !(name as string).trim()) throw new LoreError("Give the bot a name.");
  return (name as string).trim();
}

/** What a new bot starts with: the language that most bots of its world have, or else the one that AI writes in there. */
function usualLanguage(universe: Universe): string | undefined {
  const used = listBots(universe).bots.map((b) => languageOf(b.fields)).filter((code) => code !== undefined), times = (code: string) => used.filter((c) => c === code).length;
  return used.length ? used.reduce((a, b) => (times(b) > times(a) ? b : a)) : languageOfTag(universe.config().language ?? "");
}

/** Creates a bot. With `card`, its description starts as the text of that card, which stays in the lorebook and remembers the bot. Returns its file. */
export function createBot(universe: Universe, name: string, card?: string): string {
  const fields: Meta = { name: checkName(name) }, language = usualLanguage(universe);
  if (card !== undefined) {
    const cards = universe.loadAll(), source = cards.find((c) => c.rel === card);
    if (!source) throw new LoreError(`${card} is no longer there.`);
    fields.description = render(source, cards);
  }
  if (language !== undefined) fields[LANGUAGE] = language;
  const file = freeFile(universe, slug(fields.name as string));
  write(universe, file, new Document(fields) as unknown as Document, fields);
  if (card !== undefined) linkToBot(universe, card, file);
  return file;
}

/** Adds a bot that comes from a file, with its image. `base` is the name of its file here, if it is free. */
export function addBot(universe: Universe, fields: Meta, image?: Buffer, base = slug(String(fields.name)).slice(0, 80)): string {
  const file = freeFile(universe, base);
  write(universe, file, new Document(fields) as unknown as Document, { ...fields, name: checkName(fields.name) });
  if (image) writeAtomic(imagePath(universe, file), cleanPng(image));
  return file;
}

function readUnchanged(universe: Universe, file: string, expected: string): string {
  const path = pathOf(universe, file);
  if (!existsSync(path)) throw new ConflictError(`${file} no longer exists`);
  const text = readFileSync(path, "utf8");
  if (hash(text) !== expected) throw new ConflictError(`${file} changed on disk`);
  return text;
}

/** Changes some fields: an empty one is removed. Comments, and the fields that the page does not know, are kept. Returns the new hash. */
export function saveBot(universe: Universe, file: string, expected: string, changes: Meta): string {
  const doc = parseDoc(readUnchanged(universe, file, expected));
  const known = [...BOT_FIELDS.map((f) => f.key), "name", GREETINGS, TAGS, LANGUAGE, LEVELS], before = levelsOf(doc.toJS() as Meta);
  for (const [key, value] of Object.entries(changes ?? {})) {
    if (!known.includes(key)) throw new LoreError(`unknown field: ${key}`);
    if (key === "name") { doc.set(key, checkName(value)); continue; }
    if (key === LEVELS && value) {
      const problem = levelsProblem(value);
      if (problem) throw new LoreError(problem);
      doc.set(key, doc.createNode(levelsOf({ [LEVELS]: value })));
      continue;
    }
    if (key === GREETINGS || key === TAGS) {
      if (!Array.isArray(value) || !value.every(isText)) throw new LoreError(`${key} must be a list of texts`);
    } else if (!isText(value)) throw new LoreError(`${key} must be a text`);
    if (key === LANGUAGE && value && !isLanguage(value)) throw new LoreError(`${String(value)} is not a language of the list`);
    const empty = Array.isArray(value) ? !value.length : !(value as string).trim();
    if (empty) doc.delete(key);
    else doc.set(key, doc.createNode(value));
  }
  write(universe, file, doc, doc.toJS() as Meta);
  const after = levelsOf(doc.toJS() as Meta);
  // A level with another name, at the same place: the cards that wait for it follow.
  if (LEVELS in changes && before && after && before.list.length === after.list.length) {
    for (const c of universe.load().cards) {
      const i = c.level?.bot === file ? indexOfLevel(before, c.level.from) : -1;
      if (i >= 0 && indexOfLevel(after, c.level!.from) < 0) universe.save(new Card(c.rel, { ...c.meta, level: { bot: file, from: after.list[i]!.name } }, c.body));
    }
  }
  return hash(readFileSync(pathOf(universe, file), "utf8"));
}

/** Puts back the text that a bot had before, see history.ts. Its image stays. */
export function putBotBack(universe: Universe, file: string, text: string) {
  parseBot(file, text); // refuses one that cannot be read
  keepVersion(universe.root, "bots", file, text);
  writeAtomic(pathOf(universe, file), text);
}

/** Sets the image of a bot, a PNG in base64, or removes it. Anything hidden in the image is left out. */
export function setBotImage(universe: Universe, file: string, png: string | null) {
  if (!existsSync(pathOf(universe, file))) throw new ConflictError(`${file} no longer exists`);
  if (png === null) return rmSync(imagePath(universe, file), { force: true });
  if (!isText(png)) throw new LoreError("Give the image as a PNG.");
  writeAtomic(imagePath(universe, file), cleanPng(Buffer.from(png, "base64")));
}

/** Moves a bot to the trash can, with its image. */
export function removeBot(universe: Universe, file: string, expected: string) {
  readUnchanged(universe, file, expected);
  const removal = join(universe.trash, trashStamp()), image = imagePath(universe, file);
  moveFile(pathOf(universe, file), join(removal, file));
  trashHistory(universe.root, "bots", file, join(removal, file));
  if (existsSync(image)) moveFile(image, join(removal, file.replace(/\.yaml$/, ".png")));
}

/** Puts a bot back from the trash can, under another file name if its own is taken. Returns its file. */
export function restoreBot(universe: Universe, file: string): string {
  const m = /^[^/\\]+\/([^/\\]+)\.yaml$/.exec(file), from = join(universe.trash, file);
  if (!m || m[0].startsWith(".") || !existsSync(from)) throw new LoreError("This bot is no longer in the trash can.");
  const target = freeFile(universe, m[1]!);
  const image = from.replace(/\.yaml$/, ".png");
  moveFile(from, pathOf(universe, target));
  restoreHistory(universe.root, "bots", from, target);
  if (existsSync(image)) moveFile(image, imagePath(universe, target));
  return target;
}

/** The path of the card about the same character, if it has a text: the one that remembers the bot, or else has its name. */
export function ownCardOf(universe: Universe, file: string): string | undefined {
  const bot = listBots(universe).bots.find((b) => b.file === file), cards = universe.load().cards.filter((c) => c.rel !== WORLD_CARD);
  const named = cards.filter((c) => bot && c.name.trim().toLowerCase() === bot.name.trim().toLowerCase());
  const own = cards.find((c) => botsOf(c.meta).includes(file)) ?? named.find((c) => isOfType(c.tags, "character")) ?? named[0];
  return own && withoutEmptyHeadings(own.body).trim() ? own.rel : undefined;
}
