/** The entries of SillyTavern, from a World Info file or from inside a character, as cards. The way back is in sillytavern.ts. */
import { countsAlone, withoutShortForms } from "./accents.js";
import { stringify } from "yaml";
import { Card, DEFAULTS, formatCard, LOGIC, LoreError, type Meta, parseCard, sameValue, slug } from "./card.js";
import { addCards, createWorldCard } from "./edit.js";
import { DRAFTS, INBOX, topOf } from "./tree.js";
import type { Universe } from "./universe.js";
import { LAYOUT } from "./upgrade.js";
import { entriesOf, isRegex, worldNameOf } from "./world-info-format.js";
import { writeWorld } from "./worlds.js";

const MAX_ENTRIES = 5000;

/** What only SillyTavern has, with its defaults (newWorldInfoEntryDefinition, version 1.20.1). A card keeps the other values under `sillytavern`. */
export const ONLY_THERE: Meta = {
  position: 0, depth: 4, role: 0, outletName: "", vectorized: false, ignoreBudget: false,
  excludeRecursion: false, delayUntilRecursion: 0, scanDepth: null, useGroupScoring: null, sticky: null, cooldown: null, automationId: "", triggers: [],
  matchPersonaDescription: false, matchCharacterDescription: false, matchCharacterPersonality: false,
  matchCharacterDepthPrompt: false, matchScenario: false, matchCreatorNotes: false,
};
/** What a card has its own place for, or that says nothing about the entry. */
const HAS_A_PLACE = new Set(["uid", "displayIndex", "addMemo", "comment", "content", "key", "keysecondary", "selective", "selectiveLogic", "constant", "disable", "order",
  "caseSensitive", "matchWholeWords", "probability", "useProbability", "group", "groupOverride", "groupWeight", "delay", "extensions", "hash", "world", "__proto__"]);

/** The names inside a character, where they are different (convertCharacterBook). */
export const IN_A_BOOK: Record<string, string> = {
  depth: "depth", role: "role", vectorized: "vectorized", sticky: "sticky", cooldown: "cooldown", delay: "delay", triggers: "triggers", group: "group",
  probability: "probability", useProbability: "useProbability", selectiveLogic: "selectiveLogic",
  outletName: "outlet_name", ignoreBudget: "ignore_budget", excludeRecursion: "exclude_recursion", preventRecursion: "prevent_recursion",
  delayUntilRecursion: "delay_until_recursion", scanDepth: "scan_depth", useGroupScoring: "use_group_scoring", automationId: "automation_id",
  groupOverride: "group_override", groupWeight: "group_weight", matchWholeWords: "match_whole_words", caseSensitive: "case_sensitive",
  matchPersonaDescription: "match_persona_description", matchCharacterDescription: "match_character_description",
  matchCharacterPersonality: "match_character_personality", matchCharacterDepthPrompt: "match_character_depth_prompt",
  matchScenario: "match_scenario", matchCreatorNotes: "match_creator_notes",
};

const isObject = (v: unknown): v is Meta => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/\0/g, "") : "");
const line = (v: unknown) => text(v).replace(/\s+/g, " ").trim();
const words = (v: unknown) => (Array.isArray(v) ? v.map((k) => (isRegex(text(k).trim()) ? text(k).trim() : line(k))) : text(v).split(",").map(line)).filter(Boolean);
const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined), flag = (v: unknown) => (typeof v === "boolean" ? v : undefined);

function fromBook(e: Meta): Meta {
  const x = isObject(e.extensions) ? e.extensions : {};
  return {
    ...Object.fromEntries(Object.entries(IN_A_BOOK).filter(([, k]) => k in x).map(([k, there]) => [k, x[there]])),
    comment: line(e.comment) || line(e.name), content: e.content, key: e.keys, keysecondary: e.secondary_keys, selective: e.selective,
    constant: e.constant, disable: e.enabled === false, order: e.insertion_order, caseSensitive: x.case_sensitive ?? e.case_sensitive,
    position: x.position ?? (e.position === "after_char" ? 1 : 0),
  };
}

/** Without a value, or with the usual one: SillyTavern writes the same thing in several ways. */
const saysNothing = (k: string, v: unknown) => v === undefined || v === null || sameValue(v, ONLY_THERE[k]) || (!v && !ONLY_THERE[k])
  || (typeof v === "object" && !Object.values(v).some((x) => (Array.isArray(x) ? x.length : x)));

/** What the card keeps for SillyTavern, because it has no place for it. */
function keptOf(e: Meta, secondary: string[]): Meta {
  const kept = Object.entries(e).filter(([k, v]) => !HAS_A_PLACE.has(k) && !saysNothing(k, v));
  // Keys that are there without being used.
  if (e.selective === false && secondary.length) kept.push(["selective", false], ["keysecondary", secondary]);
  return Object.fromEntries(kept);
}

/** Cards of the inbox, in the order of the lorebook. What nothing can trigger goes to the drafts, where it waits for a key. */
export function toCards(entries: Meta[]): Card[] {
  if (entries.length > MAX_ENTRIES) throw new LoreError("The lorebook in this file is too large.");
  const used = new Set<string>(), order = (e: Meta) => number(e.order) ?? 0;
  const all = entries.map((e) => (Array.isArray(e.key) ? e : fromBook(e))).filter((e) => text(e.content).trim() || words(e.key).length);
  return all.toSorted((a, b) => order(a) - order(b)).map((e, i) => {
    const keys = withoutShortForms(words(e.key)), content = text(e.content), name = (line(e.comment) || keys[0] || `Entry ${i + 1}`).slice(0, 200);
    const there = words(e.keysecondary), logic = there.length && e.selective !== false ? LOGIC[Number(e.selectiveLogic ?? 0)] : undefined;
    const secondary = !logic ? [] : countsAlone(logic) ? withoutShortForms(there) : there;
    const settings: Meta = {
      constant: flag(e.constant), enabled: e.disable === true ? false : undefined, case_sensitive: flag(e.caseSensitive), matchWholeWords: flag(e.matchWholeWords),
      probability: e.useProbability === false ? undefined : number(e.probability), minMessages: number(e.delay),
      inclusionGroupRaw: line(e.group), prioritizeInclusion: flag(e.groupOverride), groupWeight: number(e.groupWeight),
    };
    const kept = keptOf(e, there), base = slug(name).slice(0, 80);
    let file = base;
    for (let n = 2; used.has(file); n++) file = `${base}-${n}`;
    used.add(file);
    const meta = {
      name, order: i + 1, keys, ...(secondary.length && { secondary }), ...(logic && logic !== "and_any" && { logic }),
      ...Object.fromEntries(Object.entries(settings).filter(([k, v]) => v !== undefined && !sameValue(v, DEFAULTS[k]))),
      ...(Object.keys(kept).length && { sillytavern: kept }),
    };
    const card = new Card(`${INBOX}/${file}.md`, meta, content);
    return keys.length || card.constant || !card.isEntry || card.triggersInSillyTavern ? card : new Card(`${DRAFTS}/${file}.md`, meta, content);
  });
}

export interface WorldInfoFile { name: string; cards: Card[] }

/** Reads a World Info file. `fileName` gives its name to the world, as in SillyTavern. */
export function readWorldInfo(raw: unknown, fileName = ""): WorldInfoFile {
  const entries = entriesOf(raw);
  if (!entries) throw new LoreError("This JSON is not a World Info file of SillyTavern.");
  const cards = toCards(entries);
  if (!cards.length) throw new LoreError("All the entries of this file are empty.");
  for (const c of cards) {
    try { parseCard(c.rel, formatCard(c)); }
    catch (e) { throw new LoreError(`The entry "${c.name}" cannot be read: ${(e as Error).message}`); }
  }
  return { name: line((raw as Meta).name) || line(((raw as Meta).data as Meta | undefined)?.name) || worldNameOf(fileName) || "SillyTavern lorebook", cards };
}

/** What the page shows before anything is written. */
export interface WorldInfoView {
  name: string;
  cards: { name: string; isOff: boolean; /** Nothing can trigger it: it goes to the drafts. */ isDraft: boolean; /** The world has a card of this name. */ isTwin: boolean }[];
  /** The settings that only SillyTavern knows, and how many cards have each. */
  kept: Record<string, number>;
  /** How many cards have a key that is a regular expression. */
  regex: number;
}

const nameOf = (c: Card) => c.name.trim().toLowerCase();

export function viewWorldInfo({ name, cards }: WorldInfoFile, universe?: Universe): WorldInfoView {
  const here = new Set(universe?.loadAll().map(nameOf)), kept: Record<string, number> = {};
  for (const k of cards.flatMap((c) => Object.keys(c.sillytavern))) if (k !== "selective") kept[k] = (kept[k] ?? 0) + 1;
  return {
    name, kept, regex: cards.filter((c) => [...c.keys, ...c.secondary].some(isRegex)).length,
    cards: cards.map((c) => ({ name: c.name, isOff: c.meta.enabled === false, isDraft: topOf(c.rel) === DRAFTS, isTwin: here.has(nameOf(c)) })),
  };
}

/** Makes a new world in the folder `into`. Returns its folder. */
export const worldFromWorldInfo = ({ name, cards }: WorldInfoFile, into: string): string =>
  writeWorld(name, [["world.yaml", `${stringify({ name })}generic_keys: []\nlayout: ${LAYOUT}\n`]], into, (u) => {
    createWorldCard(u, name);
    for (const c of cards) u.save(c);
  });

/** Adds the cards after those that are there, in the inbox and the drafts. Nothing that is there changes. Returns how many. */
export function addWorldInfo(universe: Universe, { cards }: WorldInfoFile, skipTwins: boolean): number {
  const here = new Set(universe.loadAll().map(nameOf));
  return addCards(universe, skipTwins ? cards.filter((c) => !here.has(nameOf(c))) : cards).size;
}
