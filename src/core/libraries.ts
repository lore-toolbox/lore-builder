/** The libraries of other people: a list of addresses, and what is needed to look at one without downloading all of it. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LoreError } from "./card.js";
import { ARCHIVES, type Link, parseLink } from "./download.js";
import { describe, type LibraryView, MAX_IMAGE } from "./library.js";
import { byWorld, INDEX, type IndexEntry, readIndex, readListedPages } from "./library-index.js";
import type { ListedPage } from "./library-pages.js";
import { SOURCE } from "./library-source.js";
import { settingsFolder } from "./settings-folder.js";
import { isJpeg } from "./thumbnail.js";
import { writeAtomic } from "./universe.js";

export interface KnownLibrary { name: string; link: string; /** The one of Lore Builder, which is always in the list. */ isOfficial?: boolean }

/** The library that every copy of the tool knows, with the demo world. Without a link, there is none. */
export const OFFICIAL: KnownLibrary = { name: "Lore Builder", link: "https://github.com/lore-toolbox/lore-library", isOfficial: true };
/** Its addresses before version 0.8. GitHub leads to the new one, but what was downloaded from there must be known here too. */
const FORMER = ["vmorsiani", "lore-toolbox"].map((owner) => `https://github.com/${owner}/lore-builder-library`);
export const currentLink = (link: string) => (FORMER.includes(link) ? OFFICIAL.link : link);

/** Where GitHub gives files without an account: one of them, or the whole repo. */
export interface Sites { files: string; archives: string }
export const GITHUB: Sites = { files: "https://raw.githubusercontent.com", archives: ARCHIVES };

const MAX_NAME = 80, MAX_LIBRARIES = 50, MAX_LIST = 10_000_000, MAX_SMALL = 1_000_000, MAX_OPEN = 8;

/** The same text for two addresses of the same place. */
const placeOf = ({ owner, repo, ref, folder }: Link) => `${owner}/${repo}`.toLowerCase() + (ref === "HEAD" ? "" : `/tree/${ref}`) + (folder && `/${folder}`);
const addressOf = ({ owner, repo, ref, folder }: Link) => `https://github.com/${owner}/${repo}${ref === "HEAD" ? "" : `/tree/${encodeURIComponent(ref)}${folder && `/${folder.split("/").map(encodeURIComponent).join("/")}`}`}`;

/** In the official library: the libraries of other authors, which stay in their own repos. */
export const COMMUNITY = "community.json";
const MAX_COMMUNITY = 500;
const oneLine = (v: unknown) => (typeof v === "string" ? v : "").replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, MAX_NAME);
/** Only addresses of GitHub, each one once. What cannot be read is left out. */
export function readCommunity(text: string): KnownLibrary[] {
  let raw: unknown;
  try { raw = JSON.parse(text)?.libraries; } catch { return []; }
  const found = new Map<string, KnownLibrary>();
  for (const l of (Array.isArray(raw) ? raw : []).slice(0, MAX_COMMUNITY)) {
    try {
      const from = parseLink(l?.link), name = oneLine(l.name) || `${from.owner}/${from.repo}`;
      if (!found.has(placeOf(from))) found.set(placeOf(from), { name, link: addressOf(from) });
    } catch (e) { if (!(e instanceof LoreError)) throw e; }
  }
  return [...found.values()];
}
/** With this library in it, under its new name if it was there. */
export function withCommunity(text: string, link: string, name: string): string {
  const from = parseLink(link), others = readCommunity(text).filter((l) => placeOf(parseLink(l.link)) !== placeOf(from));
  return `${JSON.stringify({ libraries: [...others, { name: oneLine(name) || `${from.owner}/${from.repo}`, link: addressOf(from) }].sort((a, b) => a.name.localeCompare(b.name, "en")) }, null, 2)}\n`;
}

export class LibraryList {
  constructor(private readonly official = OFFICIAL, private readonly file = join(settingsFolder(), "libraries.json")) {}

  private saved(): KnownLibrary[] {
    let read: unknown;
    try { read = JSON.parse(readFileSync(this.file, "utf8"))?.libraries; } catch { /* missing or damaged: none */ }
    return (Array.isArray(read) ? read : []).filter((l) => typeof l?.name === "string" && typeof l.link === "string").map(({ name, link }) => ({ name, link: currentLink(link) })).filter((l) => l.link !== this.official.link);
  }
  private write(libraries: KnownLibrary[]) { writeAtomic(this.file, `${JSON.stringify({ libraries }, null, 2)}\n`); }

  list(): KnownLibrary[] { return [...(this.official.link ? [this.official] : []), ...this.saved()]; }

  /** Adds a library, or gives another name to one that is there. */
  add(link: unknown, name: unknown): KnownLibrary {
    const from = parseLink(typeof link === "string" ? currentLink(link.trim()) : link), place = placeOf(from), saved = this.saved(), isIt = (l: KnownLibrary) => placeOf(parseLink(l.link)) === place;
    if (this.official.link && isIt(this.official)) return this.official;
    const added = { name: (typeof name === "string" ? name : "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME) || `${from.owner}/${from.repo}`, link: addressOf(from) }, at = saved.findIndex(isIt);
    if (at < 0 && saved.length >= MAX_LIBRARIES) throw new LoreError("This list is full. Remove a library first.");
    this.write(at < 0 ? [...saved, added] : saved.map((l, i) => (i === at ? added : l)));
    return added;
  }
  remove(link: unknown) { this.write(this.saved().filter((l) => l.link !== link)); }
}

async function getFile(url: string, max: number): Promise<Buffer | undefined> {
  let res: Response;
  const parts: Uint8Array[] = [];
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (res.status === 404) { await res.body?.cancel(); return undefined; }
    if (!res.ok || !res.body) throw new LoreError(res.status === 429 ? "GitHub asks to wait a little: too many files were asked from here. Try again later." : `GitHub answered with error ${res.status}. Try again later.`);
    let size = 0;
    for await (const part of res.body) {
      size += part.length;
      if (size > max) throw new LoreError("This file is too large.");
      parts.push(part);
    }
  } catch (e) { throw e instanceof LoreError ? e : new LoreError("GitHub cannot be reached. Check your connection."); }
  return Buffer.concat(parts);
}

/** The libraries that have a list of their images: each file is only read when the page asks for it. */
export class RemoteLibraries {
  private readonly open = new Map<string, { from: Link; entries: Map<string, IndexEntry> }>();
  constructor(readonly sites = GITHUB) {}

  private urlOf({ owner, repo, ref }: Link, path: string) { return `${this.sites.files}/${owner}/${repo}/${[ref, ...path.split("/")].map(encodeURIComponent).join("/")}`; }

  /** The list at this address. Undefined if there is none: the library was made without this tool, or with an earlier version. */
  async index(link: unknown): Promise<IndexEntry[] | undefined> { return (await this.list(link))?.entries; }

  /** None if the list cannot be read: the library is shown without it. */
  async community(link: unknown): Promise<KnownLibrary[]> {
    const text = await getFile(this.urlOf(parseLink(link), COMMUNITY), MAX_SMALL).catch(() => undefined);
    return text ? readCommunity(text.toString("utf8")) : [];
  }

  private async list(link: unknown): Promise<{ entries: IndexEntry[]; pages: ListedPage[] } | undefined> {
    const from = parseLink(link), text = await getFile(this.urlOf(from, INDEX), MAX_LIST);
    const entries = text && readIndex(text.toString("utf8")), isInside = ({ path }: { path: string }) => !from.folder || path.startsWith(`${from.folder}/`);
    return entries && { entries: entries.filter(isInside), pages: readListedPages(text.toString("utf8")).filter(isInside) };
  }

  async view(link: unknown): Promise<LibraryView | undefined> {
    const { entries, pages } = await this.list(link) ?? {};
    if (!entries?.length) return undefined;
    entries.sort(byWorld);
    const from = parseLink(link), id = createHash("sha256").update(JSON.stringify([placeOf(from), entries])).digest("hex").slice(0, 32); // the same as long as nothing changes, for the cache of the browser
    this.open.delete(id);
    this.open.set(id, { from, entries: new Map(entries.map((e) => [e.path, e])) });
    for (const old of this.open.keys()) if (this.open.size > MAX_OPEN) this.open.delete(old);
    return { id, hasList: true, ...(pages?.length && { pages: pages.map(({ world, name, path, source }) => ({ world, name, ...(source && { source: `${path}/${SOURCE}` }), web: `https://github.com/${from.owner}/${from.repo}/tree/${[from.ref, ...path.split("/")].map(encodeURIComponent).join("/")}` })) }), images: entries.map(({ id: content, thumbnail, ...image }) => ({ ...image, content, ...(thumbnail && { hasSmall: true }) })) };
  }

  private entry(id: string | null, path: string | null) {
    const found = this.open.get(id ?? ""), entry = found?.entries.get(path ?? "");
    return found && entry && { from: found.from, entry };
  }

  /** An image, whole. Undefined if this library is not open. */
  async image(id: string | null, path: string | null): Promise<Buffer | undefined> {
    const found = this.entry(id, path);
    if (!found) return undefined;
    const image = await getFile(this.urlOf(found.from, found.entry.path), MAX_IMAGE);
    if (!image || !describe(found.entry.path, image)) throw new LoreError("This image is no longer in the library, or it changed. Open the library again.");
    return image;
  }

  async small(id: string | null, path: string | null): Promise<Buffer | undefined> {
    const found = this.entry(id, path), small = found?.entry.thumbnail && await getFile(this.urlOf(found.from, found.entry.thumbnail), MAX_SMALL);
    return small && isJpeg(small) ? small : undefined;
  }

  /** The latest version of the demo world in this library, if it is newer than `than`. */
  async newerDemo(link: string, than: number): Promise<{ version: number; image: Buffer } | undefined> {
    const newest = (await this.index(link))?.filter((i) => (i.demo ?? 0) > than).sort((a, b) => b.demo! - a.demo!)[0];
    if (!newest) return undefined;
    const image = await getFile(this.urlOf(parseLink(link), newest.path), MAX_IMAGE), version = image && describe(newest.path, image)?.image.demo;
    return version && version > than ? { version, image } : undefined;
  }
}
