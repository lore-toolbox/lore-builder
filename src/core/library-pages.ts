/**
 * The pages of worlds in the repo of a library. Each has a folder, with its README, its pictures, and page.json: this one says
 * which world it is and which pictures are of the page, so that an update never touches the others. Version 0.6 leaves all of them as they are.
 */
import { type Meta } from "./card.js";

export const PAGE_LIST = "page.json";
const FORMAT = "lore-builder-page", VERSION = 1;

/**
 * `world` is the id of the world, and `files` has the id of the content of each picture that this tool put there.
 * `isFormer`: made by version 0.7.0, which put the pictures next to the README, and had it in this list too.
 */
export interface PageInRepo { folder: string; world: string; name: string; files: Record<string, string>; isFormer: boolean }
/** A page as the list of a library tells it. */
export interface ListedPage { world: string; name: string; path: string; /** Whether its source is there too. */ source?: boolean }

/** Two paths that are the same file on Windows and Mac give the same text. */
export const plain = (path: string) => path.normalize("NFC").toLowerCase();
export const isWorldId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{8,64}$/.test(v);

export const formatPageList = ({ world, name, files }: Omit<PageInRepo, "folder" | "isFormer">) => `${JSON.stringify({
  about: "The page of a world, made by Lore Builder. It replaces the pictures that are listed here, unless you change them.", format: FORMAT, version: VERSION, world, name, files,
}, null, 1)}\n`;

/** Undefined if this file is something else, or is newer than this version. */
export function readPageList(folder: string, text: string): PageInRepo | undefined {
  let raw: Meta;
  try { raw = JSON.parse(text); } catch { return undefined; }
  if (raw?.format !== FORMAT || raw.version !== VERSION || !isWorldId(raw.world) || typeof raw.name !== "string") return undefined;
  const files = Object.entries(typeof raw.files === "object" && raw.files !== null ? raw.files : {}).filter((f): f is [string, string] => /^(images\/)?[^./\\\0][^/\\\0]*$/.test(f[0]) && typeof f[1] === "string"), isFormer = files.some(([name]) => !name.includes("/"));
  return { folder, world: raw.world, name: raw.name.replace(/\s+/g, " ").trim().slice(0, 200) || folder, files: Object.fromEntries(files.filter(([name]) => name !== "README.md")), isFormer };
}
