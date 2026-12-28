/**
 * The pages of worlds in the repo of a library. Each has a folder, with its README, its pictures, and page.json: this one says
 * which world it is and which files are of the page, so that an update never touches the others. Version 0.6 leaves all of them as they are.
 */
import { type Meta } from "./card.js";
import { folderName } from "./names.js";

export const PAGE_LIST = "page.json";
const FORMAT = "lore-builder-page", VERSION = 1;

/** `world` is the id of the world, and `files` has the id of the content of each file that this tool put there. */
export interface PageInRepo { folder: string; world: string; name: string; files: Record<string, string> }
/** A page as the list of a library tells it. */
export interface ListedPage { world: string; name: string; path: string }

/** Two paths that are the same file on Windows and Mac give the same text. */
export const plain = (path: string) => path.normalize("NFC").toLowerCase();
export const isWorldId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{8,64}$/.test(v);

export const formatPageList = ({ world, name, files }: Omit<PageInRepo, "folder">) => `${JSON.stringify({
  about: "The page of a world, made by Lore Builder. It replaces the files that are listed here, unless you change them.", format: FORMAT, version: VERSION, world, name, files,
}, null, 1)}\n`;

/** Undefined if this file is something else, or is newer than this version. */
export function readPageList(folder: string, text: string): PageInRepo | undefined {
  let raw: Meta;
  try { raw = JSON.parse(text); } catch { return undefined; }
  if (raw?.format !== FORMAT || raw.version !== VERSION || !isWorldId(raw.world) || typeof raw.name !== "string") return undefined;
  const files = Object.entries(typeof raw.files === "object" && raw.files !== null ? raw.files : {}).filter((f): f is [string, string] => !/[/\\\0]/.test(f[0]) && typeof f[1] === "string");
  return { folder, world: raw.world, name: raw.name.replace(/\s+/g, " ").trim().slice(0, 200) || folder, files: Object.fromEntries(files) };
}

/** The folder for the page of a world: the one it has, under its name of today. It never goes in one that has something else. */
export function pageFolder(world: string, was: string | undefined, files: Iterable<string>): string {
  const base = (was?.slice(0, was.lastIndexOf("/") + 1) ?? "") + (folderName(folderName(world).slice(0, 80)) || "world");
  const there = [...files].filter((p) => was === undefined || !p.startsWith(`${was}/`)).map(plain);
  for (let n = 1; ; n++) {
    const folder = n === 1 ? base : `${base} ${n}`;
    if (!there.some((p) => p === plain(folder) || p.startsWith(`${plain(folder)}/`))) return folder;
  }
}
