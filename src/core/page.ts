/** The page that presents a world: what the author chose for it, in page/page.yaml, with its pictures next to it. */
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { parse, stringify } from "yaml";
import { imagePath, listBots } from "./bots.js";
import { cleanPng } from "./png.js";
import { LoreError, slug } from "./card.js";
import { ConflictError } from "./edit.js";
import { type Block, pageBlocks, type PageChoices, type PageItem, type PageSource, type Picture, resolve, toFile, toMarkdown } from "./page-format.js";
import { contentId } from "./content-id.js";
import { PICTURES } from "./library-layout.js";
import { placeFor, README, sealed } from "./readme.js";
import { typeOf } from "./sections.js";
import { hash, type Universe, writeAtomic } from "./universe.js";

/** Hash of an absent file. */
const NONE = "";
export interface PageView { choices: PageChoices; hash: string }

const folderOf = (universe: Universe) => join(universe.root, "page");
const fileOf = (universe: Universe) => join(folderOf(universe), "page.yaml");
const MAX_PICTURE = 8_000_000;

/** The path of a picture of the page. Refuses any other file. */
export function picturePath(universe: Universe, file: unknown): string {
  if (typeof file !== "string" || !/^[^/\\\0:]+\.(jpg|jpeg|png)$/i.test(file) || file.startsWith(".")) throw new LoreError("This is not a picture of the page.");
  return join(folderOf(universe), file);
}
const isPicture = (v: unknown): v is string => typeof v === "string" && /^[^./\\\0:][^/\\\0:]*\.(jpg|jpeg|png)$/i.test(v);

/** Only what is known, and in the right form: the file can be written by hand, or come from a repo. */
function clean(raw: unknown): PageChoices {
  const all = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.replace(/\r\n?/g, "\n") : undefined);
  const picture = (v: unknown): Picture | undefined => (v === true || isPicture(v) ? v : undefined);
  const withoutEmpty = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false)) as { [K in keyof T]: Exclude<T[K], undefined> };
  const seen = new Set<string>(), items: PageItem[] = [];
  for (const item of Array.isArray(all.items) ? all.items : []) {
    const card = text(item?.card), bot = text(item?.bot), key = bot !== undefined ? `bot ${bot}` : `card ${card}`;
    if ((card === undefined) === (bot === undefined) || seen.has(key)) continue;
    seen.add(key);
    items.push(withoutEmpty({ card, bot, text: text(item.text), picture: picture(item.picture) }) as PageItem);
  }
  const headings = Object.fromEntries(Object.entries(typeof all.headings === "object" && all.headings !== null ? all.headings : {}).filter(([, v]) => text(v)));
  return withoutEmpty({
    title: text(all.title), intro: text(all.intro), picture: picture(all.picture), items,
    headings: Object.keys(headings).length ? headings : undefined, noCredit: all.noCredit === true, readme: all.readme === true,
  }) as PageChoices;
}

export function readPage(universe: Universe): PageView {
  const path = fileOf(universe);
  // Nothing but the name and the place of a map: the author chooses the rest.
  if (!existsSync(path)) return { choices: { picture: true, items: [] }, hash: NONE };
  const text = readFileSync(path, "utf8");
  try { return { choices: clean(parse(text, { maxAliasCount: 0 })), hash: hash(text) }; }
  catch (e) { throw new LoreError(`page/page.yaml cannot be read: ${(e as Error).message}`); }
}

const write = (universe: Universe, choices: PageChoices) => writeAtomic(fileOf(universe), `# What the page of the world shows. World, Page of the world changes it.\n${stringify(choices, { lineWidth: 0 })}`);

export function savePage(universe: Universe, expected: unknown, choices: unknown): PageView {
  if (readPage(universe).hash !== expected) throw new ConflictError("The page of this world changed elsewhere. Open it again to see it.");
  write(universe, clean(choices));
  return readPage(universe);
}

/** Cards that moved stay on the page. */
export function followOnPage(universe: Universe, moved: Record<string, string>) {
  if (!existsSync(fileOf(universe))) return;
  let choices: PageChoices;
  try { ({ choices } = readPage(universe)); } catch { return; } // moving a card must not fail for it
  const items = choices.items.map((i) => (i.card !== undefined && Object.hasOwn(moved, i.card) ? { ...i, card: moved[i.card]! } : i));
  if (items.some((i, n) => i !== choices.items[n])) write(universe, { ...choices, items });
}

/** Adds a picture, a JPEG in base64 that the page made. `name` says what it shows. Returns its file. */
export function addPicture(universe: Universe, name: unknown, jpeg: unknown): string {
  const image = Buffer.from(typeof jpeg === "string" ? jpeg : "", "base64");
  if (image.length < 4 || image.readUInt32BE(0) >>> 8 !== 0xffd8ff) throw new LoreError("Give the picture as a JPEG.");
  if (image.length > MAX_PICTURE) throw new LoreError("This picture is too large.");
  const base = slug(String(name ?? "")).slice(0, 60);
  let file = `${base}.jpg`;
  for (let n = 2; existsSync(picturePath(universe, file)); n++) file = `${base}-${n}.jpg`;
  writeAtomic(picturePath(universe, file), image);
  return file;
}

export function removePicture(universe: Universe, file: unknown) { rmSync(picturePath(universe, file), { force: true }); }

export function sourceOf(universe: Universe): PageSource {
  return {
    name: universe.name,
    cards: universe.load().cards.map((c) => ({ path: c.rel, name: c.name, summary: c.summary, label: typeOf(c.tags).label })),
    bots: listBots(universe).bots.map((b) => ({ file: b.file, name: b.name, notes: String(b.fields.creator_notes ?? ""), hasImage: b.image !== undefined })),
  };
}

type PictureBlock = Extract<Block, { kind: "picture" }>;
/** The file of a picture on this computer, if it is there. */
function onDisk(universe: Universe, { file, bot }: PictureBlock): string | undefined {
  const path = file !== undefined ? picturePath(universe, file) : bot !== undefined ? imagePath(universe, bot) : undefined;
  return path !== undefined && existsSync(path) ? path : undefined;
}

/** The page as one file, with its pictures inside. */
export function pageFile(universe: Universe): string {
  return toFile(pageBlocks(readPage(universe).choices, sourceOf(universe)), (picture) => {
    const path = onDisk(universe, picture);
    return path && `data:image/${/\.png$/i.test(path) ? "png" : "jpeg"};base64,${readFileSync(path).toString("base64")}`;
  });
}

// --- The README of a published world ---

/** Copies of the images of the bots, for the README: the bots themselves can stay out of the repo. */
export const README_PICTURES = "page/readme/";

/** What the page names and is not in this copy of the world, such as a bot that stayed out of the repo. */
export function missingOnPage(universe: Universe): PageItem[] {
  const source = sourceOf(universe);
  return readPage(universe).choices.items.filter((i) => !resolve(i, source));
}

/** The README of the world and the pictures that only it needs, by path in the folder of the world. Undefined if the author did not ask for it. */
export function readmeOf(universe: Universe): Map<string, Buffer> | undefined {
  const { choices } = readPage(universe);
  if (!choices.readme) return undefined;
  const files = new Map<string, Buffer>();
  const text = toMarkdown(pageBlocks(choices, sourceOf(universe)), {
    missing: "hide", address: (picture) => {
      const path = onDisk(universe, picture);
      if (!path || picture.file !== undefined) return path && `page/${picture.file}`;
      const copy = `${README_PICTURES}${slug(basename(path, ".png"))}.png`;
      files.set(copy, readFileSync(path));
      return copy;
    },
  });
  return files.set(README, Buffer.from(sealed(text, "page")));
}

/**
 * The page for a library on git: its README, still without what depends on the bots of the repo, and its pictures.
 * The portrait of a bot says so in its name: nobody must take it for the bot. `there` gives the id of the other files there.
 */
export function libraryPageOf(universe: Universe, there: (name: string) => string | undefined): Map<string, Buffer> {
  const { choices } = readPage(universe), source = sourceOf(universe);
  if (!choices.intro && !choices.items.some((i) => resolve(i, source))) throw new LoreError("Nothing is on the page yet. Write an introduction, or choose what goes on it.");
  const files = new Map<string, Buffer>(), names = new Map<string, string>();
  const text = toMarkdown(pageBlocks(choices, source), {
    missing: "hide", bots: placeFor, address: (picture) => {
      const path = onDisk(universe, picture);
      if (!path || names.has(path)) return path && names.get(path);
      const isPng = /\.png$/i.test(path), base = `${PICTURES}${picture.bot !== undefined ? "portrait-" : ""}${slug(basename(path).replace(/\.\w+$/, ""))}`, name = (n: number) => `${base}${n > 1 ? `-${n}` : ""}.${isPng ? "png" : "jpg"}`;
      // Nothing but the picture: an image with a character inside would be one of the library.
      const image = isPng ? cleanPng(readFileSync(path)) : readFileSync(path), id = contentId(image);
      let n = 1;
      while (files.has(name(n)) || (there(name(n)) ?? id) !== id) n++;
      files.set(name(n), image);
      names.set(path, name(n));
      return name(n);
    },
  });
  return files.set(README, Buffer.from(sealed(text, "page")));
}

/** The files of the page that go with the world: its choices and its pictures. */
export const pageFiles = (universe: Universe) => !existsSync(folderOf(universe)) ? [] : readdirSync(folderOf(universe)).map((f) => `page/${f}`);
