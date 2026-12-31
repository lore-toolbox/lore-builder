/**
 * Deleting a world, in a way that can be undone. Its files are moved to "Deleted worlds", next to its folder,
 * and only erased when asked from the trash can. Any other file found in its folder stays there.
 */
import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { stamp } from "./backup.js";
import { LoreError } from "./card.js";
import { Universe } from "./universe.js";
import { type DeletedWorld, type DemoCopy, openDemo, type RecentWorlds } from "./worlds.js";

export const DELETED_FOLDER = "Deleted worlds";
/** All that this tool writes in the folder of a world. The settings go last: a folder with them is a complete world. */
const PARTS = ["world", "notes", "card-images", "bots", "page", "dist/lorebook.json", "dist/ids.json", "dist/sync.json", "dist/sillytavern", ".trash", ".backup", ".history", ".restoring", "world.yaml"];

const partsIn = (root: string) => PARTS.filter((p) => existsSync(join(root, p)));

function removeIfEmpty(folder: string) {
  try { if (!readdirSync(folder).length) rmdirSync(folder); }
  catch { /* missing, or in use: it does no harm */ }
}

/** Moves the files of a world to another folder, all of them or none. */
function moveWorld(from: string, to: string) {
  const moved: string[] = [];
  const move = (part: string, a: string, b: string) => {
    mkdirSync(dirname(join(b, part)), { recursive: true });
    renameSync(join(a, part), join(b, part));
  };
  const tidy = (root: string) => { removeIfEmpty(join(root, "dist")); removeIfEmpty(root); };
  try {
    for (const part of partsIn(from)) { move(part, from, to); moved.push(part); }
  } catch (e) {
    for (const part of moved.reverse()) move(part, to, from);
    tidy(to);
    throw new LoreError(`Nothing was changed: the files in ${from} cannot be moved. Close the programs that use them and try again. (${(e as Error).message})`);
  }
  tidy(from);
}

function freeFolder(path: string, isFree = (p: string) => !existsSync(p)): string {
  let free = path;
  for (let n = 2; !isFree(free); n++) free = `${path} ${n}`;
  return free;
}

const sameName = (a: unknown, b: string) => typeof a === "string" && a.trim().normalize() === b.trim().normalize();

/** Deletes a world. The name is the one that was shown. `leftovers` tells that its folder is still there, with other files. */
export function deleteWorld(universe: Universe, name: unknown, recent: RecentWorlds): { folder: string; leftovers: boolean } {
  if (!sameName(name, universe.name)) throw new LoreError(`This world is now called ${universe.name}. Reload the page before you delete it.`);
  const { root } = universe, above = dirname(root);
  const folder = freeFolder(join(above, DELETED_FOLDER, `${basename(root) || "world"} ${stamp()}`));
  recent.addDeleted({ folder, from: root }); // first: an entry without its folder is ignored
  try { moveWorld(root, folder); }
  catch (e) { removeIfEmpty(join(above, DELETED_FOLDER)); throw e; }
  return { folder, leftovers: existsSync(root) };
}

/** A fresh copy of the demo world. The former one goes to the trash can. */
export function renewDemo(recent: RecentWorlds, folder?: string, source?: string, name?: string): DemoCopy {
  const copy = openDemo(folder, source, name), former = new Universe(copy.root);
  if (!copy.isOld) return copy;
  deleteWorld(former, former.name, recent);
  return openDemo(folder, source, name);
}

/** A deleted world, as the trash can shows it. */
export interface TrashedWorld extends DeletedWorld { name: string; /** In milliseconds. */ removedAt: number }

/** The deleted worlds, latest first. */
export const listDeleted = (recent: RecentWorlds): TrashedWorld[] =>
  recent.deleted().map((d) => ({ ...d, name: new Universe(d.folder).name, removedAt: statSync(d.folder).mtimeMs }));

function findDeleted(folder: unknown, recent: RecentWorlds): DeletedWorld {
  const deleted = recent.deleted().find((d) => d.folder === folder);
  if (!deleted) throw new LoreError("This deleted world is no longer there.");
  return deleted;
}

/** Erases a deleted world for good. Only the files of the tool, and never a world that is not in the trash can. */
export function eraseWorld(folder: unknown, recent: RecentWorlds) {
  const deleted = findDeleted(folder, recent), above = dirname(deleted.folder);
  if (basename(above) !== DELETED_FOLDER) throw new LoreError("This world is not in the folder of the deleted ones.");
  // The settings go last: until then, the world is still in the list.
  for (const part of partsIn(deleted.folder)) rmSync(join(deleted.folder, part), { recursive: true, force: true });
  removeIfEmpty(join(deleted.folder, "dist"));
  removeIfEmpty(deleted.folder);
  removeIfEmpty(above);
}

/** Puts a deleted world back in its folder, or in a new one next to it if that one now has another world. Returns its folder. */
export function restoreWorld(folder: unknown, recent: RecentWorlds): string {
  const deleted = findDeleted(folder, recent);
  const target = freeFolder(deleted.from, (p) => !partsIn(p).length);
  moveWorld(deleted.folder, target);
  removeIfEmpty(dirname(deleted.folder));
  return target;
}
