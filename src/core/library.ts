/** Images of characters, each with its world inside: what they hold, and the ones of a repo that is open in the page. */
import { randomUUID } from "node:crypto";
import { type Character, readCharacter } from "./character-file.js";
import { languageOf } from "./bot-language.js";
import { TAGS, tagsIn } from "./bot-tags.js";
import { compare, LoreError } from "./card.js";
import { contentId } from "./content-id.js";
import { byWorld } from "./library-index.js";
import { characterIn } from "./png.js";
import { demoVersion } from "./demo-version.js";

export { contentId };
export const MAX_IMAGE = 14_000_000;
const MAX_IMAGES = 500;

export interface LibraryImage { path: string; name: string; creator: string; /** The world, or the lorebook, inside. */ world: string; cards: number; hasTree: boolean; /** The start of its scenario, on one line. */ scenario: string; /** Those of BOT_TAGS. Missing without any. */ tags?: string[]; /** Its code, such as "fr". Missing if nobody said it. */ language?: string; /** For the demo world: which version of it. */ demo?: number }
/** An image as the page shows it. `content` is the id of its content, and `key` the same for all its versions. */
export interface ShownImage extends LibraryImage { content: string; key: string; size: number; /** Whether there is a small picture of it. */ hasSmall?: boolean }
/** `hasList`: only the list of the images was downloaded. */
export interface LibraryView { id: string; hasList?: boolean; images: ShownImage[]; /** Where to read about a world, by its id, which starts the keys of its images. */ pages?: { world: string; web: string; name: string; /** The folder of its source, if it is there. */ source?: string }[] }
export type Images = [path: string, file: Buffer][];

/** An image of a library, on this computer or on git. */
export interface Identified {
  path: string;
  /** Of its content, the same as in git. */
  id: string;
  /** The same for all the versions of a bot of a world. */
  key: string;
  /** Whether it comes from a world of this computer, or from the repo. */
  isOurs?: boolean;
  /** For an image of the repo: the file that it has on a computer. */
  file?: string;
}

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

const MAX_START = 280;
function startOf(text: unknown, name: string): string {
  const line = String(text ?? "").replace(/\{\{char\}\}/gi, () => name).replace(/\{\{user\}\}/gi, "User").replace(/\s+/g, " ").trim();
  return line.length > MAX_START ? `${line.slice(0, MAX_START).replace(/\s+\S*$/, "")}…` : line;
}

/** What an image holds. Undefined if there is no character that can be read. */
export function describe(path: string, file: Buffer): { image: LibraryImage; key: string } | undefined {
  if (file.length > MAX_IMAGE) return undefined;
  let found: Character;
  try { found = readCharacter(file); } catch (e) { if (e instanceof LoreError) return undefined; throw e; }
  const { fields, world, flat, bookName } = found, name = String(fields.name), creator = String(fields.creator ?? ""), tags = tagsIn(fields[TAGS]).listed, language = languageOf(fields), shared = world?.shared, demo = shared && demoVersion(shared.files["world.yaml"]);
  return {
    image: { path, name, creator, world: world?.name ?? bookName, cards: (world?.cards ?? flat).length, hasTree: world !== undefined, scenario: startOf(fields.scenario, name), ...(tags.length && { tags }), ...(language !== undefined && { language }), ...(demo && { demo }) },
    key: shared?.id && shared.bot.file ? `${shared.id}/${shared.bot.file}` : `~${name}\n${creator}`,
  };
}

const fileOf = (path: string) => path.slice(path.lastIndexOf("/") + 1).normalize("NFC").toLowerCase();

/** Which image of the repo each one of this computer is a version of. Two of them never share one, unless they are the same file. */
export function matchImages(local: Identified[], remote: Identified[]): Map<string, Identified> {
  const found = new Map<string, Identified>(), taken = new Set<string>();
  const pass = (isSame: (mine: Identified, theirs: Identified) => boolean, among = local, canShare = false) => {
    for (const mine of among) {
      if (found.has(mine.path)) continue;
      const theirs = remote.find((r) => (canShare || !taken.has(r.path)) && isSame(mine, r));
      if (theirs) { found.set(mine.path, theirs); taken.add(theirs.path); }
    }
  };
  const isSameFile = (a: Identified, b: Identified) => fileOf(a.path) === fileOf(b.path) || (b.file !== undefined && fileOf(a.path) === fileOf(b.file));
  pass((a, b) => a.id === b.id && isSameFile(a, b), local, true);
  pass((a, b) => a.id === b.id, local, true);
  // The version of someone else comes last: it must not take the place of ours.
  for (const among of [local.filter((l) => l.isOurs), local]) {
    pass((a, b) => a.key === b.key && isSameFile(a, b), among);
    // Without a world inside, two characters of the same name can be unrelated.
    pass((a, b) => a.key === b.key && !a.key.startsWith("~"), among);
  }
  return found;
}

/** The images of the repo that the page looks at. Only the latest one stays in memory. */
export class Library {
  private id = "";
  private images = new Map<string, Buffer>();

  open(images: Images, canBeEmpty = false): LibraryView {
    const shown = images.flatMap(([path, file]): ShownImage[] => {
      const found = describe(path, file);
      return found ? [{ ...found.image, content: contentId(file), key: found.key, size: file.length }] : [];
    }).sort(byWorld);
    if (!shown.length && !canBeEmpty) throw new LoreError("There is no image with a character in this library yet.");
    this.id = randomUUID();
    this.images = new Map(images);
    return { id: this.id, images: shown };
  }

  image(id: string | null, path: string | null): Buffer | undefined { return id && id === this.id ? this.images.get(path ?? "") : undefined; }
}
