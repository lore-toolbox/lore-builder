/**
 * The source of a world in the repo of a library: all its files, in a folder "source" next to its bots. A bot is to play, and the source
 * is to have the whole world back in this tool. It only goes to the repo: each time, it takes the place of the one that is there.
 */
import { createHash } from "node:crypto";
import { compare } from "./card.js";
import type { RepoFiles } from "./library-layout.js";
import { isWorldFile } from "./world-files.js";

export const SOURCE = "source";

/** By path in the source, with the id of the content. */
export type SourceFiles = Map<string, { id: string; size: number }>;
/** `world` is the id of the world, and `folder` its folder in the library. */
export interface SourceInRepo { folder: string; world: string; name: string; files: SourceFiles; /** Changes with any of its files. */ id: string }

export const idOfSource = (files: ReadonlyMap<string, { id: string }>) =>
  createHash("sha256").update(JSON.stringify([...files].map(([path, { id }]) => [path, id] as const).sort(([a], [b]) => compare(a, b)))).digest("hex").slice(0, 32);
export const sizeOfSource = (files: SourceFiles) => [...files.values()].reduce((n, f) => n + f.size, 0);

/** The files of a world in a folder of a repo. What someone else put there is not of the world. */
export function filesIn(files: RepoFiles, folder: string): SourceFiles {
  const start = folder && `${folder}/`;
  return new Map([...files].flatMap(([path, file]) => (path.startsWith(start) && isWorldFile(path.slice(start.length)) ? [[path.slice(start.length), file] as const] : [])));
}

/** The folders of a repo that have a source. */
export const foldersWithSource = (files: RepoFiles) => [...files.keys()].flatMap((path) => (path.endsWith(`/${SOURCE}/world.yaml`) ? [path.slice(0, -`/${SOURCE}/world.yaml`.length)] : [])).sort(compare);
