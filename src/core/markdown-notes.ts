/**
 * Turns Markdown notes, such as a vault of Obsidian, into cards. Nothing is written before the user has seen what they would give,
 * the notes themselves are only read, and a card that is there is never replaced.
 */
import { parse } from "yaml";
import { backUp } from "./backup.js";
import { Card, LoreError, type Meta, slug, tokens } from "./card.js";
import { addMissingLists, freePath, tagOf, withTags } from "./edit.js";
import { saveNotes } from "./notes.js";
import { CHARACTERS, LOCATIONS, sectionNamed } from "./sections.js";
import { INBOX, insideOf } from "./tree.js";
import type { Universe } from "./universe.js";

export interface NoteFile { path: string; text: string }
/** `places` says where each folder goes: a section, the inbox, or SKIP. `ticks` are the notes that the user took or left out. */
export interface NotesRequest { files: NoteFile[]; places?: Record<string, string>; ticks?: Record<string, boolean> }
export const SKIP = "skip";

/** A note as a card, or a folder that has no note of its own: `isFolder`, which becomes a card without a text to hold the others. */
export interface NoteItem {
  /** Of the note, which identifies it. */
  path: string;
  name: string; keys: string[]; summary: string; text: string;
  /** What becomes private notes. */
  notes: string;
  tokens: number;
  /** The item or the card that will contain it. Missing: directly in `place`. */
  parent?: { item: string } | { card: string };
  /** The section, or the inbox. */
  place: string;
  /** Its own type, as a section, when it says so. */
  type?: string;
  isFolder: boolean;
  /** The card of the world with the same name. */
  twin?: string;
  isOn: boolean;
  /** Why it is left out, unless the user takes it. */
  why?: "twin" | "empty" | "index";
}
export interface NotesView { items: NoteItem[]; folders: { folder: string; place: string; count: number }[]; /** The files whose settings, at the top, cannot be read. */ damaged: string[] }

const MAX_NOTES = 5000;
/** A path or a name without its extension. */
const bare = (path: string) => path.replace(/\.md$/i, "");
const same = (s: string) => s.normalize("NFC").trim().toLowerCase();

/** Other names of the types, as people name their folders and tags. */
const WORDS: Record<string, string> = {
  [CHARACTERS]: "npc npcs pc pcs people person persons cast creature creatures personnage personnages pnj pnjs personen charaktere personajes",
  [LOCATIONS]: "place places settlement settlements city cities town towns region regions geography lieu lieux endroit endroits orte ort lugares",
  items: "object objects artifact artifacts artefact artefacts equipment objet objets",
  factions: "organization organizations organisation organisations group groups guild guilds groupe groupes",
  events: "evenement evenements événement événements", history: "timeline histoire", culture: "cultures religion religions",
  technology: "technologies", magic: "spell spells magie", lore: "worldbuilding",
};
const wordOf = new Map(Object.entries(WORDS).flatMap(([dir, words]) => words.split(" ").map((w) => [w, dir] as const)));
/** The section that a word stands for. "World" is rather the name of a folder with everything in it. */
function typeNamed(word: string): string | undefined {
  const w = same(word.replace(/^[\d\s._-]+(?=\p{L})/u, "")), dir = sectionNamed(w)?.dir ?? wordOf.get(w);
  return dir === "world" ? undefined : dir;
}
/** Folders that hold no card, whatever the world. */
const isAside = (folder: string) => /^(_?templates?|modèles|attachments?|assets|images|daily( notes)?|journal|archives?|excalidraw)$/i.test(folder.trim());

const MEDIA = /\.(png|jpe?g|gif|webp|svg|bmp|avif|mp[34]|webm|wav|ogg|m4a|mov|pdf|canvas|excalidraw)$/i;
/** What a link shows: its own words, or the name of the note. */
const linkText = (target: string, shown?: string) => shown?.trim() || (target.split("#")[0]!.trim() ? bare(target.split("#")[0]!.trim().split("/").at(-1)!) : target.replace(/^#+\^?/, "").trim());

/** Markdown as Obsidian has it, as a plain text for a model. What is hidden there comes apart. */
export function plainText(source: string): { text: string; hidden: string[] } {
  const hidden: string[] = [];
  const clean = (part: string) => part
    .replace(/!\[\[([^\]|\n]{1,300})(?:\|[^\]\n]{0,300})?\]\]/g, (_, target: string) => (MEDIA.test(target.split("#")[0]!.trim()) ? "" : linkText(target)))
    .replace(/!\[[^\]\n]{0,500}\]\([^)\n]{0,2000}\)/g, "")
    .replace(/\[\[([^\]|\n]{1,300})(?:\|([^\]\n]{0,300}))?\]\]/g, (_, target: string, shown?: string) => linkText(target.replace(/\\$/, ""), shown))
    .replace(/\[([^\]\n]{0,500})\]\((?:<[^>\n]*>|[^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?:\s+"[^"\n]*")?\)/g, "$1")
    .replace(/==(\S(?:[^=\n]*\S)?)==/g, "$1")
    .replace(/^((?:>[ \t]*)+)\[![\w-]+(?:\|[^\]\n]*)?\][+-]?[ \t]*(.*)$/gm, (_, quote: string, title: string) => (title ? quote + title : ""))
    .replace(/^([\p{L}\p{N}][\p{L}\p{N} _-]*)::[ \t]*/gmu, "$1: ")
    .replace(/[ \t]\^[\w-]+$/gm, "").replace(/^\^[\w-]+$/gm, "");
  const text = source.split(/(^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$)/m).map((part, i) => {
    // Code stays as it is. A search in the vault has no result here.
    if (i % 2) return /^\s*```\s*(dataview|dataviewjs|query|tasks|button)\b/i.test(part) ? "" : part;
    return clean(part.replace(/%%([\s\S]*?)%%|<!--([\s\S]*?)-->/g, (_, a?: string, b?: string) => {
      const said = clean(a ?? b ?? "").trim();
      if (said) hidden.push(said);
      return "";
    }));
  }).join("");
  return { text: tidy(text), hidden };
}
const tidy = (text: string) => text.split("\n").map((line) => line.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();

/** Fields that say how a note looks or when it was made, and nothing about the world. */
const TECHNICAL = /^(css-?class(es)?|publish|permalink|created|modified|updated|date|position|banner.*|cover|image|icon|kanban-plugin|excalidraw.*|id|uid|lang)$/i;

/** The values of a field, as texts. An unquoted [[link]] is a list in a list for YAML. */
const textsIn = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap(textsIn) : v === null || v === undefined || typeof v === "object" ? [] : [String(v).trim()].filter(Boolean));
const named = (s: string) => linkText(...((m): [string, string?] => (m ? [m[1]!, m[2]] : [s]))(/^\[\[([^\]|]+)(?:\|([^\]]*))?\]\]$/.exec(s)));

interface Read { path: string; folders: string[]; name: string; keys: string[]; summary: string; text: string; notes: string; type?: string; parents: string[]; isDamaged: boolean }

function read({ path, text: source }: NoteFile): Read {
  const whole = source.replace(/^﻿/, "").replace(/\r\n?/g, "\n"), head = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/.exec(whole);
  let fields: Meta = {}, isDamaged = false;
  if (head) {
    try {
      const found = parse(head[1] ?? "", { maxAliasCount: 0 });
      if (typeof found === "object" && found !== null && !Array.isArray(found)) fields = found; else isDamaged = Boolean(found);
    } catch { isDamaged = true; }
  }
  const used = new Set<string>();
  const take = (...names: string[]) => names.flatMap((n) => Object.keys(fields).filter((k) => same(k) === n).flatMap((k) => { used.add(k); return textsIn(fields[k]); }));
  const folders = path.split("/"), file = bare(folders.pop()!), title = take("title", "name")[0], name = title ?? file;
  const { text: body, hidden } = plainText(head ? whole.slice(head[0].length) : whole);
  let text = body.replace(/^#[ \t]+(.+?)[ \t#]*(?:\n|$)/, (line, heading: string) => (same(heading) === same(name) || same(heading) === same(file) ? "" : line)).trim();

  const alone = name.replace(/\s*\([^()]*\)$/, ""), keys: string[] = [];
  for (const key of [alone, ...take("aliases", "alias", "keys", "keywords").flatMap((a) => a.split(",")).map((a) => a.trim())]) if (key && !keys.some((k) => same(k) === same(key))) keys.push(key);
  let summary = take("summary")[0] ?? "";
  const description = take("description").join("\n");
  if (!summary && description.length <= 160 && !description.includes("\n")) summary = description;
  else if (description) text = `${plainText(description).text}\n\n${text}`.trim();
  summary = plainText(summary).text.replace(/\s+/g, " ");

  let type: string | undefined;
  for (const field of ["type", "category", "categories", "class"]) {
    const found = Object.keys(fields).filter((k) => same(k) === field).flatMap((k) => { const t = textsIn(fields[k]).map((v) => typeNamed(named(v))).find((t) => t); if (t) used.add(k); return t ?? []; })[0];
    type ??= found;
  }
  // A tag can be a path, such as people/crew. Secret and important say something else than what it is.
  const tags = take("tags", "tag").flatMap((t) => t.split(/[,\s]+/)).map((t) => t.replace(/^#/, "")).filter(Boolean);
  type ??= tags.flatMap((t) => t.split("/")).map(typeNamed).find((t) => t !== undefined && t !== "secrets" && t !== "important");

  // What has no place in a card is not lost: its author finds it in the private notes.
  const rest = Object.entries(fields).filter(([k]) => !used.has(k) && !TECHNICAL.test(k) && !["parent", "up"].includes(same(k)))
    .flatMap(([k, v]) => { const values = textsIn(v).map((t) => plainText(t).text).filter(Boolean); return values.length ? [`${k}: ${values.join(", ")}`] : typeof v === "object" && v !== null && Object.keys(v).length ? [`${k}: ${JSON.stringify(v)}`] : []; });
  if (tags.length) rest.push(`tags: ${tags.join(", ")}`);
  if (isDamaged) rest.push(head![1]!.trim());
  return { path, folders, name, keys, summary, text, notes: [rest.join("\n"), ...hidden].filter(Boolean).join("\n\n"), type, parents: take("parent", "up").map(named), isDamaged };
}

/** Whether a file of a vault is a note. The folders that start with a dot are the ones of programs. */
export const isNote = (path: string) => /\.md$/i.test(path) && !path.split("/").some((p) => p.startsWith(".") || p === "__MACOSX");

/** The paths without the folder that has them all, which is the vault itself. */
function withoutRoot(files: NoteFile[]): NoteFile[] {
  const [first] = files, root = first && first.path.includes("/") ? `${first.path.split("/")[0]}/` : "";
  // A folder with a type is not the vault: someone chose only this one.
  if (!root || typeNamed(root.slice(0, -1)) || !files.every((f) => f.path.startsWith(root))) return files;
  return files.map((f) => ({ ...f, path: f.path.slice(root.length) }));
}

function checked(files: unknown): NoteFile[] {
  if (!Array.isArray(files) || files.some((f) => typeof f?.path !== "string" || typeof f.text !== "string")) throw new LoreError("Give the notes as files.");
  const notes = (files as NoteFile[]).map(({ path, text }) => ({ path: path.replaceAll("\\", "/").replace(/^\/+/, ""), text })).filter((f) => isNote(f.path));
  if (!notes.length) throw new LoreError("There is no Markdown note here: files that end in .md.");
  if (notes.length > MAX_NOTES) throw new LoreError(`These are ${notes.length} notes. Choose a smaller folder.`);
  return withoutRoot(notes).sort((a, b) => a.path.localeCompare(b.path));
}

/** What the notes would give. Changes nothing. */
export function lookAtNotes(universe: Universe, { files, places = {}, ticks = {} }: NotesRequest): NotesView {
  const notes = checked(files).map(read), byPath = new Map(notes.map((n) => [bare(n.path), n])), byName = new Map<string, Read>();
  for (const n of notes) for (const name of [bare(n.path.split("/").at(-1)!), n.name]) if (!byName.has(same(name))) byName.set(same(name), n);
  const cards = new Map<string, Card>();
  for (const c of universe.load().cards) if (!cards.has(same(c.name))) cards.set(same(c.name), c);

  /** The note about a folder: the one of the same name, inside or next to it. */
  const noteOf = (folder: string) => byPath.get(`${folder}/${folder.split("/").at(-1)}`) ?? byPath.get(folder);
  /** The folder that says the type: one that has the name of a type, or else the first one, unless a note or a card is about it. */
  const groupOf = ({ folders }: Read) => {
    const at = folders.findIndex((f) => typeNamed(f) !== undefined);
    return at >= 0 ? folders.slice(0, at + 1).join("/") : folders.length && !noteOf(folders[0]!) && !cards.has(same(folders[0]!)) ? folders[0]! : "";
  };
  const placeOf = (group: string) => {
    const chosen = Object.hasOwn(places, group) ? places[group] : undefined, last = group.split("/").at(-1)!;
    return chosen === SKIP || chosen === INBOX || (chosen !== undefined && sectionNamed(chosen)?.dir === chosen) ? chosen : typeNamed(last) ?? (isAside(last) ? SKIP : INBOX);
  };
  const folders = new Map<string, number>(), items = new Map<string, NoteItem>();
  const kept = notes.filter((n) => { const group = groupOf(n); folders.set(group, (folders.get(group) ?? 0) + 1); return placeOf(group) !== SKIP; });
  const keptPaths = new Set(kept.map((n) => n.path));

  /** The item for a folder inside a group. */
  const folderItem = (folder: string, group: string): string => {
    const note = noteOf(folder);
    if (note && keptPaths.has(note.path)) return note.path;
    const path = `${folder}/`, name = folder.split("/").at(-1)!, twin = cards.get(same(name));
    if (!items.has(path)) {
      const parent = above(folder, group);
      items.set(path, { path, name, keys: [name], summary: "", text: "", notes: "", tokens: 0, ...(parent !== undefined && { parent: { item: parent } }), place: placeOf(group), isFolder: true, ...(twin && !twin.isWorld && { twin: twin.rel }), isOn: false });
    }
    return path;
  };
  /** The item of the folder that contains this one, unless it is the group itself. */
  const above = (path: string, group: string): string | undefined => {
    const folder = path.split("/").slice(0, -1).join("/");
    return folder === group || folder.length < group.length || !folder ? undefined : folderItem(folder, group);
  };

  for (const n of kept) {
    const group = groupOf(n), twin = cards.get(same(n.name)), inFile = bare(n.path);
    // The note about its own folder is in the one above.
    const isOwn = n.folders.length > 0 && noteOf(n.folders.join("/")) === n && inFile.startsWith(`${n.folders.join("/")}/`);
    const isIndex = isOwn && n.folders.join("/") === group;
    let parent: NoteItem["parent"], from = isOwn ? n.folders.join("/") : inFile;
    const said = n.parents.map((p) => {
      const note = byName.get(same(p)), card = cards.get(same(p));
      return note && note !== n && keptPaths.has(note.path) ? { item: note.path } : card ? { card: card.rel, isWorld: card.isWorld } : undefined;
    }).find((p) => p);
    if (said) { if (!("isWorld" in said) || !said.isWorld) parent = "item" in said ? said : { card: said.card }; }
    else {
      const item = isIndex ? undefined : above(from, group);
      if (item !== undefined && item !== n.path) parent = { item };
      if (n.parents.length) n.notes = [`parent: ${n.parents.join(", ")}`, n.notes].filter(Boolean).join("\n");
    }
    const why = twin ? "twin" as const : isIndex ? "index" as const : n.text ? undefined : "empty" as const;
    items.set(n.path, {
      path: n.path, name: n.name, keys: n.keys, summary: n.summary, text: n.text, notes: n.notes, tokens: tokens(n.text), ...(parent && { parent }),
      place: n.type ?? placeOf(group), ...(n.type && { type: n.type }), isFolder: false, ...(twin && !twin.isWorld && { twin: twin.rel }),
      isOn: ticks[n.path] ?? why === undefined, ...(why && { why }),
    });
  }
  // Two notes can each say that they are inside the other.
  for (const item of items.values()) {
    const seen = new Set([item.path]);
    for (let at: NoteItem | undefined = item; at?.parent && "item" in at.parent; at = items.get(at.parent.item)) {
      if (seen.has(at.parent.item)) { delete at.parent; break; }
      seen.add(at.parent.item);
    }
  }
  // An empty note that holds others is what they are inside of.
  for (const { isOn, parent } of [...items.values()]) {
    for (let at = isOn ? parent : undefined; at && "item" in at;) {
      const item: NoteItem = items.get(at.item)!;
      if (item.why === "empty") { delete item.why; item.isOn = ticks[item.path] ?? true; }
      at = item.parent;
    }
  }
  return {
    items: [...items.values()], damaged: notes.filter((n) => n.isDamaged).map((n) => n.path),
    folders: [...folders].map(([folder, count]) => ({ folder, place: placeOf(folder), count })).sort((a, b) => a.folder.localeCompare(b.folder)),
  };
}

/** Makes the cards, after a backup. Those that are there do not change, and one with the same name can get new ones inside. */
export function addMarkdownNotes(universe: Universe, request: NotesRequest): { cards: number; toSort: number; backup: string } {
  const { items } = lookAtNotes(universe, request), all = new Map(items.map((i) => [i.path, i]));
  const chosen = items.filter((i) => i.isOn && !i.isFolder);
  if (!chosen.length) throw new LoreError("No note is ticked.");
  const { cards } = universe.load(), backup = backUp(universe), made = new Map<string, string>();
  let toSort = 0;
  /** Where the item is, or will be. An item that is left out gives its place to what contains it. */
  const cardFor = (item: NoteItem): string | undefined => {
    const known = made.get(item.path);
    if (known !== undefined) return known;
    if (!item.isOn && !(item.isFolder && !item.twin)) return item.twin ?? parentCard(item);
    const parent = parentCard(item), place = parent ? insideOf(parent) : item.place;
    const rel = freePath(universe, `${place}/${slug(item.name).slice(0, 80)}`), meta: Meta = { name: item.name, keys: item.keys, ...(item.summary && { summary: item.summary }) };
    // Inside another card, only its own words tell the type. It is otherwise the one of the section.
    const type = item.type ?? (item.place === INBOX ? undefined : item.place);
    universe.save(new Card(rel, type ? withTags(meta, [tagOf(type, cards)], rel) : meta, item.text));
    if (item.notes) saveNotes(universe, rel, item.notes);
    made.set(item.path, rel);
    if (place === INBOX) toSort++;
    return rel;
  };
  const parentCard = ({ parent }: NoteItem): string | undefined => (!parent ? undefined : "card" in parent ? parent.card : cardFor(all.get(parent.item)!));
  for (const item of chosen) cardFor(item);
  addMissingLists(universe);
  return { cards: made.size, toSort, backup };
}
