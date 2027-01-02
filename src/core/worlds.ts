/** Creating, finding and opening worlds. A folder is a world when it has a world.yaml. */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, parseDocument, stringify } from "yaml";
import { botFiles } from "./bots.js";
import { cardImagesOf } from "./card-images.js";
import { LoreError } from "./card.js";
import { createWorldCard } from "./edit.js";
import { styleIn } from "./image-prompt.js";
import { languageIn } from "./languages.js";
import { defaultFolder, settingsFolder } from "./settings-folder.js";
import { hash, Universe, writeAtomic } from "./universe.js";
import { LAYOUT } from "./upgrade.js";
import { folderName } from "./names.js";
import { isWorldFile } from "./world-files.js";

export interface WorldInfo {
  root: string;
  name: string;
  /** When a card or a setting last changed, in milliseconds. */
  lastEdited: number;
}

export interface DeletedWorld {
  /** Where its files are now. */
  folder: string;
  /** Its folder before. */
  from: string;
}

/** Without `maxTokens`, the world follows the limit of the tool. */
export interface Settings { name: string; maxTokens: number | null; genericKeys: string[]; /** Empty: AI follows the language of the card. */ language?: string }

const worldFile = (name: string) => `${stringify({ name }).trimEnd()}
# Words too common in this world to be used as a key or an exclusion
generic_keys: []
`;
const layout = `# How the cards are stored, used by the tool
layout: ${LAYOUT}
`;

export function checkFolder(path: unknown): string {
  if (typeof path !== "string" || !isAbsolute(path.trim())) throw new LoreError("Give the full path of a folder.");
  return path.trim();
}

/** Creates a world in `folder`, which must be new or empty, with its settings and its world card. */
export function createWorld(name: string, folder: string): Universe {
  name = String(name ?? "").trim();
  if (!name) throw new LoreError("Give the world a name.");
  const universe = new Universe(checkFolder(folder));
  if (existsSync(universe.root) && (!statSync(universe.root).isDirectory() || readdirSync(universe.root).length)) {
    throw new LoreError(`${universe.root} already exists and is not empty. Choose another name, or add a new folder at the end.`);
  }
  mkdirSync(universe.world, { recursive: true });
  createWorldCard(universe, name);
  writeAtomic(universe.settings, worldFile(name) + layout); // last: the folder is a world once it is complete
  return universe;
}

const hasCards = (path: string) => new Universe(path).paths().length > 0;

export type Opened = { root: string } | { needsWorldFile: true; suggestedName: string };

/** Opens a world. A folder with cards but no world.yaml gets one when `newName` is given. */
export function openWorld(path: string, newName?: string): Opened {
  const universe = new Universe(checkFolder(path));
  if (!existsSync(universe.root)) throw new LoreError(`Folder not found: ${universe.root}`);
  if (universe.exists()) return { root: universe.root };
  if (!hasCards(universe.root)) throw new LoreError(`${universe.root} is not a world: it has no world.yaml.`);
  if (!newName?.trim()) {
    return { needsWorldFile: true, suggestedName: universe.load().cards.find((c) => c.isWorld)?.name ?? universe.name };
  }
  writeAtomic(universe.settings, worldFile(newName.trim())); // without a layout: the cards may have the former one
  return { root: universe.root };
}

/** The demo world that comes with the tool. */
export const DEMO = fileURLToPath(new URL("../../demo", import.meta.url));

/** The demo worlds. The first one is the usual one. `demo_name` in the world.yaml of the others tells their copies from its own. */
export const DEMOS = [
  { id: "saltmere", name: "Saltmere", about: "a foggy island town with a stubborn lighthouse keeper", root: DEMO },
  { id: "brackenhold", name: "Brackenhold", about: "a fantasy town that keeps its dragon asleep", root: fileURLToPath(new URL("../../demos/brackenhold", import.meta.url)) },
];
/** Brackenhold with levels in the story of Sella, see levels.ts. Its folder has what is different. */
export const LEVELS_DEMO = { id: "brackenhold-levels", name: "Brackenhold with levels", about: "a try: Sella has a secret, and gets lost, but only with a friend", root: fileURLToPath(new URL("../../demos/brackenhold-levels", import.meta.url)) };
export function openLevelsDemo(folder?: string, open: (folder: string | undefined, source: string, name: string) => DemoCopy = openDemo): DemoCopy {
  const both = mkdtempSync(join(tmpdir(), "lore-demo-"));
  try {
    for (const from of [demoNamed("brackenhold").root, LEVELS_DEMO.root]) cpSync(from, both, { recursive: true });
    return open(folder, both, LEVELS_DEMO.name);
  } finally { rmSync(both, { recursive: true, force: true }); }
}

export function demoNamed(id: unknown = DEMOS[0]!.id) {
  const found = DEMOS.find((d) => d.id === id);
  if (!found) throw new LoreError("There is no demo world of this name.");
  return found;
}

/** What a world contains, as one value. Exporting adds a share_id: that is not an edit, and neither is the number of the demo. */
function contentOf(universe: Universe): string {
  const { demo: _, share_id: __, demo_version: ___, ...settings } = (parse(readFileSync(universe.settings, "utf8")) ?? {}) as Record<string, unknown>;
  const files = [universe.world, universe.notes, cardImagesOf(universe), universe.bots, join(universe.root, "page")].flatMap((dir) => !existsSync(dir) ? [] :
    readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)));
  return hash(JSON.stringify([settings, files.map((f) => [relative(universe.root, f).replaceAll("\\", "/"), hash(readFileSync(f))]).sort()]));
}

/** The chat that goes with Saltmere, to try Learn from a chat. Undefined in any other world. */
export function exampleChat(universe: Universe, folder = join(DEMO, "chats")): { name: string; path: string } | undefined {
  if (!existsSync(folder)) return undefined;
  if (relative(DEMO, universe.root)) {
    try { const { demo, demo_name } = parse(readFileSync(universe.settings, "utf8")) ?? {}; if (!demo || demo_name) return undefined; }
    catch { return undefined; }
  }
  const name = readdirSync(folder).filter((f) => f.endsWith(".jsonl")).sort()[0];
  return name === undefined ? undefined : { name, path: join(folder, name) };
}

/** `isOld`: the demo has changed since this copy. `isEdited`: so has the copy, or nothing tells. */
export interface DemoCopy { root: string; isOld: boolean; isEdited: boolean }

/** Copies the demo world into `folder`, so that the original stays intact. A copy made before is kept as it is. `source` is the folder of the original. */
export function openDemo(folder = defaultFolder(), source = DEMO, name = DEMOS[0]!.name): DemoCopy {
  const original = new Universe(source);
  if (!original.exists()) throw new LoreError("The demo world is missing from this copy of Lore Builder.");
  const latest = contentOf(original);
  let copy = new Universe(join(folder, `${name} demo`));
  for (let n = 2; existsSync(copy.root) && !copy.exists(); n++) copy = new Universe(join(folder, `${name} demo ${n}`));
  if (copy.exists()) {
    let from: unknown, now = "";
    try {
      const doc = parseDocument(readFileSync(copy.settings, "utf8"));
      now = contentOf(copy);
      from = doc.get("demo");
      // A copy from a version that did not write it yet. It is what tells that the example chat goes with this world.
      if (!from && !doc.errors.length) {
        doc.set("demo", from = now === latest ? latest : "unknown");
        writeAtomic(copy.settings, doc.toString({ lineWidth: 0 }));
      }
    }
    catch { /* damaged: for its owner to see */ }
    return { root: copy.root, isOld: from !== latest && now !== latest, isEdited: from !== now };
  }
  const partial = `${copy.root}.partial`;
  rmSync(partial, { recursive: true, force: true });
  cpSync(original.world, join(partial, "world"), { recursive: true });
  if (existsSync(original.notes)) cpSync(original.notes, join(partial, "notes"), { recursive: true });
  if (existsSync(cardImagesOf(original))) cpSync(cardImagesOf(original), join(partial, "card-images"), { recursive: true });
  if (existsSync(original.bots)) cpSync(original.bots, join(partial, "bots"), { recursive: true });
  if (existsSync(join(source, "page"))) cpSync(join(source, "page"), join(partial, "page"), { recursive: true });
  writeFileSync(join(partial, "world.yaml"), `${readFileSync(original.settings, "utf8").trimEnd()}\n# Which demo this is a copy of, used by the tool\ndemo: "${latest}"\n`);
  renameSync(partial, copy.root); // last: an interrupted copy never looks complete
  return { root: copy.root, isOld: false, isEdited: false };
}

/** Changes world.yaml, keeping its comments and any other field. */
export function saveSettings(universe: Universe, { name, maxTokens, genericKeys, language }: Settings) {
  if (typeof name !== "string" || !name.trim()) throw new LoreError("Give the world a name.");
  if (maxTokens !== null && (!Number.isInteger(maxTokens) || maxTokens < 1)) throw new LoreError("The token limit must be a whole number above 0.");
  if (!Array.isArray(genericKeys) || genericKeys.some((k) => typeof k !== "string")) throw new LoreError("Invalid generic keys.");
  if (language && !languageIn(language)) throw new LoreError("Give the language by its name only, such as French.");
  universe.config(); // refuses to touch an unreadable file
  const doc = parseDocument(readFileSync(universe.settings, "utf8"));
  if (!doc.contents) doc.contents = doc.createNode({}) as never;
  doc.set("name", name.trim());
  if (maxTokens === null) doc.delete("max_tokens");
  else doc.set("max_tokens", maxTokens);
  if (language) doc.set("language", languageIn(language));
  else if (language !== undefined) doc.delete("language");
  doc.set("generic_keys", doc.createNode(genericKeys, { flow: true }));
  writeAtomic(universe.settings, doc.toString({ lineWidth: 0 }));
}

/** Remembers the style of the images of a world. An empty one is forgotten. */
export function saveImageStyle(universe: Universe, style: unknown) {
  const next = styleIn(style);
  if (next === (universe.config().imageStyle ?? "")) return;
  const doc = parseDocument(readFileSync(universe.settings, "utf8"));
  if (!doc.contents) doc.contents = doc.createNode({}) as never;
  if (next) doc.set("image_style", next); else doc.delete("image_style");
  writeAtomic(universe.settings, doc.toString({ lineWidth: 0 }));
}

export function worldInfo(root: string): WorldInfo {
  const universe = new Universe(root);
  const files = [universe.settings, ...universe.paths().map((p) => universe.file(p)), ...botFiles(universe).map((f) => join(universe.bots, f))];
  return { root: universe.root, name: universe.name, lastEdited: Math.max(...files.map((f) => statSync(f).mtimeMs)) };
}

export interface FolderList {
  path: string;
  /** null at the top. On Windows, "" lists the drives. */
  parent: string | null;
  folders: { name: string; path: string; kind: "world" | "cards" | "folder" }[];
}

const isFolder = (path: string) => { try { return statSync(path).isDirectory(); } catch { return false; } };

/** Lists the folders inside a folder, for the folder picker of the page. */
export function listFolder(path?: string, without: (path: string) => boolean = () => false): FolderList {
  if (path === "" && process.platform === "win32") {
    const drives = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((d) => `${d}:\\`).filter((d) => existsSync(d));
    return { path: "", parent: null, folders: drives.map((d) => ({ name: d, path: d, kind: "folder" })) };
  }
  let dir = path ? checkFolder(path) : homedir();
  while (!isFolder(dir) && dirname(dir) !== dir) dir = dirname(dir); // e.g. the default folder, before its first world
  let names: string[];
  try { names = readdirSync(dir); }
  catch { throw new LoreError(`${dir} cannot be read.`); }
  const folders = names.filter((n) => !n.startsWith(".") && !without(join(dir, n)) && isFolder(join(dir, n)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }))
    .map((name) => {
      const full = join(dir, name);
      const kind = new Universe(full).exists() ? "world" as const
        : isFolder(join(full, "world")) && hasCards(full) ? "cards" as const : "folder" as const;
      return { name, path: full, kind };
    });
  const up = dirname(dir);
  return { path: dir, parent: up !== dir ? up : process.platform === "win32" ? "" : null, folders };
}

/** How many are shown as recent, and how many are remembered: the page My worlds has them all. */
const MAX_RECENT = 10, MAX_KNOWN = 500;

/** The worlds opened lately and the deleted ones, kept in a small file in the user's home folder. */
export class RecentWorlds {
  constructor(private readonly file = join(settingsFolder(), "recent.json")) {}

  private read(): { recent: string[]; deleted: DeletedWorld[] } {
    let data: any;
    try { data = JSON.parse(readFileSync(this.file, "utf8")); }
    catch { /* missing or damaged: start again */ }
    const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
    return {
      recent: list(data?.recent).filter((p) => typeof p === "string"),
      deleted: list(data?.deleted).filter((d) => typeof d?.folder === "string" && typeof d.from === "string"),
    };
  }

  private write(data: { recent: string[]; deleted: DeletedWorld[] }) {
    writeAtomic(this.file, JSON.stringify(data, null, 2) + "\n");
  }

  addDeleted(world: DeletedWorld) {
    this.write({ recent: this.read().recent, deleted: [world, ...this.deleted()] });
  }

  /** Latest first. Those that were restored or erased are left out. */
  deleted(): DeletedWorld[] {
    return this.read().deleted.filter((d) => new Universe(d.folder).exists());
  }

  add(root: string) {
    const { recent, deleted } = this.read();
    this.write({ recent: [root, ...recent.filter((p) => p !== root)].slice(0, MAX_KNOWN), deleted });
  }

  /** The folders of all the worlds that were opened, also those that are gone. Latest first. */
  all(): string[] { return this.read().recent; }

  /** The last ones, latest first. Worlds that were moved or deleted are left out. */
  list(): WorldInfo[] {
    return this.read().recent.flatMap((p) => {
      try { return new Universe(p).exists() ? [worldInfo(p)] : []; }
      catch { return []; }
    }).slice(0, MAX_RECENT);
  }
}

/** The name in a world.yaml that nobody has checked yet. */
export function nameIn(settings: string, otherwise: string): string {
  try { const name = parse(settings, { maxAliasCount: 0 })?.name; return typeof name === "string" && name.trim() ? name.trim() : otherwise; }
  catch { return otherwise; }
}

/** Writes the files of a world in a new folder, named after it. Any other file is left out. Returns the folder. */
export function writeWorld(worldName: string, files: Iterable<readonly [path: string, content: Buffer | string]>, into: string, then = (_: Universe) => {}): string {
  const name = folderName(worldName).slice(0, 100).trim() || "World";
  let root = join(into, name);
  for (let n = 2; existsSync(root) && readdirSync(root).length; n++) root = join(into, `${name} ${n}`);
  const partial = `${root}.partial`;
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial, { recursive: true });
  for (const [path, content] of files) if (isWorldFile(path)) writeAtomic(join(partial, ...path.split("/")), content);
  then(new Universe(partial));
  if (existsSync(root)) rmSync(root, { recursive: true }); // empty
  renameSync(partial, root); // last: an interrupted copy never looks complete
  return new Universe(root).root;
}
