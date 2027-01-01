import { isDaily, isWhen } from "./story-time.js";
import { WITHOUT_ACCENTS } from "./accents.js";
import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { Card, CHILDREN, DEFAULTS, LOGIC, LoreError, type Meta, isFromLevel, parseCard, sameValue, slug } from "./card.js";
import { followCardImages, hasCardImage, trashCardImage } from "./card-images.js";
import { childrenOf, isOn } from "./export.js";
import { followLinks } from "./follow-links.js";
import { isLinks, type Link, linksOf } from "./links.js";
import { followNotes, saveNotes, saveSecretLinks, trashNotes, versionOf } from "./notes.js";
import { followOnPage } from "./page.js";
import { addList, CHARACTERS, LIST, listOf, LOCATIONS, mainTag, sectionIn, sectionOf, withMainTag } from "./sections.js";
import { ancestorsOf, DRAFTS, folderOf, INBOX, insideOf, isCardPath, isInside, placeOf, topOf, WORLD_CARD } from "./tree.js";
import type { Universe } from "./universe.js";
import { followHistory, trashHistory } from "./versions.js";

/** The card changed on disk since the editor read it. */
export class ConflictError extends LoreError {}

/** Changes to a card. In `fields`, null removes the field. `notes` and `secretLinks` are private, see notes.ts. */
export interface Edit { fields: Meta; body?: string; notes?: string; secretLinks?: Link[] }

const isText = (v: unknown) => typeof v === "string";
const isNumber = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const isFlag = (v: unknown) => typeof v === "boolean";
/** Only how long an entry lasts, and its pause: the other settings of SillyTavern are kept as they came. */
const TIMES = ["sticky", "cooldown"];
function withTimes(before: Meta, next: unknown): Meta | undefined {
  const after = (typeof next === "object" && next !== null && !Array.isArray(next) ? next : next === null ? {} : undefined) as Meta | undefined;
  const rest = (m: Meta) => Object.entries(m).filter(([k]) => !TIMES.includes(k));
  const isRight = after && sameValue(rest(before), rest(after)) && TIMES.every((k) => !(k in after) || sameValue(after[k], before[k]) || (Number.isSafeInteger(after[k]) && (after[k] as number) > 0));
  return isRight ? after : undefined;
}
const isTextList = (v: unknown) => Array.isArray(v) && v.every(isText);

/** The fields the editor may change. The id is deliberately not one of them. */
const EDITABLE: Record<string, (v: unknown) => boolean> = {
  name: (v) => isText(v) && (v as string).trim() !== "",
  summary: isText, keys: isTextList, secondary: isTextList, tags: isTextList,
  logic: (v) => LOGIC.includes(v as never),
  level: isFromLevel, when: isWhen, daily: isDaily, links: isLinks,
  order: isNumber, rank: isNumber, probability: isNumber, minMessages: isNumber,
  inclusionGroupRaw: isText, sillytavern: () => true, // see withTimes
  [WITHOUT_ACCENTS]: isFlag, enabled: isFlag, constant: isFlag, case_sensitive: isFlag, matchWholeWords: isFlag,
};

export function applyEdit(card: Card, { fields, body }: Edit): Card {
  const meta = { ...card.meta };
  for (const [k, v] of Object.entries(fields)) {
    if (!Object.hasOwn(EDITABLE, k)) throw new LoreError(`field "${k}" cannot be edited`);
    if (k === "sillytavern") {
      const next = withTimes(card.sillytavern, v);
      if (!next) throw new LoreError(`invalid value for "${k}"`);
      if (Object.keys(next).length) meta[k] = next;
      else delete meta[k];
      continue;
    }
    if (v === null || (k in DEFAULTS && sameValue(DEFAULTS[k], v))) delete meta[k];
    else if (EDITABLE[k]!(v)) meta[k] = v;
    else throw new LoreError(`invalid value for "${k}"`);
  }
  // The stored text version of the keys is only right for the keys it came with.
  if ("keys" in fields || WITHOUT_ACCENTS in fields) delete meta.keysRaw;
  if ("secondary" in fields || WITHOUT_ACCENTS in fields) delete meta.keysecondaryRaw;
  return new Card(card.rel, meta, body ?? card.body);
}

/** The path of a new card: `base`.md, or with a number if it is taken, also by a folder of cards, or by the notes or the image of a card that is gone. */
export function freePath(universe: Universe, base: string): string {
  const isTaken = (p: string) => [`${p}.md`, p].some((f) => existsSync(universe.file(f)) || existsSync(universe.notesOf(f))) || hasCardImage(universe, `${p}.md`);
  let free = base;
  for (let n = 2; isTaken(free); n++) free = `${base}-${n}`;
  return `${free}.md`;
}

/** Refuses any path that would leave world/. */
function checkPath(rel: string) {
  const ok = rel.endsWith(".md") && rel.split("/").every((p) => p && !p.startsWith(".") && !/[\\\0:]/.test(p));
  if (!ok) throw new LoreError(`invalid path: ${rel}`);
}

function readUnchanged(universe: Universe, rel: string, expected: string): string {
  checkPath(rel);
  if (!existsSync(universe.file(rel))) throw new ConflictError(`${rel} no longer exists`);
  const text = universe.read(rel);
  if (versionOf(universe, rel, text) !== expected) throw new ConflictError(`${rel} changed on disk`);
  return text;
}

/** The new path of each card that moved, by its old one. */
export type Moved = Record<string, string>;
/** Where the card is now. When it moved, what is inside it moved too. */
export interface Placed { path: string; moved: Moved }

/** Saves a card. When its main tag changed, a card directly in a section goes to the section of the new one. */
export function saveCard(universe: Universe, rel: string, expected: string, edit: Edit): Placed {
  const before = parseCard(rel, readUnchanged(universe, rel, expected)), after = applyEdit(before, edit);
  if (edit.notes !== undefined && !isText(edit.notes)) throw new LoreError("invalid notes");
  if (edit.secretLinks !== undefined && !isLinks(edit.secretLinks)) throw new LoreError("invalid links");
  universe.save(after);
  if (edit.secretLinks) saveSecretLinks(universe, rel, edit.secretLinks);
  if (edit.notes !== undefined) saveNotes(universe, rel, edit.notes);
  const moved = sameValue(before.tags, after.tags) ? {} : fileByTag(universe, after);
  addMissingLists(universe);
  return { path: moved[rel] ?? rel, moved };
}

/** The section for these tags, or the inbox without a tag. */
export function sectionFor(tags: string[]): string {
  const tag = tags[mainTag(tags)];
  return tag?.trim() ? sectionOf(tag)?.dir ?? slug(tag) : INBOX;
}

/** The tag of a section, spelled as in the cards of this type. */
export const tagOf = (dir: string, cards: Card[]) =>
  cards.filter((c) => sectionFor(c.tags) === dir).map((c) => c.tags[mainTag(c.tags)]).find((t) => t !== undefined)
    ?? sectionIn(dir)?.tag ?? dir;

/** The header of a card with these tags in the file `rel`: they are only written when its section does not imply them. */
export function withTags({ tags: _, ...meta }: Meta, tags: string[], rel: string): Meta {
  return sameValue(tags, new Card(rel, {}, "").folderTags) ? meta : { ...meta, tags };
}

/** Renames a file or a folder, and creates the folder it goes to. */
export function moveFile(from: string, to: string) {
  mkdirSync(dirname(to), { recursive: true });
  renameSync(from, to);
}

/** Removes the folder of what was inside a card once it is empty. */
function tidy(universe: Universe, dir: string) {
  while (dir.includes("/") && existsSync(universe.file(dir)) && !readdirSync(universe.file(dir)).length) {
    rmdirSync(universe.file(dir));
    dir = folderOf(dir);
  }
}

/** Moves a card with everything inside it. Tags do not change, `change` can edit the header of the card itself. */
export function moveTree(universe: Universe, rel: string, target: string, change = (meta: Meta, _card: Card): Meta => meta): Moved {
  const moved: Moved = {}, { cards } = universe.load();
  for (const p of universe.paths()) if (p === rel || isInside(p, rel)) moved[p] = p === rel ? target : insideOf(target) + p.slice(insideOf(rel).length);
  moveFile(universe.file(rel), universe.file(target));
  if (existsSync(universe.file(insideOf(rel)))) moveFile(universe.file(insideOf(rel)), universe.file(insideOf(target)));
  followNotes(universe, moved);
  followCardImages(universe, moved);
  followHistory(universe.root, moved);
  for (const c of cards) {
    const to = moved[c.rel];
    if (!to) continue;
    const kept = withTags(c.meta, c.tags, to), meta = c.rel === rel ? change(kept, c) : kept;
    if (!sameValue(meta, c.meta)) universe.save(new Card(to, meta, c.body));
  }
  tidy(universe, folderOf(rel));
  followOnPage(universe, moved);
  followLinks(universe, moved);
  return moved;
}

/** Moves a card that is directly in a section or in the inbox to the section of its main tag. A card inside another one stays there. */
export function fileByTag(universe: Universe, card: Card): Moved {
  const dir = sectionFor(card.tags);
  if (card.isDraft || card.parent || !card.dir || dir === card.dir || !card.tags.length) return {};
  return moveTree(universe, card.rel, freePath(universe, `${dir}/${insideOf(card.file)}`));
}

/**
 * Adds the list of what is inside, at the end or before the headings to fill in, to the cards that have cards inside but no list at all.
 * The rest of the text is not changed. A card without a text is left alone: it is not an entry, only a line in a list.
 */
export function addMissingLists(universe: Universe) {
  const { cards } = universe.load();
  for (const c of cards) {
    if (c.isWorld || !c.isEntry || LIST.test(c.body) || !childrenOf(c, cards).length) continue;
    universe.save(new Card(c.rel, c.meta, addList(c.body, CHILDREN)));
  }
}

/** Whether a folder has no file left. */
const isEmptyFolder = (dir: string) => !readdirSync(dir, { recursive: true, withFileTypes: true }).some((f) => !f.isDirectory());

/** The folder for the cards of a destination: a card, a section, the inbox or the drafts. */
function folderFor(universe: Universe, to: string): string {
  if (!isCardPath(to)) {
    checkPath(`${to}/x.md`);
    if (to.includes("/")) throw new LoreError(`invalid path: ${to}`);
    return to;
  }
  checkPath(to);
  if (to === WORLD_CARD || !existsSync(universe.file(to))) throw new LoreError(`${to} cannot contain cards`);
  return insideOf(to);
}

/**
 * Moves a card, with everything inside it, to a section, the inbox, the drafts or into another card.
 * Only a section changes its main tag. The card is always enabled once it leaves the drafts.
 */
export function moveCard(universe: Universe, rel: string, expected: string, to: string): Placed {
  readUnchanged(universe, rel, expected);
  if (rel === WORLD_CARD) throw new LoreError("the world card cannot be moved");
  if (to === rel || isInside(to, rel)) throw new LoreError("a card cannot go inside itself");
  const dir = folderFor(universe, to);
  if (placeOf(rel) === to) return { path: rel, moved: {} };
  const target = freePath(universe, `${dir}/${insideOf(rel.split("/").at(-1)!)}`), { cards } = universe.load();
  const moved = moveTree(universe, rel, target, (meta, card) => {
    const { enabled: _, ...rest } = meta;
    const kept = card.isDraft !== (topOf(target) === DRAFTS) ? rest : meta;
    return isCardPath(to) || to.startsWith("_") ? kept : withTags(kept, withMainTag(card.tags, tagOf(to, cards)), target);
  });
  addMissingLists(universe);
  return { path: target, moved };
}

export const trashStamp = () => new Date().toISOString().replace(/[:.]/g, "-");

/** What happens to the cards inside a removed one: they go to the trash can too, or to the inbox (for a draft, the drafts). */
export type InsideTo = "trash" | "inbox";

/** Moves a card to .trash/, next to world/, so that it can be recovered. */
export function removeCard(universe: Universe, rel: string, expected: string, insideTo?: InsideTo): { moved: Moved } {
  readUnchanged(universe, rel, expected);
  const inside = universe.paths().filter((p) => isInside(p, rel)), moved: Moved = {}, trash = join(universe.trash, trashStamp());
  if (inside.length && insideTo !== "trash" && insideTo !== "inbox") throw new LoreError("there are cards inside: choose what to do with them");
  const { cards } = universe.load(), card = cards.find((c) => c.rel === rel), wasOff = card !== undefined && !isOn(card, cards);
  if (insideTo === "inbox") {
    const top = topOf(rel) === DRAFTS ? DRAFTS : INBOX;
    for (const p of inside.filter((p) => !ancestorsOf(p).some((a) => inside.includes(a)))) {
      const target = freePath(universe, `${top}/${insideOf(p.split("/").at(-1)!)}`);
      // What was off with the removed card must not come back on by surprise.
      Object.assign(moved, moveTree(universe, p, target, (meta) => (wasOff && top === INBOX ? { ...meta, enabled: false } : meta)));
    }
  }
  const removed = universe.paths().filter((p) => p === rel || isInside(p, rel));
  moveFile(universe.file(rel), join(trash, rel));
  const folder = insideOf(rel);
  if (existsSync(universe.file(folder))) {
    if (isEmptyFolder(universe.file(folder))) rmSync(universe.file(folder), { recursive: true });
    else moveFile(universe.file(folder), join(trash, folder));
  }
  for (const p of removed) {
    trashNotes(universe, p, join(trash, p));
    trashCardImage(universe, p, join(trash, p));
    trashHistory(universe.root, "world", p, join(trash, p));
  }
  tidy(universe, folderOf(rel));
  return { moved };
}

export interface NewCard {
  name: string;
  /** A section, the inbox, the drafts, or the card that will contain it. */
  to: string;
  /** The section of its type. Only needed inside another card: a section already gives it. */
  type?: string;
}

function createAt(universe: Universe, rel: string, name: string, body: string, type?: string): string {
  name = name.trim();
  if (!name) throw new LoreError("the name is empty");
  checkPath(rel);
  if (existsSync(universe.file(rel))) throw new LoreError(`${rel} already exists`);
  const meta = { name, keys: [name] };
  universe.save(new Card(rel, type ? withTags(meta, [tagOf(type, universe.load().cards)], rel) : meta, body));
  addMissingLists(universe);
  return rel;
}

/** Creates a card without a text and returns its path. */
export function createCard(universe: Universe, { name, to, type, file }: NewCard & { file?: string }): string {
  const isSection = !isCardPath(to) && !to.startsWith("_"), wanted = file ?? `${folderFor(universe, to)}/${slug(name)}.md`;
  // The notes and the image of a card that is gone are not for this one.
  const isRight = existsSync(universe.file(wanted)) || (!existsSync(universe.notesOf(wanted)) && !hasCardImage(universe, wanted));
  return createAt(universe, isRight ? wanted : freePath(universe, insideOf(wanted)), name, "", isSection ? to : type);
}

const worldText = (name: string) => `World: ${name.trim()}\n\nLocations:\n${listOf("location")}`;

/** Creates the card of the world, with the list of its locations. */
export const createWorldCard = (universe: Universe, name: string) => createAt(universe, WORLD_CARD, name, worldText(name));

/** Whether it is still the card that came with a new world: nobody wrote what it says. */
export const isStarter = (card: Card) => card.isWorld && card.body === worldText(card.name)
  && sameValue(card.meta, { name: card.name, keys: [card.name] });

/** Creates the card of a folder of cards that has none. */
export function createMissingCard(universe: Universe, rel: string): string {
  if (!universe.paths().some((p) => isInside(p, rel))) throw new LoreError(`invalid path: ${rel}`);
  return createAt(universe, rel, insideOf(rel).split("/").at(-1)!, "");
}

/** Adds an empty section. */
export function addSection(universe: Universe, dir: string) {
  if (!sectionIn(dir)) throw new LoreError(`unknown section: ${dir}`);
  mkdirSync(universe.file(dir), { recursive: true });
}

/** Removes a section without cards. */
export function removeSection(universe: Universe, dir: string) {
  if (!sections(universe).includes(dir) || dir === CHARACTERS || dir === LOCATIONS) throw new LoreError(`this section cannot be removed: ${dir}`);
  if (!isEmptyFolder(universe.file(dir))) throw new LoreError("this section still has files: move them elsewhere first");
  rmSync(universe.file(dir), { recursive: true });
}

/** The folders of the sections. Characters and locations are always there. */
export function sections(universe: Universe): string[] {
  const found = !existsSync(universe.world) ? [] : readdirSync(universe.world, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !/^[_.]/.test(d.name)).map((d) => d.name);
  return [...new Set([CHARACTERS, LOCATIONS, ...found])].sort();
}

/** The files of the bots about the same character as a card. */
export const botsOf = (meta: Meta): string[] => (Array.isArray(meta.bots) ? meta.bots.map(String) : []);

/** Remembers in a card that a bot is about the same character. */
export function linkToBot(universe: Universe, rel: string, bot: string) {
  const { meta, body } = parseCard(rel, universe.read(rel)), bots = botsOf(meta);
  if (!bots.includes(bot)) universe.save(new Card(rel, { ...meta, bots: [...bots, bot] }, body));
}

/**
 * Adds the cards of another world or lorebook, after those that are there and without replacing any. A card goes with what is
 * inside it, to the same section. `bot` is the file of its bot there, and here. Returns the new path of each card.
 */
export function addCards(universe: Universe, cards: Card[], bot?: { before?: string; now: string }): Map<string, string> {
  const last = Math.max(0, ...universe.loadAll().map((c) => c.order).filter(Number.isFinite)), moved = new Map<string, string>();
  for (const root of cards.filter((c) => !cards.some((p) => isInside(c.rel, p.rel)) || c.rel === WORLD_CARD)) {
    const isWorld = root.rel === WORLD_CARD, base = isWorld ? `${INBOX}/${slug(root.name).slice(0, 80)}` : insideOf(root.rel);
    const target = freePath(universe, base);
    for (const c of isWorld ? [root] : cards.filter((c) => c === root || isInside(c.rel, root.rel))) {
      const rel = c === root ? target : insideOf(target) + c.rel.slice(insideOf(root.rel).length);
      // Its id belongs to another lorebook.
      const { id: _, bots: __, ...meta } = c.meta;
      if (Number.isFinite(c.order)) meta.order = last + c.order;
      if (bot?.before && botsOf(c.meta).includes(bot.before)) meta.bots = [bot.now];
      if (bot?.before && c.level?.bot === bot.before) meta.level = { ...c.level, bot: bot.now };
      universe.save(new Card(rel, topOf(rel) === topOf(c.rel) ? meta : withTags(meta, c.tags, rel), c.body));
      moved.set(c.rel, rel);
    }
  }
  // Their links go to where the others are here. One to a card that did not come would go to another card.
  for (const c of universe.loadAll().filter((c) => c.meta.links && [...moved.values()].includes(c.rel))) {
    const { links: _, ...meta } = c.meta, links = linksOf(c.meta).flatMap((l) => (moved.has(l.to) ? [{ ...l, to: moved.get(l.to)! }] : []));
    universe.save(new Card(c.rel, links.length ? { ...meta, links } : meta, c.body));
  }
  if (cards.length) addMissingLists(universe);
  return moved;
}
