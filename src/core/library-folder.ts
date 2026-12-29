/** The library of this computer: a folder of images next to the worlds, which people can open, fill and copy from by hand. */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync } from "node:fs";
import { basename, join } from "node:path";
import { stamp } from "./backup.js";
import { compare, LoreError } from "./card.js";
import { contentOf, readCharacter } from "./character-file.js";
import { contentId, describe, type Identified, type LibraryImage, MAX_IMAGE } from "./library.js";
import { byWorld } from "./library-index.js";
import { nameHere } from "./library-layout.js";
import { currentLink } from "./libraries.js";
import { botFile, folderName, isFormerBotFile } from "./names.js";
import type { LibraryFile } from "./publish.js";
import { settingsFolder } from "./settings-folder.js";
import { shareId } from "./shared-world.js";
import { Universe, writeAtomic } from "./universe.js";
import { defaultFolder } from "./worlds.js";

const TRASH = ".trash";

/** `path` is the name of its file. */
export interface StoredImage extends LibraryImage { id: string; /** Whether it was saved from a world of this computer, or copied from the repo, and not changed since. */ isOurs: boolean; /** When its file last changed, in milliseconds. */ updatedAt: number; /** The library that it was downloaded from. */ origin?: Origin; /** The name of the folder of its world, if that world is on this computer. */ worldFolder?: string; /** The bot that it was made from, if it is still on this computer. */ bot?: BotAt; /** For an image from elsewhere: the bots of this computer that were made from it, or that it was made from. */ copies?: BotAt[]; /** For ours: there is another version of it here, from elsewhere. */ hasOther?: boolean }
export interface BotAt { root: string; file: string }
/** Where an image was downloaded from: the address of a library, and its path there. */
export interface Origin { link: string; path: string }
/** What is here of an image of another library. `isOld`: another version of it. */
export interface Here { file: string; isOld: boolean }
export interface TrashedImage { /** Path in the trash can, which identifies it. */ item: string; name: string; /** In milliseconds. */ removedAt: number }
interface Saved { file: string; id: string; /** With the drafts and the cards that are off. */ withOff?: boolean }
/**
 * `saved`: the image of each bot, by folder of its world. `fromGit`: the ids of the images copied from the repo.
 * `origins`: where the images of other libraries come from, by id of their content.
 * `removed`: the keys of those that were removed, for the bots that were never saved. `shareIds`: see shareIdFor.
 */
interface Known { saved: Record<string, Record<string, Saved>>; fromGit: string[]; origins: Record<string, Origin>; removed: string[]; shareIds: Record<string, string>; /** What a bot said when it was still the same as an image from elsewhere, see contentOf: such a copy has no image of its own. */ unchanged: Record<string, Record<string, string>> }

function libraryRoot(): string {
  const root = join(defaultFolder(), "Library");
  return existsSync(join(root, "world.yaml")) ? `${root} of images` : root; // a world has this name
}

const same = (a: string, b: string) => a.normalize("NFC").toLowerCase() === b.normalize("NFC").toLowerCase();

export class LibraryFolder {
  private readonly seen = new Map<string, { version: string; found?: { image: LibraryImage; key: string; id: string; updatedAt: number } }>();
  constructor(readonly root = libraryRoot(), private readonly home = settingsFolder()) {}

  private get file() { return join(this.home, "library.json"); }
  private known(): Known {
    let read: Partial<Known> | undefined;
    try { read = JSON.parse(readFileSync(this.file, "utf8")); } catch { /* missing or damaged: nothing is known to be ours */ }
    const list = (v: unknown) => (Array.isArray(v) ? v : []), map = (v: any) => (v && typeof v === "object" ? v : {});
    const origins = Object.fromEntries(Object.entries<any>(map(read?.origins)).map(([id, o]) => [id, typeof o?.link === "string" ? { ...o, link: currentLink(o.link) } : o]));
    return { saved: map(read?.saved), fromGit: list(read?.fromGit), origins, removed: list(read?.removed), shareIds: map(read?.shareIds), unchanged: map(read?.unchanged) };
  }
  private write(known: Known) { writeAtomic(this.file, JSON.stringify(known, null, 2) + "\n"); }

  private files(): string[] {
    if (!existsSync(this.root)) return [];
    return readdirSync(this.root, { withFileTypes: true }).filter((f) => f.isFile() && /^[^.].*\.png$/i.test(f.name)).map((f) => f.name).sort(compare);
  }
  count() { return this.files().length; }

  private look(file: string) {
    const { mtimeMs, size } = statSync(join(this.root, file)), version = `${mtimeMs}:${size}`, known = this.seen.get(file);
    if (known?.version === version) return known.found;
    const content = size > MAX_IMAGE ? undefined : readFileSync(join(this.root, file)), found = content && describe(file, content);
    this.seen.set(file, { version, ...(found && { found: { ...found, id: contentId(content!), updatedAt: mtimeMs } }) });
    return this.seen.get(file)!.found;
  }

  /** The images that have a character. `others` are the files that have none, or cannot be read. */
  list(): { images: StoredImage[]; others: string[]; identified: Identified[] } {
    const known = this.known(), ours = new Set([...known.fromGit, ...Object.values(known.saved).flatMap((bots) => Object.values(bots)).map((s) => s.id)]);
    const worldOf = new Map(Object.entries(known.saved).flatMap(([root, bots]) => Object.values(bots).map((s) => [`${s.file}/${s.id}`, basename(root)] as const)));
    const botOf = new Map(Object.entries(known.saved).flatMap(([root, bots]) => Object.entries(bots).filter(([bot]) => existsSync(join(new Universe(root).bots, bot)))
      .map(([bot, s]) => [`${s.file}/${s.id}`, { root, file: bot }] as const)));
    const copiesOf = new Map<string, BotAt[]>();
    for (const root of new Set([...Object.keys(known.saved), ...Object.keys(known.unchanged)])) {
      const u = new Universe(root), world = shareId(u) || known.shareIds[root];
      for (const file of new Set([...Object.keys(known.saved[root] ?? {}), ...Object.keys(known.unchanged[root] ?? {})])) {
        const key = `${world}/${file}`;
        if (world && existsSync(join(u.bots, file))) copiesOf.set(key, [...(copiesOf.get(key) ?? []), { root, file }]);
      }
    }
    const images: StoredImage[] = [], others: string[] = [], identified: Identified[] = [];
    for (const file of this.files()) {
      let found: ReturnType<LibraryFolder["look"]>;
      try { found = this.look(file); } catch { /* it went away, or cannot be read */ }
      if (!found) { others.push(file); continue; }
      const worldFolder = worldOf.get(`${file}/${found.id}`), bot = botOf.get(`${file}/${found.id}`);
      images.push({ ...found.image, id: found.id, isOurs: ours.has(found.id), updatedAt: found.updatedAt, ...(worldFolder !== undefined && { worldFolder }), ...(bot && { bot }), ...(!bot && copiesOf.has(found.key) && { copies: copiesOf.get(found.key)! }), ...(!ours.has(found.id) && known.origins[found.id] && { origin: known.origins[found.id]! }) });
      identified.push({ path: file, id: found.id, key: found.key, isOurs: ours.has(found.id) });
    }
    const elsewhere = new Set(identified.filter((i) => !i.isOurs).map((i) => i.key)), keyOf = new Map(identified.map((i) => [i.path, i.key]));
    for (const i of images) if (i.bot && elsewhere.has(keyOf.get(i.path)!)) i.hasOther = true;
    return { images: images.sort(byWorld), others, identified };
  }

  /** Only a file of the list can be read or removed: a name from the page is never used as a path. */
  private inFolder(file: unknown): string {
    const found = this.files().find((f) => f === file);
    if (!found) throw new LoreError("This image is no longer in the library.");
    return found;
  }
  read(file: unknown): Buffer { return readFileSync(join(this.root, this.inFolder(file))); }

  /** This name, or with a number if another file has it. */
  private freeName(name: string, except?: string): string {
    const taken = existsSync(this.root) ? readdirSync(this.root).filter((f) => f !== except) : [], base = name.replace(/\.png$/i, "");
    let free = `${base}.png`;
    for (let n = 2; taken.some((t) => same(t, free)); n++) free = `${base} ${n}.png`;
    return free;
  }

  /** Gives the images named as version 0.5 did, the bot before its world, their name of today. */
  renameFormer() {
    for (const { path, name, world } of this.list().images) {
      if (!isFormerBotFile(path.replace(/\.png$/i, ""), name, world)) continue;
      const file = this.freeName(`${botFile(name, world)}.png`, path), known = this.known();
      renameSync(join(this.root, path), join(this.root, file));
      const follow = (s: Saved) => (s.file === path ? { ...s, file } : s);
      this.write({ ...known, saved: Object.fromEntries(Object.entries(known.saved).map(([root, bots]) => [root, Object.fromEntries(Object.entries(bots).map(([bot, s]) => [bot, follow(s)]))])) });
    }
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

  /**
   * Puts the image of a bot in the library, in place of its former version. An image that comes from someone else is never replaced.
   * With `isAuto`, a bot whose image was removed from the library does not come back. Neither is it added next to an image
   * that says the same, which comes from someone else or from another copy of the world: it is once something changed.
   */
  saveBot(universe: Universe, { bot, name, image }: LibraryFile, { isAuto = false, withOff = false } = {}): { file: string; kind: "added" | "changed" | "same" | "removed" } {
    if (image.length > MAX_IMAGE) throw new LoreError("This image is too large for a library. Give the bot a smaller one.");
    const known = this.known(), last = known.saved[universe.root]?.[bot], id = contentId(image), key = describe(name, image)?.key, { identified } = this.list();
    const versions = identified.filter((i) => i.key === key && (i.id === last?.id || i.id === id || known.fromGit.includes(i.id)));
    const former = versions.find((i) => i.path === last?.file) ?? versions.find((i) => i.id === last?.id) ?? versions.find((i) => same(i.path, name)) ?? versions[0];
    if (isAuto && last && !former && !identified.some((i) => i.path === last.file)) return { file: last.file, kind: "removed" };
    if (isAuto && !last && !former && key !== undefined && known.removed.includes(key)) return { file: name, kind: "removed" };
    if (isAuto && !last && !former) {
      const twins = identified.filter((i) => i.key === key), content = contentOf(readCharacter(image)), before = known.unchanged[universe.root];
      const theirs = content === undefined ? undefined : twins.find((i) => contentOf(readCharacter(this.read(i.path))) === content);
      if (theirs || (content !== undefined && before?.[bot] === content)) {
        if (before?.[bot] !== content) this.write({ ...known, unchanged: { ...known.unchanged, [universe.root]: { ...before, [bot]: content! } } });
        return { file: theirs?.path ?? twins[0]?.path ?? name, kind: "same" };
      }
    }
    // A file that someone renamed by hand keeps that name.
    const file = former && former.id === last?.id && former.path !== last.file ? former.path : this.freeName(name, former?.path);
    const kind = !former ? "added" : former.id === id && former.path === file ? "same" : "changed";
    if (kind !== "same") {
      if (former && former.path !== file) renameSync(join(this.root, former.path), join(this.root, file));
      if (former?.id !== id) writeAtomic(join(this.root, file), image); // the date of the file is the one of its content
    }
    this.write({ ...known, saved: { ...known.saved, [universe.root]: { ...known.saved[universe.root], [bot]: { file, id, ...(withOff && { withOff }) } } } });
    return { file, kind };
  }

  /** The bots whose image is here as it was saved, by folder of their world. */
  savedBots(): Record<string, Record<string, Saved>> {
    const here = new Set(this.list().images.map((i) => i.id));
    return Object.fromEntries(Object.entries(this.known().saved).map(([root, bots]) => [root, Object.fromEntries(Object.entries(bots).filter(([, s]) => here.has(s.id)))]));
  }
  /** Among these bots, those without an image here: removed on purpose, or that could not be made. A copy without changes has the one that it was made from. */
  missing(universe: Universe, bots: string[]): string[] {
    const { saved, shareIds, unchanged } = this.known(), { identified } = this.list(), world = shareId(universe) || shareIds[universe.root];
    return bots.filter((bot) => {
      const last = saved[universe.root]?.[bot];
      return !identified.some((i) => last ? i.id === last.id || i.path === last.file : unchanged[universe.root]?.[bot] !== undefined && i.key === `${world}/${bot}`);
    });
  }
  savedAs(universe: Universe, bot: string): Saved | undefined { return this.known().saved[universe.root]?.[bot]; }

  /** The id for a world that does not have one in its settings: always the same, so that its images are versions of each other. */
  shareIdFor(root: string): string {
    const known = this.known();
    if (known.shareIds[root]) return known.shareIds[root];
    const id = randomUUID();
    this.write({ ...known, shareIds: { ...known.shareIds, [root]: id } });
    return id;
  }
  shareIds(): Record<string, string> { return this.known().shareIds; }

  /** For a new bot or a new world, which can have the file of a former one: the image of that one stays as it is. */
  forget(root: string, bot?: string) {
    if (bot === undefined && this.known().shareIds[root]) {
      const { shareIds: { [root]: _, ...shareIds }, ...known } = this.known();
      this.write({ ...known, shareIds });
    }
    if (this.known().unchanged[root]) {
      const known = this.known(), { [root]: copies = {}, ...unchanged } = known.unchanged, { [bot ?? ""]: _, ...left } = copies;
      this.write({ ...known, unchanged: bot === undefined ? unchanged : { ...unchanged, [root]: left } });
    }
    const known = this.known(), { [root]: bots, ...others } = known.saved;
    const key = `${shareId(new Universe(root)) || known.shareIds[root]}/${bot}`;
    if (known.removed.includes(key)) this.write({ ...known, removed: known.removed = known.removed.filter((k) => k !== key) });
    if (!bots || (bot !== undefined && !bots[bot])) return;
    const { [bot ?? ""]: _, ...left } = bots;
    this.write({ ...known, saved: bot === undefined ? others : { ...others, [root]: left } });
  }

  /** Adds an image of the repo, which is then a version of ours, with the date that it has there. `path` is its path in the repo. */
  addFromGit(path: string, image: Buffer, changedAt?: number) {
    const found = describe(path, image), done = this.add(found ? nameHere(path, found.image) : path, image), known = this.known(), id = contentId(image);
    if (!known.fromGit.includes(id)) this.write({ ...known, fromGit: [...known.fromGit, id] });
    if (done.isNew && changedAt !== undefined) utimesSync(join(this.root, done.file), new Date(), new Date(changedAt));
    return done;
  }

  /** What is already here of the images of another library. */
  matchLibrary(link: string, images: { path: string; content: string; key: string }[]): (Here | undefined)[] {
    const { images: mine, identified } = this.list(), keyOf = new Map(identified.map((i) => [i.path, i.key]));
    // An image that only moved in that library is not a new version. Its next one is then found at its new place.
    const known = this.known(), moved = images.filter((i) => known.origins[i.content]?.link === link && !images.some((o) => o.content === i.content && o.path === known.origins[i.content]!.path));
    if (moved.length) this.write({ ...known, origins: { ...known.origins, ...Object.fromEntries(moved.map((i) => [i.content, { link, path: i.path }])) } });
    return images.map(({ path, content, key }) => {
      const same = mine.find((i) => i.id === content);
      if (same) return { file: same.path, isOld: false };
      // Without a world inside, two characters of the same name can be unrelated.
      const isIt = (file: string) => key !== "" && !key.startsWith("~") && keyOf.get(file) === key;
      const former = mine.find((i) => i.origin?.link === link && (moved.some((m) => m.content === i.id) ? undefined : i.origin.path) === path) ?? mine.find((i) => i.origin?.link === link && isIt(i.path));
      if (former) return { file: former.path, isOld: true };
      const own = mine.find((i) => i.isOurs && isIt(i.path)); // made here: what is there is not newer
      return own && { file: own.path, isOld: false };
    });
  }

  /** Adds an image of another library. The version that was downloaded before goes to the trash can. */
  addFromLibrary(origin: Origin, image: Buffer): { file: string } {
    const found = describe(origin.path, image), content = contentId(image);
    if (!found) throw new LoreError("There is no character inside this image.");
    const [here] = this.matchLibrary(origin.link, [{ path: origin.path, content, key: found.key }]);
    if (here?.isOld) this.remove(here.file);
    const { file } = this.add(nameHere(origin.path, found.image), image), known = this.known();
    this.write({ ...known, origins: { ...known.origins, [content]: { link: origin.link, path: origin.path } } });
    return { file };
  }

  /** Moves an image to the trash can. */
  remove(file: unknown) {
    const name = this.inFolder(file), base = join(this.root, TRASH, stamp()), known = this.known();
    const image = this.list().identified.find((i) => i.path === name);
    const isSaved = Object.values(known.saved).some((bots) => Object.values(bots).some((s) => s.id === image?.id));
    if (image?.isOurs && !isSaved && !known.removed.includes(image.key)) this.write({ ...known, removed: [...known.removed, image.key] });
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
