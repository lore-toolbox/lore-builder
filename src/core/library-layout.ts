/**
 * Where everything goes in the repo of a library, from version 0.7.1: one folder for each world, so that a reader finds the right file.
 * Its bots are in bots/, the pictures of its page in images/, and its README.md shows them. Before, each bot had a folder at the root.
 */
import type { LibraryImage } from "./library.js";
import { PAGE_LIST, plain } from "./library-pages.js";
import { SOURCE } from "./library-source.js";
import { botFile, isFormerBotFile, shortName } from "./names.js";

export type RepoFiles = Map<string, { id: string; size: number }>;
/** An image of a bot in the repo. */
export interface Shelved { path: string; key: string; image: LibraryImage }
export interface Move { from: string; to: string }
/** A folder of the repo, with its bots. `world` is the id of the world, if it has one. */
export interface Shelf { folder: string; world?: string; bots: Shelved[] }

export const PICTURES = "images/";
const BOTS = "bots", NO_WORLD = "Without a world";
const parentOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), 0));
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const titleOf = (path: string) => nameOf(path).replace(/\.png$/i, "");
const join = (...parts: string[]) => parts.filter(Boolean).join("/");
/** Whether a name is this one, or this one with a number after it. */
const isNumbered = (name: string, base: string) => name === base || (name.startsWith(`${base} `) && /^\d+$/.test(name.slice(base.length + 1)));

/** The folder that versions 0.6 and 0.7.0 gave to an image: it has the same name. */
export function ownFolder(path: string): string | undefined {
  const folder = parentOf(path);
  return folder && plain(nameOf(folder)) === plain(titleOf(path)) ? folder : undefined;
}
/** The folder of the world, for an image in bots/. */
const shelfOf = (path: string) => (nameOf(parentOf(path)) === BOTS ? parentOf(parentOf(path)) : "") || undefined;

/** The file of an image on this computer, where all of them are in one folder: the world comes first. */
export const nameHere = (path: string, { world }: LibraryImage) => (shelfOf(path) !== undefined && world ? `${shortName(world)} - ${nameOf(path)}` : nameOf(path));

/** The id of the world of an image. Undefined for one that was made without this tool, or has no world. */
export const worldIn = (key: string) => (key.startsWith("~") || !key.includes("/") ? undefined : key.slice(0, key.indexOf("/")));

/** The name of a bot in the folder of its world, from the file it has elsewhere. A name that someone chose stays. */
function nameThere(file: string, { key, image: { name, world } }: Omit<Shelved, "path">): string {
  const title = titleOf(file).normalize("NFC"), usual = botFile(name, world), start = `${shortName(world)} - `, short = shortName(name) || "bot";
  if (plain(title) === plain(usual) || isFormerBotFile(title, name, world)) return short;
  // On this computer, the number tells two worlds of the same name apart: here, each has its folder.
  if (worldIn(key) !== undefined && isNumbered(plain(title), plain(usual))) return short;
  return (world && plain(title).startsWith(plain(start)) && title.slice(start.length).trim()) || title;
}

/** The repo of a library, sorted by world. It changes the files that it is given. */
export class Shelves {
  /** By world: its id, or else the name of its lorebook and where it is. */
  private readonly folders = new Map<string, string>();
  /** `pages`: the folders that a world has without any bot, because of its page or its source. */
  constructor(readonly files: RepoFiles, private images: Shelved[], private pages: { folder: string; world: string }[]) {
    for (const { world, folder } of pages) if (!this.folders.has(world)) this.folders.set(world, folder);
    const inBots = images.filter((i) => shelfOf(i.path) !== undefined).sort((a, b) => Number(!worldIn(a.key)) - Number(!worldIn(b.key)) || (a.path < b.path ? -1 : 1));
    for (const image of inBots) {
      const group = this.groupOf(image), folder = shelfOf(image.path)!;
      if (!this.folders.has(group) && ![...this.folders.values()].includes(folder)) this.folders.set(group, folder);
    }
  }

  /** The folder that someone made around, for example Sea/. */
  private around(path: string): string {
    const isWorld = (folder: string) => this.pages.some((p) => p.folder === folder) || this.images.some((i) => shelfOf(i.path) === folder);
    let folder = parentOf(ownFolder(path) ?? path);
    if (nameOf(folder) === BOTS) folder = parentOf(parentOf(folder));
    while (folder && isWorld(folder)) folder = parentOf(folder);
    return folder;
  }
  private groupOf({ path, key, image }: Shelved) { return worldIn(key) ?? `~${plain(image.world)}\n${this.around(path)}`; }
  private isInPlace(image: Shelved) { const folder = shelfOf(image.path); return folder !== undefined && this.folders.get(this.groupOf(image)) === folder; }

  /** Whether a folder is, or can be, the one of a world: nothing of another world is there. */
  private isFree(folder: string, group: string, former?: string): boolean {
    const start = `${plain(folder)}/`;
    for (const path of this.files.keys()) {
      if (former !== undefined && path.startsWith(`${former}/`)) continue; // it moves too
      if (plain(path) === plain(folder)) return false;
      // On Windows and Mac, two names with other capitals are the same folder.
      if (plain(path).startsWith(start) && (!path.startsWith(`${folder}/`) || path === `${folder}/world.yaml` || path === `${folder}/${SOURCE}/world.yaml` || path === `${folder}/${PAGE_LIST}`)) return false;
    }
    return !this.images.some((i) => i.path.startsWith(`${folder}/`) && this.groupOf(i) !== group) && ![...this.folders].some(([g, f]) => g !== group && f === folder);
  }

  /** Gives a world its folder. One that has another name now takes everything in it along. */
  settle(group: string, world: string, around = "", canMove = true): { folder: string; was?: string } {
    const was = this.folders.get(group), base = join(was === undefined ? around : parentOf(was), world ? shortName(world) || "world" : NO_WORLD);
    if (was !== undefined && (!canMove || isNumbered(was, base))) return { folder: was };
    let folder = base;
    for (let n = 2; !this.isFree(folder, group, was); n++) folder = `${base} ${n}`;
    this.folders.set(group, folder);
    if (was === undefined) return { folder };
    const moved = (path: string) => (path.startsWith(`${was}/`) ? folder + path.slice(was.length) : path);
    for (const [path, file] of [...this.files]) if (moved(path) !== path) { this.files.delete(path); this.files.set(moved(path), file); }
    this.images = this.images.map((i) => ({ ...i, path: moved(i.path) }));
    this.pages = this.pages.map((p) => ({ ...p, folder: p.folder === was ? folder : p.folder }));
    return { folder, was };
  }

  /** This path, or with a number if something else has it. */
  private free(path: string): string {
    const there = new Set([...this.files.keys()].map(plain)), dot = nameOf(path).lastIndexOf("."), base = dot > 0 ? path.slice(0, path.length - nameOf(path).length + dot) : path, end = path.slice(base.length);
    let free = path;
    for (let n = 2; there.has(plain(free)); n++) free = `${base} ${n}${end}`;
    return free;
  }

  /** Puts an image in the folder of its world, in place of the version at `was`. `file` is its name on this computer. */
  put(file: string, { key, image }: Omit<Shelved, "path">, content: { id: string; size: number }, was?: string): { path: string; folderWas?: string; folder: string } {
    const before = this.images.find((i) => i.path === was), around = was === undefined ? "" : this.around(was), group = worldIn(key) ?? `~${plain(image.world)}\n${around}`;
    const left = before && this.groupOf(before);
    this.images = this.images.filter((i) => i !== before);
    if (was !== undefined) this.files.delete(was);
    // It can come from a version without the id of its world, whose folder is then free.
    if (left !== undefined && left !== group && !this.images.some((i) => this.groupOf(i) === left) && !this.pages.some((p) => p.world === left)) this.folders.delete(left);
    const { folder, was: folderWas } = this.settle(group, image.world, around), name = nameThere(file, { key, image });
    const isThere = was !== undefined && shelfOf(was) === (folderWas ?? folder) && isNumbered(titleOf(was), name), path = isThere ? `${folder}/${BOTS}/${nameOf(was)}` : this.free(`${folder}/${BOTS}/${name}.png`);
    this.files.set(path, content);
    this.images.push({ path, key, image });
    return { path, folder, ...(folderWas !== undefined && { folderWas }) };
  }

  /** Brings the images that are elsewhere to the folder of their world, with what someone added next to them. `isOurs`: a README that is made again. */
  arrange(isOurs: (path: string) => boolean): Move[] {
    const moves: Move[] = [], away = this.images.filter((i) => !this.isInPlace(i)).sort((a, b) => (a.path < b.path ? -1 : 1)), all = this.images;
    const from = away.map((image) => ({ image, file: this.files.get(image.path)!, group: this.groupOf(image), around: this.around(image.path) }));
    const isShared = (folder: string, image: Shelved) => this.files.has(`${folder}/world.yaml`) || this.files.has(`${folder}/${SOURCE}/world.yaml`) || this.files.has(`${folder}/${PAGE_LIST}`) || all.some((i) => i !== image && i.path.startsWith(`${folder}/`));
    const besides = new Map(away.map((image) => { const own = ownFolder(image.path); return [image, own !== undefined && !isShared(own, image) ? own : undefined]; }));
    this.images = all.filter((i) => !away.includes(i));
    for (const { path } of away) this.files.delete(path);
    for (const { image, file, group, around } of from) {
      const { folder } = this.settle(group, image.image.world, around, false), to = this.free(`${folder}/${BOTS}/${nameThere(image.path, image)}.png`), own = besides.get(image);
      this.files.set(to, file);
      this.images.push({ ...image, path: to });
      moves.push({ from: image.path, to });
      if (own === undefined) continue;
      const title = titleOf(to), beside = [BOTS, PICTURES.slice(0, -1)].includes(plain(title)) ? `${title} (files)` : title;
      for (const [path, other] of [...this.files]) {
        if (!path.startsWith(`${own}/`) || path === to) continue;
        this.files.delete(path);
        if (isOurs(path)) continue;
        const there = this.free(`${folder}/${beside}${path.slice(own.length)}`);
        this.files.set(there, other);
        moves.push({ from: path, to: there });
      }
    }
    return moves;
  }

  /** The worlds that have a folder, and what is in it. */
  list(): Shelf[] {
    const world = (group: string) => (group.startsWith("~") ? {} : { world: group });
    return [...this.folders].map(([group, folder]) => ({ folder, ...world(group), bots: this.images.filter((i) => shelfOf(i.path) === folder) })).filter((s) => s.bots.length || this.pages.some((p) => p.folder === s.folder));
  }
}

/** Whether a folder of a repo is the one of a world in a library: a world that is published with all its files must not go there. */
export function isShelf(folder: string, paths: Iterable<string>): boolean {
  const inside = [...paths].filter((p) => p.startsWith(`${folder}/`)).map((p) => p.slice(folder.length + 1));
  return !inside.includes("world.yaml") && inside.some((p) => p === PAGE_LIST || /^bots\/[^/]+\.png$/i.test(p));
}
