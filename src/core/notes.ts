/**
 * The private notes of a card, for its author only. They are in notes/, next to world/, at the same path as their card.
 * What is shared, exported or sent to an AI is made from the cards, so notes stay out of it without having to be taken out.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import type { Problem } from "./lint.js";
import { hash, type Universe, writeAtomic } from "./universe.js";

/** Added to the name of a card in the trash can, for its notes. */
const IN_TRASH = ".notes";

const clean = (text: string) => text.replace(/\r\n?/g, "\n").trim();

export function readNotes(universe: Universe, rel: string): string {
  const path = universe.notesOf(rel);
  return existsSync(path) ? clean(readFileSync(path, "utf8")) : "";
}

/** The version of a card and of its notes, to see whether someone changed them since. Without notes, it is the one of its file. */
export function versionOf(universe: Universe, rel: string, text = universe.read(rel)): string {
  const notes = readNotes(universe, rel);
  return hash(notes ? `${text}\0${notes}` : text);
}

export function saveNotes(universe: Universe, rel: string, text: string) {
  const path = universe.notesOf(rel), notes = clean(text);
  if (notes) return writeAtomic(path, `${notes}\n`);
  rmSync(path, { force: true });
  tidy(universe, dirname(path));
}

/** Removes the folders of notes/ that are now empty, and notes/ itself. */
function tidy(universe: Universe, dir: string) {
  while (`${dir}${sep}`.startsWith(`${universe.notes}${sep}`) && existsSync(dir) && !readdirSync(dir).length) {
    rmdirSync(dir);
    dir = dirname(dir);
  }
}

function move(universe: Universe, from: string, to: string) {
  if (!existsSync(from)) return;
  mkdirSync(dirname(to), { recursive: true });
  renameSync(from, to);
  tidy(universe, dirname(from));
}

/** The notes of the cards that moved follow them. */
export function followNotes(universe: Universe, moved: Record<string, string>) {
  for (const [from, to] of Object.entries(moved)) move(universe, universe.notesOf(from), universe.notesOf(to));
}

/** `trashed` is where the card is in the trash can. */
export const trashNotes = (universe: Universe, rel: string, trashed: string) => move(universe, universe.notesOf(rel), trashed + IN_TRASH);
export const restoreNotes = (universe: Universe, trashed: string, rel: string) => move(universe, trashed + IN_TRASH, universe.notesOf(rel));
export const hasNotesInTrash = (trashed: string) => existsSync(trashed + IN_TRASH);

/** The notes, as paths of cards. The card may be gone, if its file was moved or removed by hand. */
export function notesPaths(universe: Universe): string[] {
  if (!existsSync(universe.notes)) return [];
  return readdirSync(universe.notes, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith(".md"))
    .map((f) => join(f.parentPath, f.name).slice(universe.notes.length + 1).replaceAll("\\", "/")).sort();
}

/** Notes that no card shows any more. */
export const lostNotes = (universe: Universe): Problem[] => notesPaths(universe).filter((p) => !existsSync(universe.file(p)))
  .map((p) => ({ level: "warning", message: `notes/${p} has private notes, but their card is not there any more. Put the card back, or move or remove this file in the folder of the world` }));
