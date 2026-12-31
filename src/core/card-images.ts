/**
 * The image of a card, for its author and for the page of the world. It is in card-images/, next to world/, at the same path as its card.
 * What is exported or sent to an AI is made from the cards, so images stay out of it without having to be taken out.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { imagePath } from "./bots.js";
import { LoreError } from "./card.js";
import { cleanImage } from "./image-file.js";
import type { Problem } from "./lint.js";
import { insideOf } from "./tree.js";
import { type Universe, writeAtomic } from "./universe.js";

/** Added to the name of a card in the trash can, for its image. */
const IN_TRASH = ".image", TYPES = ["png", "jpg", "jpeg", "webp"], NAME = /\.(png|jpe?g|webp)$/i;
const MAX_CARD_IMAGE = 12_000_000;

export const cardImagesOf = (universe: Universe) => join(universe.root, "card-images");
const pathOf = (universe: Universe, file: string) => join(cardImagesOf(universe), ...file.split("/"));
/** The path of the card that an image is for. */
export const cardOfImage = (file: string) => file.replace(NAME, ".md");

/** The images, by path in card-images/. The card may be gone, if its file was moved or removed by hand. */
export function cardImageFiles(universe: Universe): string[] {
  const folder = cardImagesOf(universe);
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && NAME.test(f.name) && !f.name.startsWith("."))
    .map((f) => join(f.parentPath, f.name).slice(folder.length + 1).replaceAll("\\", "/")).sort();
}

/** The file of the image of each card that has one. */
export function cardImages(universe: Universe): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of cardImageFiles(universe)) if (!found.has(cardOfImage(file))) found.set(cardOfImage(file), file);
  return found;
}

/** All the files that can be the image of a card. There is only one, unless someone put another one by hand. */
const filesOf = (universe: Universe, rel: string) => {
  const base = insideOf(rel), folder = dirname(pathOf(universe, base)), name = base.slice(base.lastIndexOf("/") + 1);
  return !existsSync(folder) ? [] : readdirSync(folder).filter((f) => NAME.test(f) && f.replace(NAME, "") === name).sort().map((f) => join(folder, f));
};
export const hasCardImage = (universe: Universe, rel: string) => filesOf(universe, rel).length > 0;
/** Where the image of a card is on disk, if it has one. */
export const cardImagePath = (universe: Universe, rel: string): string | undefined => filesOf(universe, rel)[0];

/** Changes with the image. */
export function imageVersion(universe: Universe, file: string): string {
  const { mtimeMs, size } = statSync(pathOf(universe, file));
  return `${mtimeMs}-${size}`;
}

/** Removes the folders of card-images/ that are now empty, and card-images/ itself. */
function tidy(universe: Universe, dir: string) {
  while (`${dir}${sep}`.startsWith(`${cardImagesOf(universe)}${sep}`) && existsSync(dir) && !readdirSync(dir).length) {
    rmdirSync(dir);
    dir = dirname(dir);
  }
}
function move(universe: Universe, from: string, to: string) {
  mkdirSync(dirname(to), { recursive: true });
  renameSync(from, to);
  tidy(universe, dirname(from));
}
const typeOf = (path: string) => path.slice(path.lastIndexOf("."));

/** Sets the image of a card, or removes it. It is given in base64, or as the bot whose image it takes. */
export function setCardImage(universe: Universe, rel: string, { data, bot }: { data?: unknown; bot?: unknown }) {
  if (!universe.paths().includes(rel)) throw new LoreError(`${rel} is no longer there.`);
  const before = filesOf(universe, rel);
  if (data === null) {
    for (const path of before) { rmSync(path); tidy(universe, dirname(path)); }
    return;
  }
  const own = typeof bot === "string" ? imagePath(universe, bot) : undefined;
  if (own !== undefined && !existsSync(own)) throw new LoreError("This bot has no image any more.");
  const given = own !== undefined ? readFileSync(own) : Buffer.from(typeof data === "string" ? data : "", "base64");
  if (given.length > MAX_CARD_IMAGE) throw new LoreError("This image is too large.");
  const { type, image } = cleanImage(given), path = pathOf(universe, `${insideOf(rel)}.${type}`);
  for (const other of before) if (other !== path) rmSync(other); // first: x.JPG and x.jpg can be the same file
  writeAtomic(path, image);
}

/** The images of the cards that moved follow them. */
export function followCardImages(universe: Universe, moved: Record<string, string>) {
  for (const [from, to] of Object.entries(moved)) for (const path of filesOf(universe, from)) move(universe, path, pathOf(universe, insideOf(to) + typeOf(path)));
}

/** `trashed` is where the card is in the trash can. */
export function trashCardImage(universe: Universe, rel: string, trashed: string) {
  for (const path of filesOf(universe, rel)) move(universe, path, trashed + IN_TRASH + typeOf(path).toLowerCase());
}
const inTrash = (trashed: string) => TYPES.map((t) => `${trashed}${IN_TRASH}.${t}`).filter((p) => existsSync(p));
export const hasImageInTrash = (trashed: string) => inTrash(trashed).length > 0;
export function restoreCardImage(universe: Universe, trashed: string, rel: string) {
  for (const path of inTrash(trashed)) move(universe, path, pathOf(universe, insideOf(rel) + typeOf(path)));
}

/** Images that no card shows. */
export function lostCardImages(universe: Universe): Problem[] {
  const shown = new Set(cardImages(universe).values());
  return cardImageFiles(universe).flatMap((file): Problem[] => {
    if (!existsSync(universe.file(cardOfImage(file)))) return [{ level: "warning", message: `card-images/${file} is the image of a card that is not there any more. Put the card back, or move or remove this file in the folder of the world` }];
    return shown.has(file) ? [] : [{ level: "warning", path: cardOfImage(file), message: `it has two images: card-images/${file} does not show. Remove one of them in the folder of the world` }];
  });
}
