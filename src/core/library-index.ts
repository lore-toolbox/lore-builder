/**
 * What makes a library quick to look at: a list of its images, at the root of its repo, and a small picture of each one.
 * An image is then only downloaded when someone opens it.
 */
import { isLanguage } from "./bot-language.js";
import { tagsIn } from "./bot-tags.js";
import { compare, type Meta } from "./card.js";
import type { LibraryImage } from "./library.js";
import { isWorldId, type ListedPage } from "./library-pages.js";

export const INDEX = "library.json", THUMBNAILS = "thumbnails/";
const FORMAT = "lore-builder-library", VERSION = 1, MAX_ENTRIES = 5000;

/** `id` is the one of its content in git. `thumbnail` is missing for an image that cannot be made smaller. */
export interface IndexEntry extends LibraryImage { id: string; /** The same for all the versions of it. */ key: string; size: number; thumbnail?: string; /** When it came to the library, and when its content last changed, such as 2026-01-31T12:00:00Z. */ added?: string; updated?: string }

/** The order of a library: by world, then by bot. Those without a world come last. */
export const byWorld = (a: LibraryImage, b: LibraryImage) =>
  Number(!a.world) - Number(!b.world) || a.world.localeCompare(b.world, "en") || a.name.localeCompare(b.name, "en") || compare(a.path, b.path);

/** Its name is the id of the image, so it never has to change. */
export const thumbnailPath = (id: string) => `${THUMBNAILS}${id}.jpg`;
/** Whether this file is one of those that are made here. */
export const isThumbnail = (path: string) => path.startsWith(THUMBNAILS) && /^[0-9a-f]{40,64}\.jpg$/.test(path.slice(THUMBNAILS.length));

export const formatIndex = (entries: IndexEntry[], pages: ListedPage[] = []) => `${JSON.stringify({
  about: "The images of this library, for Lore Builder. It is made again each time an image is published.", format: FORMAT, version: VERSION,
  images: [...entries].sort(byWorld).map(({ path, id, key, size, thumbnail, added, updated, name, creator, world, cards, hasTree, scenario, tags, language, demo }) =>
    ({ path, id, key, size, ...(thumbnail && { thumbnail }), ...(added && { added }), ...(updated && { updated }), name, ...(creator && { creator }), ...(world && { world }), cards, hasTree, ...(scenario && { scenario }), ...(tags?.length && { tags }), ...(language !== undefined && { language }), ...(demo !== undefined && { demo }) })),
  ...(pages.length && { worlds: pages.map(({ world, name, path, source }) => ({ id: world, name, path, ...(source && { source }) })) }),
}, null, 1)}\n`;

const isObject = (v: unknown): v is Meta => typeof v === "object" && v !== null && !Array.isArray(v);
const isPath = (v: unknown): v is string => typeof v === "string" && v.length <= 500 && !/[\0\\]/.test(v) && v.split("/").every((part) => part !== "" && part !== "." && part !== "..");
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
export const dateText = (time: number) => `${new Date(time).toISOString().slice(0, 19)}Z`;
const count = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0);

/** The pages of worlds in the same list. */
export function readListedPages(text: string): ListedPage[] {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return []; }
  if (!isObject(raw) || !Array.isArray(raw.worlds)) return [];
  return raw.worlds.slice(0, MAX_ENTRIES).flatMap((w): ListedPage[] => (isObject(w) && isWorldId(w.id) && isPath(w.path) && line(w.name, 200) ? [{ world: w.id, name: line(w.name, 200), path: w.path, ...(w.source === true && { source: true }) }] : []));
}

/** Reads the list of a repo, which anyone may have written. Undefined if it is not one, or is newer than this version. */
export function readIndex(text: string): IndexEntry[] | undefined {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return undefined; }
  if (!isObject(raw) || raw.format !== FORMAT || raw.version !== VERSION || !Array.isArray(raw.images)) return undefined;
  const entries = new Map<string, IndexEntry>();
  for (const i of raw.images.slice(0, MAX_ENTRIES)) {
    if (!isObject(i) || !isPath(i.path) || !/\.png$/i.test(i.path) || typeof i.id !== "string" || !/^[0-9a-f]{40,64}$/.test(i.id)) continue;
    const name = line(i.name, 200);
    if (!name) continue;
    const tags = tagsIn(i.tags).listed; // a list from before version 0.7 has none
    entries.set(i.path, {
      path: i.path, id: i.id, key: typeof i.key === "string" ? i.key.slice(0, 500) : "", size: count(i.size), ...(isPath(i.thumbnail) && /\.jpg$/i.test(i.thumbnail) && { thumbnail: i.thumbnail }),
      ...(date(i.added) && { added: date(i.added)! }), ...(date(i.updated) && { updated: date(i.updated)! }),
      name, creator: line(i.creator, 200), world: line(i.world, 200), cards: count(i.cards), hasTree: i.hasTree === true, scenario: line(i.scenario, 400), ...(tags.length && { tags }), ...(isLanguage(i.language) && { language: i.language }), ...(count(i.demo) > 0 && { demo: count(i.demo) }),
    });
  }
  return [...entries.values()];
}
