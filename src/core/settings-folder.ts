/** Where the tool keeps its own files, away from the worlds and from its program: an update must not lose them. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { LoreError } from "./card.js";
import { TEMPLATE } from "./config.js";

/** With --folder: the worlds, the library and the settings are all in there, away from the usual ones. */
let apart: string | undefined;
export const apartFolder = () => apart;

const usualFolder = () => join(homedir(), "world-builder");
/** Where new worlds go, and the library. */
export const defaultFolder = () => apart ?? usualFolder();
export const settingsFolder = () => join(apart ?? homedir(), ".lore-builder");

/** Uses another folder for everything, until the program stops. Called before anything is read. */
export function useFolder(path: string, create: boolean) {
  // In --folder=~/tries, the shell leaves the ~.
  const folder = resolve(path.replace(/^~(?=$|[\\/])/, () => homedir()));
  if (!path.trim()) throw new LoreError("Give a folder: --folder ~/lore-tries");
  if (existsSync(folder) ? !statSync(folder).isDirectory() : !create) throw new LoreError(`${folder} is not a folder.`);
  if (existsSync(join(folder, "world.yaml"))) throw new LoreError(`${folder} is a world. Give a folder for several worlds, such as the one that contains it, or a new one.`);
  mkdirSync(folder, { recursive: true });
  const real = (p: string) => (existsSync(p) ? realpathSync(p) : p), chosen = real(folder);
  // Its settings are in the home folder: with others, two copies would write in the same library.
  if (chosen === real(usualFolder()) || chosen === real(homedir())) throw new LoreError(`${folder} is the usual folder. Start without --folder to use it, or give another one.`);
  apart = chosen;
}

/** Before 0.3, these were directly in the home folder. */
const OLD: Record<string, string> = { ".lore-builder.json": "recent.json", ".lore-builder-ai.json": "ai.json" };

/**
 * Brings what older versions left into the folder, and never replaces what is already there.
 * `oldConfigs` are the places where config.yaml was. Returns the one that was copied.
 */
export function gatherSettings(oldConfigs: string[], home = homedir()): string | undefined {
  const folder = join(home, ".lore-builder"), config = join(folder, "config.yaml");
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    for (const [old, name] of Object.entries(OLD)) {
      if (existsSync(join(home, old)) && !existsSync(join(folder, name))) renameSync(join(home, old), join(folder, name));
    }
    // The file made at the first start, if nobody changed it, holds nothing to keep.
    if (existsSync(config) && readFileSync(config, "utf8") !== TEMPLATE) return undefined;
    const found = oldConfigs.find((path) => existsSync(path) && readFileSync(path, "utf8") !== TEMPLATE);
    if (found) copyFileSync(found, config);
    return found;
  } catch { return undefined; } // a folder one cannot write to: the default settings are enough
}
