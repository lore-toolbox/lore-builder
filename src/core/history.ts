/** Shows the earlier versions of a card or of a bot, and puts one back. How they are kept is in versions.ts. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { BOT_FIELDS, GREETINGS } from "./bot-fields.js";
import { LANGUAGE, languageName } from "./bot-language.js";
import { TAGS } from "./bot-tags.js";
import { parseBot, putBotBack } from "./bots.js";
import { Card, LoreError, type Meta, parseCard, sameValue } from "./card.js";
import { ConflictError } from "./edit.js";
import { LEVELS } from "./levels.js";
import { versionOf } from "./notes.js";
import { hash, type Universe } from "./universe.js";
import { type Kind, NAME, timesIn, versionsFolder } from "./versions.js";

/** A field as it is shown: a list is on one line, and what has no simpler form is in YAML. */
export interface Row { label: string; text: string }
export interface Version { /** Its file. */ id: string; /** When it was written, in milliseconds. */ at: number; rows: Row[] }
/** The latest version comes first. Those that would show the same as the next one are left out. */
export interface History { now: Row[]; hash: string; versions: Version[] }

const shown = (v: unknown): string => (typeof v === "string" ? v.trim() : Array.isArray(v) && v.every((x) => typeof x === "string") ? v.join(", ") : stringify(v, { lineWidth: 0 }).trim());
const rowsOf = (all: [label: string, value: unknown][]) => all.flatMap(([label, value]): Row[] => { const text = value === undefined || value === null ? "" : shown(value); return text ? [{ label, text }] : []; });

/** What says where a card is, or what it is tied to elsewhere: going back to a version leaves it as it is now. */
const STAYS = ["id", "tags", "bots"];
const CARD_LABELS: Record<string, string> = { secondary: "Secondary keys", summary: "Short description", level: "When in the story", without_accents: "Also without accents", rank: "Rank in the list", order: "Position in the lorebook" };

function cardRows({ name, body, meta }: Card): Row[] {
  const more = Object.keys(meta).filter((k) => !["name", "keys", ...STAYS].includes(k));
  return rowsOf([["Name", name], ["Text", body], ["Keys", meta.keys], ...more.map((k): [string, unknown] => [CARD_LABELS[k] ?? `${k.charAt(0).toUpperCase()}${k.slice(1)}`, meta[k]])]);
}
function botRows(fields: Meta): Row[] {
  const greetings = Array.isArray(fields[GREETINGS]) ? fields[GREETINGS] as unknown[] : [], language = fields[LANGUAGE];
  return rowsOf([["Name", fields.name], ...BOT_FIELDS.map((f): [string, unknown] => [f.label, fields[f.key]]), ...greetings.map((g, i): [string, unknown] => [`Other first message ${i + 1}`, g]),
    ["Tags", fields[TAGS]], ["Language", typeof language === "string" ? languageName(language) : undefined], ["Levels of the story", fields[LEVELS]]]);
}
const rowsIn = (kind: Kind, rel: string, text: string) => (kind === "bots" ? botRows(parseBot(rel, text).fields) : cardRows(parseCard(rel, text)));

function readNow(universe: Universe, kind: Kind, rel: string): { text: string; version: string } {
  const isThere = kind === "bots" ? /^[^/\\]+\.yaml$/.test(rel) && existsSync(join(universe.bots, rel)) : universe.paths().includes(rel);
  if (!isThere) throw new ConflictError(`${rel} no longer exists`);
  const text = readFileSync(join(universe.root, kind, rel), "utf8");
  return { text, version: kind === "bots" ? hash(text) : versionOf(universe, rel, text) };
}

export function historyOf(universe: Universe, kind: Kind, rel: string): History {
  const { text, version } = readNow(universe, kind, rel), now = rowsIn(kind, rel, text), folder = versionsFolder(universe.root, kind, rel);
  const versions: Version[] = [];
  let last = now;
  for (const at of timesIn(folder).reverse()) {
    try {
      const rows = rowsIn(kind, rel, readFileSync(join(folder, `${at}.old`), "utf8"));
      if (sameValue(rows, last)) continue;
      versions.push({ id: `${at}.old`, at, rows });
      last = rows;
    } catch (e) { if (!(e instanceof LoreError)) throw e; /* it was already unreadable then */ }
  }
  return { now, hash: version, versions };
}

/** Puts a version back. The one that it replaces goes in the history, as with any other change. */
export function goBackTo(universe: Universe, kind: Kind, rel: string, id: string, expected: string) {
  const { text, version } = readNow(universe, kind, rel), path = join(versionsFolder(universe.root, kind, rel), id);
  if (version !== expected) throw new ConflictError(`${rel} changed on disk`);
  if (!NAME.test(id) || !existsSync(path)) throw new LoreError("This version is no longer there.");
  const old = readFileSync(path, "utf8");
  if (kind === "bots") return putBotBack(universe, rel, old);
  const was = parseCard(rel, old), { meta: now } = parseCard(rel, text), isThere = universe.paths();
  const meta: Meta = Object.fromEntries(Object.entries(was.meta).filter(([k]) => !STAYS.includes(k)));
  for (const k of STAYS) if (now[k] !== undefined) meta[k] = now[k];
  // A card that it was linked to can be gone, or be elsewhere now.
  if (Array.isArray(meta.links)) {
    const links = (meta.links as { to: string }[]).filter((l) => isThere.includes(l.to));
    if (links.length) meta.links = links;
    else delete meta.links;
  }
  universe.save(new Card(rel, meta, was.body));
}
