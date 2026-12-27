/**
 * What makes a library quick to look at: a list of its images, at the root of its repo, and a small picture of each one.
 * An image is then only downloaded when someone opens it.
 */
import { compare, type Meta } from "./card.js";
import type { LibraryImage } from "./library.js";

export const INDEX = "library.json", THUMBNAILS = "thumbnails/";
const FORMAT = "lore-builder-library", VERSION = 1, MAX_ENTRIES = 5000;

/** `id` is the one of its content in git. `thumbnail` is missing for an image that cannot be made smaller. */
export interface IndexEntry extends LibraryImage { id: string; /** The same for all the versions of it. */ key: string; size: number; thumbnail?: string }

/** Its name is the id of the image, so it never has to change. */
export const thumbnailPath = (id: string) => `${THUMBNAILS}${id}.jpg`;
/** Whether this file is one of those that are made here. */
export const isThumbnail = (path: string) => path.startsWith(THUMBNAILS) && /^[0-9a-f]{40,64}\.jpg$/.test(path.slice(THUMBNAILS.length));

export const formatIndex = (entries: IndexEntry[]) => `${JSON.stringify({
  about: "The images of this library, for Lore Builder. It is made again each time an image is published.", format: FORMAT, version: VERSION,
  images: [...entries].sort((a, b) => compare(a.path, b.path)).map(({ path, id, key, size, thumbnail, name, creator, world, cards, hasTree, scenario, demo }) =>
    ({ path, id, key, size, ...(thumbnail && { thumbnail }), name, ...(creator && { creator }), ...(world && { world }), cards, hasTree, ...(scenario && { scenario }), ...(demo !== undefined && { demo }) })),
}, null, 1)}\n`;

const isObject = (v: unknown): v is Meta => typeof v === "object" && v !== null && !Array.isArray(v);
const isPath = (v: unknown): v is string => typeof v === "string" && v.length <= 500 && !/[\0\\]/.test(v) && v.split("/").every((part) => part !== "" && part !== "." && part !== "..");
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const count = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0);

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
    entries.set(i.path, {
      path: i.path, id: i.id, key: typeof i.key === "string" ? i.key.slice(0, 500) : "", size: count(i.size), ...(isPath(i.thumbnail) && /\.jpg$/i.test(i.thumbnail) && { thumbnail: i.thumbnail }),
      name, creator: line(i.creator, 200), world: line(i.world, 200), cards: count(i.cards), hasTree: i.hasTree === true, scenario: line(i.scenario, 400), ...(count(i.demo) > 0 && { demo: count(i.demo) }),
    });
  }
  return [...entries.values()];
}
