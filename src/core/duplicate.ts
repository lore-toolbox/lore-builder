/** A second world made from another one, to try things in it. Nothing ties it to the first one, so it can never take its place. */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import { isMap, parseDocument } from "yaml";
import { cardImagesOf } from "./card-images.js";
import { LoreError, parseCard } from "./card.js";
import { Universe, writeAtomic } from "./universe.js";
import { checkFolder } from "./worlds.js";

/** The folder as the disk knows it, even if its end is not there yet. */
function realPath(path: string): string {
  if (existsSync(path)) return realpathSync(path);
  return dirname(path) === path ? path : join(realPath(dirname(path)), basename(path));
}
const isInside = (path: string, folder: string) => { const way = relative(realPath(folder), realPath(path)); return way === "" || (way.split(/[\\/]/)[0] !== ".." && !isAbsolute(way)); };

/**
 * A link to a file, or to a folder, becomes a real one: otherwise, a change in the copy would also change the original.
 * cpSync only does so for the first folder.
 */
function copyAll(from: string, to: string, above: string[] = []) {
  if (!statSync(from).isDirectory()) return copyFileSync(from, to);
  const real = realpathSync(from);
  if (above.includes(real)) throw new LoreError(`${from} is a link to a folder that contains it, so it cannot be copied.`);
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) copyAll(join(from, name), join(to, name), [...above, real]);
}

/** The settings of the copy. `share_id` would make its bots new versions of the original ones in the library. */
function settingsFor(text: string, name: string): string {
  const doc = parseDocument(text);
  if (doc.contents !== null && !isMap(doc.contents)) throw new LoreError("world.yaml has no settings.");
  if (!doc.contents) doc.contents = doc.createNode({}) as never;
  doc.delete("share_id");
  doc.set("name", name);
  return doc.toString({ lineWidth: 0 });
}

/** Without the ids of JanitorAI: with them, the copy could go there over the original lorebook. */
function withoutIds(universe: Universe) {
  for (const rel of universe.paths()) {
    const text = universe.read(rel);
    try {
      const card = parseCard(rel, text);
      if (!("id" in card.meta)) continue;
      delete card.meta.id;
      universe.save(card);
    } catch (e) {
      if (!(e instanceof LoreError)) throw e;
      // A card that cannot be read is copied as it is, for its owner to repair, but not with its id.
      writeAtomic(universe.file(rel), text.replace(/^---\r?\n[\s\S]*?\n---/, (header) => header.replace(/^id:.*\r?\n/m, "")));
    }
  }
}

/**
 * Copies a world into `folder`, which must be new or empty: its cards with their images, private notes, bots and page. Not its trash can,
 * its backups, nor what was exchanged with JanitorAI. The original is only read.
 */
export function duplicateWorld(original: Universe, name: unknown, folder: unknown): Universe {
  const called = String(name ?? "").trim(), copy = new Universe(checkFolder(folder));
  if (!called) throw new LoreError("Give the copy a name.");
  if (called.toLowerCase() === original.name.trim().toLowerCase()) throw new LoreError("Give the copy another name than the original, to tell them apart.");
  if (isInside(copy.root, original.root)) throw new LoreError("The copy cannot be inside the original. Choose another folder.");
  const isThere = existsSync(copy.root);
  if (isThere && (!statSync(copy.root).isDirectory() || readdirSync(copy.root).length)) throw new LoreError(`${copy.root} already exists and is not empty. Choose another name, or add a new folder at the end.`);
  original.config(); // refuses settings that cannot be read
  const settings = settingsFor(readFileSync(original.settings, "utf8"), called), partial = `${copy.root}.partial`;
  if (existsSync(partial)) throw new LoreError(`${partial} is in the way, maybe from a copy that was interrupted. Delete it, or choose another name.`);
  try {
    mkdirSync(partial, { recursive: true });
    for (const from of [original.world, original.notes, cardImagesOf(original), original.bots, join(original.root, "page")]) {
      if (existsSync(from)) copyAll(from, join(partial, basename(from)));
    }
    const made = new Universe(partial);
    mkdirSync(made.world, { recursive: true });
    withoutIds(made);
    writeAtomic(made.settings, settings);
    if (isThere) rmdirSync(copy.root); // it is empty
    renameSync(partial, copy.root); // last: an interrupted copy never looks complete
  } catch (e) { rmSync(partial, { recursive: true, force: true }); throw e; }
  return copy;
}
