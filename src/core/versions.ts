/**
 * The earlier versions of the cards and the bots of a world, without git: see history.ts for what one does with them. Each one is a file in
 * .history/, next to world/, so it is never exported, published nor put in a duplicate. The text that a save replaces goes there,
 * named after the time when it was written.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";

export type Kind = "world" | "bots";

const MOST = 50, ALWAYS_KEPT = 10;
/** Added to the name of a card or of a bot in the trash can, for its history. */
const IN_TRASH = ".history";
export const NAME = /^(\d+)\.old$/;

export const versionsFolder = (root: string, kind: Kind, rel: string) => join(root, ".history", kind, rel);
/** From the oldest to the newest. */
export const timesIn = (folder: string) => (existsSync(folder) ? readdirSync(folder).flatMap((f) => { const m = NAME.exec(f); return m ? [Number(m[1])] : []; }).sort((a, b) => a - b) : []);
const withoutId = (text: string) => text.replace(/^---\r?\n[\s\S]*?\n---/, (header) => header.replace(/^id:.*\r?\n/m, ""));

/** Keeps the text of a file that is about to be replaced. An id that comes from JanitorAI is not a new version. */
export function keepVersion(root: string, kind: Kind, rel: string, next: string) {
  const path = join(root, kind, rel);
  // A world that is still being made has no past.
  if (basename(root).endsWith(".partial") || !existsSync(path) || withoutId(readFileSync(path, "utf8")) === withoutId(next)) return;
  const folder = versionsFolder(root, kind, rel), times = timesIn(folder);
  const at = Math.max(Math.floor(statSync(path).mtimeMs), (times.at(-1) ?? 0) + 1), to = join(folder, `${at}.old`);
  mkdirSync(folder, { recursive: true });
  copyFileSync(path, `${to}.tmp`);
  renameSync(`${to}.tmp`, to);
  times.push(at);
  // Too many: the ones that were replaced the soonest go first, and the latest ones stay in any case.
  while (times.length > MOST) {
    let least = 0;
    for (let i = 1; i < times.length - ALWAYS_KEPT; i++) if (times[i + 1]! - times[i]! < times[least + 1]! - times[least]!) least = i;
    rmSync(join(folder, `${times.splice(least, 1)[0]}.old`), { force: true });
  }
}

function move(from: string, to: string) {
  if (!existsSync(from)) return;
  mkdirSync(dirname(to), { recursive: true });
  // Something can be there already, from a card whose file was moved by hand.
  if (existsSync(to)) { cpSync(from, to, { recursive: true }); rmSync(from, { recursive: true }); }
  else renameSync(from, to);
}
/** The history of the cards that moved follows them. */
export function followHistory(root: string, moved: Record<string, string>) {
  for (const [from, to] of Object.entries(moved)) move(versionsFolder(root, "world", from), versionsFolder(root, "world", to));
}
/** `trashed` is where the file is in the trash can: emptying it erases the history too. */
export const trashHistory = (root: string, kind: Kind, rel: string, trashed: string) => move(versionsFolder(root, kind, rel), trashed + IN_TRASH);
export const restoreHistory = (root: string, kind: Kind, trashed: string, rel: string) => move(trashed + IN_TRASH, versionsFolder(root, kind, rel));
