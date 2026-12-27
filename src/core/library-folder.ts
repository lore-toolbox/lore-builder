/** The library of this computer: a folder of images next to the worlds, which people can open, fill and copy from by hand. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { stamp } from "./backup.js";
import { compare, LoreError } from "./card.js";
import { contentId, describe, type Identified, type LibraryImage, MAX_IMAGE } from "./library.js";
import { folderName } from "./names.js";
import type { LibraryFile } from "./publish.js";
import { settingsFolder } from "./settings-folder.js";
import { type Universe, writeAtomic } from "./universe.js";
import { defaultFolder } from "./worlds.js";

const TRASH = ".trash";

/** `path` is the name of its file. */
export interface StoredImage extends LibraryImage { id: string; /** Whether it was saved from a world of this computer, and not changed since. */ isOurs: boolean }
export interface TrashedImage { /** Path in the trash can, which identifies it. */ item: string; name: string; /** In milliseconds. */ removedAt: number }
interface Saved { file: string; id: string }
type SavedBots = Record<string, Record<string, Saved>>;

function libraryRoot(): string {
  const root = join(defaultFolder(), "Library");
  return existsSync(join(root, "world.yaml")) ? `${root} of images` : root; // a world has this name
}

const same = (a: string, b: string) => a.normalize("NFC").toLowerCase() === b.normalize("NFC").toLowerCase();

export class LibraryFolder {
  private readonly seen = new Map<string, { version: string; found?: { image: LibraryImage; key: string; id: string } }>();
  constructor(readonly root = libraryRoot(), private readonly home = settingsFolder()) {}

  /** Which image each bot was saved to, by folder of its world. */
  private get file() { return join(this.home, "library.json"); }
  private saved(): SavedBots {
    try {
      const saved = JSON.parse(readFileSync(this.file, "utf8"))?.saved;
      return saved && typeof saved === "object" ? saved : {};
    } catch { return {}; } // missing or damaged: the images are still recognized by what is inside
  }

  private files(): string[] {
    if (!existsSync(this.root)) return [];
    return readdirSync(this.root, { withFileTypes: true }).filter((f) => f.isFile() && /^[^.].*\.png$/i.test(f.name)).map((f) => f.name).sort(compare);
  }
  count() { return this.files().length; }

  private look(file: string) {
    const { mtimeMs, size } = statSync(join(this.root, file)), version = `${mtimeMs}:${size}`, known = this.seen.get(file);
    if (known?.version === version) return known.found;
    const content = size > MAX_IMAGE ? undefined : readFileSync(join(this.root, file)), found = content && describe(file, content);
    this.seen.set(file, { version, ...(found && { found: { ...found, id: contentId(content!) } }) });
    return this.seen.get(file)!.found;
  }

  /** The images that have a character. `others` are the files that have none, or cannot be read. */
  list(): { images: StoredImage[]; others: string[]; identified: Identified[] } {
    const ours = new Set(Object.values(this.saved()).flatMap((bots) => Object.values(bots)).map((s) => `${s.id}/${s.file}`));
    const images: StoredImage[] = [], others: string[] = [], identified: Identified[] = [];
    for (const file of this.files()) {
      let found: ReturnType<LibraryFolder["look"]>;
      try { found = this.look(file); } catch { /* it went away, or cannot be read */ }
      if (!found) { others.push(file); continue; }
      images.push({ ...found.image, id: found.id, isOurs: ours.has(`${found.id}/${file}`) });
      identified.push({ path: file, id: found.id, key: found.key });
    }
    return { images, others, identified };
  }

  /** Only a file of the list can be read or removed: a name from the page is never used as a path. */
  private known(file: unknown): string {
    const found = this.files().find((f) => f === file);
    if (!found) throw new LoreError("This image is no longer in the library.");
    return found;
  }
  read(file: unknown): Buffer { return readFileSync(join(this.root, this.known(file))); }

  /** This name, or with a number if another file has it. */
  private freeName(name: string, except?: string): string {
    const taken = existsSync(this.root) ? readdirSync(this.root).filter((f) => f !== except) : [], base = name.replace(/\.png$/i, "");
    let free = `${base}.png`;
    for (let n = 2; taken.some((t) => same(t, free)); n++) free = `${base} ${n}.png`;
    return free;
  }

  /** Adds an image from elsewhere. Returns its file, which is the one already there if it is the same. */
  add(name: unknown, image: Buffer): { file: string; isNew: boolean } {
    if (image.length > MAX_IMAGE) throw new LoreError("This image is too large for a library.");
    if (!describe("", image)) throw new LoreError("There is no character inside this image. It must be the original PNG: many sites and chat apps remove what is hidden in an image.");
    const id = contentId(image), there = this.list().images.find((i) => i.id === id);
    if (there) return { file: there.path, isNew: false };
    const file = this.freeName(`${folderName(basename(String(name ?? "")).replace(/\.png$/i, "")).slice(0, 120).trim() || "image"}.png`);
    writeAtomic(join(this.root, file), image);
    return { file, isNew: true };
  }

  /** Puts the image of a bot in the library, in place of its former version. */
  saveBot(universe: Universe, { bot, name, image }: LibraryFile): { file: string; kind: "added" | "changed" | "same" } {
    if (image.length > MAX_IMAGE) throw new LoreError("This image is too large for a library. Give the bot a smaller one.");
    const saved = this.saved(), last = saved[universe.root]?.[bot], id = contentId(image), key = describe(name, image)?.key;
    const versions = this.list().identified.filter((i) => i.key === key);
    const byContent = versions.find((i) => i.id === last?.id && i.path !== last.file && !versions.some((v) => v.path === last.file));
    const former = versions.find((i) => i.path === last?.file) ?? byContent ?? versions.find((i) => same(i.path, name));
    // A file that someone renamed by hand keeps that name.
    const file = former && former === byContent ? former.path : this.freeName(name, former?.path);
    const kind = !former ? "added" : former.id === id && former.path === file ? "same" : "changed";
    if (kind !== "same") {
      // What did not come from this bot, such as the version of a friend, can be restored.
      if (former && former.id !== last?.id && former.id !== id) this.remove(former.path);
      writeAtomic(join(this.root, file), image);
      if (former && !same(former.path, file)) rmSync(join(this.root, former.path), { force: true });
    }
    writeAtomic(this.file, JSON.stringify({ saved: { ...saved, [universe.root]: { ...saved[universe.root], [bot]: { file, id } } } }, null, 2) + "\n");
    return { file, kind };
  }

  /** Moves an image to the trash can. */
  remove(file: unknown) {
    const name = this.known(file), base = join(this.root, TRASH, stamp());
    let folder = base;
    for (let n = 2; existsSync(folder); n++) folder = `${base} ${n}`;
    mkdirSync(folder, { recursive: true });
    renameSync(join(this.root, name), join(folder, name));
  }

  /** The removed images, latest first. */
  trash(): TrashedImage[] {
    const trash = join(this.root, TRASH);
    if (!existsSync(trash)) return [];
    return readdirSync(trash, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse().flatMap((time) =>
      readdirSync(join(trash, time)).filter((f) => /\.png$/i.test(f)).map((f) => ({ item: `${time}/${f}`, name: f.replace(/\.png$/i, ""), removedAt: statSync(join(trash, time)).mtimeMs })));
  }

  restore(item: unknown): { file: string } {
    const found = this.trash().find((t) => t.item === item);
    if (!found) throw new LoreError("This image is no longer in the trash can.");
    const [time, name] = found.item.split("/") as [string, string], file = this.freeName(name), folder = join(this.root, TRASH, time);
    renameSync(join(folder, name), join(this.root, file));
    if (!readdirSync(folder).length) rmSync(folder, { recursive: true });
    return { file };
  }

  emptyTrash() { rmSync(join(this.root, TRASH), { recursive: true, force: true }); }
}
