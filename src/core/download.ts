/** Gets a world from the address of a public repo on GitHub, without git and without an account. */
import { basename, dirname } from "node:path";
import { LoreError } from "./card.js";
import { imagesIn } from "./library.js";
import { defaultFolder } from "./settings-folder.js";
import { nameIn, writeWorld } from "./worlds.js";

/** Where GitHub gives a whole repo as one file. */
export const ARCHIVES = "https://codeload.github.com";
const MAX_CONTENT = 400_000_000, MAX_REPO = 4_000_000_000;

/** Git may still open it, with the sign-in of this computer. */
export class NotPublicError extends LoreError {}

export interface Link { owner: string; repo: string; ref: string; folder: string }
/** Either the world, or the ones to choose from. */
export type Downloaded = { root: string } | { worlds: { folder: string; name: string }[]; /** The images with a character, in a library. */ images?: [path: string, file: Buffer][] };

export function parseLink(link: unknown): Link {
  const text = String(link ?? "").trim(), m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/([^/?#]+)(?:\/([^?#]*))?)?\/?(?:[?#].*)?$/i.exec(text);
  if (!m) throw new NotPublicError("Paste the address of a public repo on GitHub, such as https://github.com/name/repo. For another site, download the files there, then use Open another folder… in My worlds.");
  const decode = (s = "") => { try { return decodeURIComponent(s); } catch { return s; } };
  return { owner: m[1]!, repo: m[2]!, ref: decode(m[3]) || "HEAD", folder: decode(m[4]).replace(/\/+$/, "").replace(/(^|\/)world\.yaml$/, "") };
}

/** Reads an archive as it comes, so that only the files that are wanted stay in memory. */
class Reader {
  private parts: Buffer[] = [];
  private length = 0;
  private total = 0;
  constructor(private readonly from: AsyncIterator<Uint8Array>, private readonly max: number) {}

  /** The next bytes, or fewer at the end. Without `keep`, they are only passed over. */
  async take(size: number, keep = true): Promise<Buffer> {
    const taken: Buffer[] = [];
    let missing = size;
    while (missing > 0) {
      if (!this.length) {
        const { done, value } = await this.from.next();
        if (done) break;
        if ((this.total += value.length) > this.max) throw new LoreError("This repo is too large.");
        this.parts.push(Buffer.from(value.buffer, value.byteOffset, value.length));
        this.length += value.length;
        if (!value.length) { this.parts.pop(); continue; }
      }
      const part = this.parts[0]!, used = part.subarray(0, missing);
      if (keep) taken.push(used);
      missing -= used.length;
      this.length -= used.length;
      if (used.length < part.length) this.parts[0] = part.subarray(used.length); else this.parts.shift();
    }
    if (missing && missing < size) throw new LoreError(DAMAGED);
    if (missing && !keep) throw new LoreError(DAMAGED);
    return Buffer.concat(taken);
  }
}
const DAMAGED = "The files of this repo arrived damaged. Try again.";

/** The files of a tar archive that are wanted. Links and the rest are left out. */
async function readTar(tar: AsyncIterator<Uint8Array>, max: number, isWanted: (path: string) => boolean): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>(), reader = new Reader(tar, max);
  let longPath: string | undefined, kept = 0;
  for (;;) {
    const head = await reader.take(512);
    if (!head.length || head[0] === 0) { await tar.return?.(); return files; }
    const text = (from: number, length: number) => { const part = head.subarray(from, from + length), end = part.indexOf(0); return part.subarray(0, end < 0 ? length : end).toString("utf8"); };
    const size = parseInt(text(124, 12), 8), type = text(156, 1) || "0", prefix = text(345, 155), path = longPath ?? (prefix ? `${prefix}/` : "") + text(0, 100);
    if (!Number.isInteger(size) || size < 0) throw new LoreError(DAMAGED);
    const isKept = type === "x" || (type === "0" && isWanted(path));
    if (isKept && (kept += size) > MAX_CONTENT) throw new LoreError("This repo is too large.");
    const content = size ? await reader.take(size, isKept) : Buffer.alloc(0);
    if (isKept && content.length < size) throw new LoreError(DAMAGED);
    if (size % 512) await reader.take(512 - (size % 512), false);
    if (type === "x") {
      // Lines "<length> <key>=<value>", counted in bytes.
      for (let i = 0; i < content.length;) {
        const length = parseInt(content.subarray(i, i + 12).toString("latin1"), 10);
        if (!(length > 0)) break;
        const pair = /^\d+ path=([\s\S]*)\n$/.exec(content.subarray(i, i + length).toString("utf8"));
        if (pair) longPath = pair[1];
        i += length;
      }
    } else if (type !== "g") {
      if (isKept) files.set(path, content);
      longPath = undefined;
    }
  }
}

/** The files of a repo, by path. With `folder`, only what is in it: a repo with many photos can then be larger. */
async function fetchFiles({ owner, repo, ref }: Link, base: string, folder: string | undefined): Promise<Map<string, Buffer>> {
  let res: Response;
  try { res = await fetch(`${base}/${owner}/${repo}/tar.gz/${encodeURIComponent(ref)}`, { signal: AbortSignal.timeout(folder === undefined ? 120_000 : 1_200_000) }); }
  catch { throw new LoreError("GitHub cannot be reached. Check your connection."); }
  if (res.status === 404) { await res.body?.cancel(); throw new NotPublicError("GitHub has no public repo at this address."); }
  if (!res.ok || !res.body) throw new LoreError(`GitHub answered with error ${res.status}. Try again later.`);
  // The archive has everything in one folder, named after the repo.
  const inside = (path: string) => path.slice(path.indexOf("/") + 1), unzipped = res.body.pipeThrough(new DecompressionStream("gzip")) as unknown as AsyncIterable<Uint8Array>;
  try {
    const files = await readTar(unzipped[Symbol.asyncIterator](), folder === undefined ? MAX_CONTENT : MAX_REPO, (path) => !folder || inside(path).startsWith(`${folder}/`));
    return new Map([...files].map(([path, content]) => [inside(path), content]));
  } catch (e) { throw e instanceof LoreError ? e : new LoreError(DAMAGED); }
}

/** What to get in a repo. `base` is where archives come from. */
export interface DownloadOptions { folder?: string; into?: string; base?: string; /** Never makes a world. */ onlyImages?: boolean }

/** Without `folder`, gives the list of what is in the repo when it has several worlds, or images with a character. */
export async function downloadWorld(link: unknown, { folder, into = defaultFolder(), base = ARCHIVES, onlyImages = false }: DownloadOptions = {}): Promise<Downloaded> {
  const from = parseLink(link), files = await fetchFiles(from, base, folder);
  const asked = folder ?? from.folder;
  const worlds = [...files.keys()].filter((p) => basename(p) === "world.yaml").map((p) => (dirname(p) === "." ? "" : dirname(p)))
    .filter((dir) => [...files.keys()].some((p) => p.startsWith(`${dir && `${dir}/`}world/`) && p.endsWith(".md")))
    .filter((dir) => (folder === undefined ? asked === "" || dir === asked || dir.startsWith(`${asked}/`) : dir === folder))
    .map((dir) => ({ folder: dir, name: nameIn(files.get(dir ? `${dir}/world.yaml` : "world.yaml")!.toString("utf8"), basename(dir) || from.repo) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const images = folder !== undefined ? [] : imagesIn([...files].filter(([path]) => !asked || path === asked || path.startsWith(`${asked}/`)));
  if (images.length || onlyImages) return { worlds, images };
  if (!worlds.length) throw new LoreError("There is no world in this repo, and no image with a character. A world has a file world.yaml and a folder world, as Lore Builder publishes them.");
  if (worlds.length > 1) return { worlds };

  const [world] = worlds, start = world!.folder && `${world!.folder}/`;
  const inside = [...files].flatMap(([path, content]) => (path.startsWith(start) ? [[path.slice(start.length), content] as const] : []));
  return { root: writeWorld(world!.name, inside, into) };
}
