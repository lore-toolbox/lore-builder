/** A library: a repo with images of characters, each with its world inside. The latest one that was opened stays in memory, for the page. */
import { randomUUID } from "node:crypto";
import { type Character, readCharacter } from "./character-file.js";
import { compare, LoreError } from "./card.js";
import { characterIn } from "./png.js";

export const MAX_IMAGE = 14_000_000;
const MAX_IMAGES = 500;

export interface LibraryImage { path: string; name: string; creator: string; /** The world, or the lorebook, inside. */ world: string; cards: number; hasTree: boolean }
export interface LibraryView { id: string; images: LibraryImage[] }
type Images = [path: string, file: Buffer][];

/** The images that have a character, among the files of a repo. The others are only pictures. */
export function imagesIn(files: Iterable<readonly [path: string, file: Buffer]>): Images {
  const found: Images = [];
  for (const [path, file] of files) {
    if (!/\.png$/i.test(path) || file.length > MAX_IMAGE) continue;
    try { if (characterIn(file)) found.push([path, file]); } catch { /* a damaged image */ }
    if (found.length === MAX_IMAGES) break;
  }
  return found.sort(([a], [b]) => compare(a, b));
}

/** Whether two images have the same bot of the same world, maybe at different times. */
export function isSameBot(one: Buffer, other: Buffer): boolean {
  const keyOf = (file: Buffer) => { const shared = readCharacter(file).world?.shared; return shared?.id && shared.bot.file && `${shared.id}/${shared.bot.file}`; };
  try { const key = keyOf(one); return Boolean(key) && key === keyOf(other); } catch { return false; }
}

export class Library {
  private id = "";
  private images = new Map<string, Buffer>();

  open(images: Images): LibraryView {
    const shown = images.flatMap(([path, file]): LibraryImage[] => {
      let found: Character;
      try { found = readCharacter(file); } catch (e) { if (e instanceof LoreError) return []; throw e; }
      return [{ path, name: String(found.fields.name), creator: String(found.fields.creator ?? ""), world: found.world?.name ?? found.bookName, cards: (found.world?.cards ?? found.flat).length, hasTree: found.world !== undefined }];
    });
    if (!shown.length) throw new LoreError("There is no image with a character in this library yet.");
    this.id = randomUUID();
    this.images = new Map(images);
    return { id: this.id, images: shown };
  }

  image(id: string | null, path: string | null): Buffer | undefined { return id && id === this.id ? this.images.get(path ?? "") : undefined; }
}
