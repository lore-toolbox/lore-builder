/**
 * The export to SillyTavern: a "World Info" file. Its format has no documentation, so this follows its source code
 * (public/scripts/world-info.js, newWorldInfoEntryDefinition, version 1.20.1).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { languageOf, tagsWithLanguage } from "./bot-language.js";
import { BOT_FIELDS, GREETINGS, NOTE, personaOf, personaText, filledPersona, SETTINGS } from "./bot-fields.js";
import { imagePath, listBots } from "./bots.js";
import { isByChance, positionOf } from "./chance.js";
import { type Card, DEFAULTS, LoreError, type Meta, sameValue, tokens } from "./card.js";
import { isOn, ordered, render, toJson } from "./export.js";
import { countKey, countsOf, greetingWithLevel, indexOfLevel, keyBehind, LEVEL_DEPTH, levelGate, levelKey, type Levels, levelsOf, type Moment, momentKeys, noLevelKey, noteWithLevels, reminderDepth, reminderOf } from "./levels.js";
import { lint, type Problem } from "./lint.js";
import { botFile, sillyTavernFile } from "./names.js";
import { noImage } from "./no-image.js";
import { withCharacter } from "./png.js";
import { CYCLE, dayGate, drawsOf, timeGate, timeRule } from "./story-time.js";
import { EXTENSION, sealOf, shareWorld, type NewShareId } from "./shared-world.js";
import { type Universe, writeAtomic } from "./universe.js";
import { IN_A_BOOK, ONLY_THERE } from "./world-info.js";

export interface SillyTavernResult {
  /** The exported JSON, missing if the export failed. */
  json?: string;
  /** SillyTavern names the world after the file. */
  fileName: string;
  /** Where a copy was written. */
  out: string;
  count: number;
  disabled: number;
  tokens: number;
  errors: Problem[];
  /** What SillyTavern has no equivalent for. */
  notKept: { path: string; message: string }[];
  /** The cards and the bot that use the pronouns of JanitorAI, which SillyTavern sends as they are without an extension. */
  pronouns: { name: string; macros: string[] }[];
}

const PRONOUNS = /\{\{\s*(?:sub|obj|poss|poss_p|ref)\s*\}\}/gi;

function pronounsIn(name: string, text: string): SillyTavernResult["pronouns"] {
  const macros = [...new Set(text.match(PRONOUNS)?.map((m) => m.replace(/\s/g, "").toLowerCase()))];
  return macros.length ? [{ name, macros }] : [];
}

/** `order` is the place in the prompt: the highest is the closest to the end, as `insertion_order` on JanitorAI. */
function toWorldInfo(entry: Meta, card: Card, uid: number, order: number, chain: boolean): Meta {
  const { selective: _, keysecondary, ...kept } = card.sillytavern, isUnused = !card.secondary.length && Array.isArray(keysecondary);
  return {
    // Whether its text can trigger other entries, as SillyTavern does by default.
    ...ONLY_THERE, preventRecursion: !chain, ...(isByChance(card) && { position: positionOf(card) }), ...kept,
    uid, displayIndex: uid,
    comment: entry.name, addMemo: true,
    content: entry.content,
    key: entry.key, keysecondary: isUnused ? keysecondary : entry.keysecondary,
    selective: !isUnused, selectiveLogic: entry.selectiveLogic,
    constant: entry.constant, disable: !entry.enabled,
    order,
    caseSensitive: entry.case_sensitive, matchWholeWords: entry.matchWholeWords,
    probability: entry.probability, useProbability: true,
    group: entry.inclusionGroupRaw, groupOverride: entry.prioritizeInclusion, groupWeight: entry.groupWeight,
    delay: entry.minMessages || null,
  };
}

function lostFrom(card: Card): string[] {
  const moved = ["placement", "placementPosition"].some((k) => k in card.meta && !sameValue(card.meta[k], DEFAULTS[k]));
  return [
    ...(card.isScripted ? ["its activation script, only its keys trigger it"] : []),
    ...(moved ? ["its placement"] : []),
  ];
}

/** What makes SillyTavern search more than the messages: these texts come after them. */
const SEARCHES_MORE = ["matchPersonaDescription", "matchCharacterDescription", "matchCharacterPersonality", "matchCharacterDepthPrompt", "matchScenario", "matchCreatorNotes"];

/**
 * Lets the entry in only from its level up, or at its time of the story. The messages are searched from the newest, so only the last line counts.
 * It is looked for far back, and the keys of the entry only in the messages that it would search without a level.
 * With other texts to search, the messages cannot be told from them: the line then has to be as near as the keys.
 */
function behind(entry: Meta, gate: string, chain: boolean): Meta {
  const level = `/^${gate}/i`, keys = entry.key as string[], more = entry.selective && (entry.keysecondary as string[]).length > 0;
  const isFar = entry.constant || (!chain && !SEARCHES_MORE.some((k) => entry[k] === true)), own = typeof entry.scanDepth === "number" ? entry.scanDepth : undefined;
  // 2 messages are what SillyTavern searches unless one changes it: the last one of the user, and the reply before it.
  const options = { wholeWords: entry.matchWholeWords !== false, isCaseSensitive: entry.caseSensitive === true, ...(isFar && { within: Math.max(1, own ?? 2) }) };
  const near = (key: string) => (isFar ? keyBehind(key, options) : key);
  return {
    ...entry, vectorized: false, // a search by meaning would not ask for the level
    scanDepth: isFar ? Math.max(LEVEL_DEPTH, own ?? 0) : own === undefined ? null : Math.max(2, own),
    ...(entry.constant ? { constant: false, key: [level], keysecondary: [], selective: true, selectiveLogic: 0 }
      : more ? { key: keys.map((k) => keyBehind(k, { ...options, gate })), keysecondary: (entry.keysecondary as string[]).map(near) }
      : { key: keys.map(near), keysecondary: [level], selective: true, selectiveLogic: 0 }),
  };
}

/** Only for a reply of the bot. */
const REPLIES = ["normal", "continue", "swipe", "regenerate"];
/** One of these, always the same in a chat. A weight is how many times a text is there. Two colons would cut it. */
function pickOf(draws: { text: string; weight: number }[]): string {
  const said = draws.map((d) => ({ ...d, text: d.text.replace(/:{2,}/g, ":") }));
  return said.length === 1 ? said[0]!.text : `{{pick::${said.flatMap((d) => Array<string>(d.weight).fill(d.text)).join("::")}}}`;
}
/** The one of its bots, if they all have the same. */
export function languageOfAll(universe: Universe): string | undefined {
  const all = new Set(listBots(universe).bots.map((b) => languageOf(b.fields)));
  return all.size === 1 ? [...all][0] : undefined;
}

/** An entry of the levels themselves, which one of these keys calls. */
const ofLevels = (name: string, key: string, content: string, uid: number, more: Meta): Meta => ({
  ...ONLY_THERE, preventRecursion: true, excludeRecursion: true, position: 4, depth: 4, role: 0, scanDepth: LEVEL_DEPTH,
  uid, displayIndex: uid, comment: name, addMemo: true, content,
  key: [key], keysecondary: [], selective: true, selectiveLogic: 0, constant: false, disable: false, order: uid + 1,
  caseSensitive: false, matchWholeWords: true, probability: 100, useProbability: true, group: "", groupOverride: false, groupWeight: 100, delay: null,
  ...more,
});
/**
 * The sentence on how the character is at each level, near the end of the chat like the Character's Note. Then the reminder of the line,
 * those of each level, see momentKeys: just before the last message, so after the last reply, that the model would copy. Only for a reply:
 * SillyTavern also asks the model for a summary, or to write in place of the user.
 */
function entriesOf(bot: string, levels: Levels, language: string | undefined, uid: number): Meta[] {
  const named = (i: number) => `${bot}, ${levels.label}: ${levels.list[i]!.name}`;
  const more: Record<Moment, string> = { usual: "", dropped: ", after a drop", held: ", too early for the next", fell: ", after a drop, too early for the next" };
  const reminder = { scanDepth: reminderDepth(levels), depth: 1, ignoreBudget: true, triggers: REPLIES };
  return [
    ...levels.list.flatMap((l, i) => (l.behavior ? [[named(i), levelKey(levels, i, true), l.behavior, {}] as const] : [])),
    // With points, one for each count: a reminder cannot copy a number that its key found.
    ...levels.list.flatMap((_, i) => (levels.points ? countsOf(levels, i).map((n) => [`${named(i)}, ${n}/${levels.points} (reminder)`, countKey(levels, i, n), reminderOf(levels, i, language, "usual", n), reminder] as const) : [])),
    ...levels.list.flatMap((_, i) => (levels.points ? [] : momentKeys(levels, i)).map(([moment, key]) => [`${named(i)}${more[moment]} (reminder)`, key, reminderOf(levels, i, language, moment), reminder] as const)),
    [`${bot}, ${levels.label} (reminder)`, noLevelKey(levels), reminderOf(levels, undefined, language), reminder] as const,
  ].map(([name, key, content, more], n) => ofLevels(name, key, content, uid + n, more));
}

/**
 * The World Info, without writing it. `leftOut` is the path of a card that does not get its entry. `forBot` is the file of the bot
 * that it goes with: the cards that wait for a level of another one stay out.
 */
function worldInfo(universe: Universe, chain: boolean, leftOut?: string, withOff = true, forBot?: string): SillyTavernResult {
  const cards = universe.loadAll(), config = universe.config();
  const exported = ordered(cards).filter((c) => c.rel !== leftOut && (withOff || isOn(c, cards)) && (!c.level || !forBot || c.level.bot === forBot));
  const withLevels = listBots(universe).bots.flatMap((b) => { const levels = levelsOf(b.fields); return levels && (!forBot || b.file === forBot) ? [{ file: b.file, name: b.name, levels, language: languageOf(b.fields) }] : []; });
  // With the same label, the line of one bot would open the cards of the other.
  const twins = withLevels.filter((b) => withLevels.some((o) => o !== b && o.levels.label.toLowerCase() === b.levels.label.toLowerCase()));
  const levelOf = (c: Card): { levels: Levels; i: number } | string => {
    const bot = withLevels.find((b) => b.file === c.level!.bot), i = bot ? indexOfLevel(bot.levels, c.level!.from) : -1;
    return !bot || i < 0 ? `the level "${c.level!.from}" is no longer there, so it is off`
      : twins.includes(bot) ? `its level: two bots have levels with the label "${bot.levels.label}", so it is off. Give each its own, or export the bot with its lorebook`
      : /^@@/.test(c.text) ? "its level: a mark at the top of its text goes around it, so it is off" : { levels: bot.levels, i };
  };
  const entries = exported.map((c, i): Meta => ({ ...toJson(c, i + 1, cards), content: render(c, cards) }));
  const byOrder = entries.map((_, i) => i)
    .sort((a, b) => Number(entries[a]!.insertion_order) - Number(entries[b]!.insertion_order));
  const fileName = sillyTavernFile(config.name);
  const result: SillyTavernResult = {
    fileName, out: join(universe.root, "dist", "sillytavern", fileName),
    count: entries.length, disabled: exported.filter((c) => !isOn(c, cards)).length,
    tokens: entries.reduce((sum, e) => sum + tokens(e.content as string), 0),
    errors: lint(cards, config).filter((p) => p.level === "error"),
    notKept: exported.flatMap((c) => [...lostFrom(c), ...[c.level ? levelOf(c) : {}].filter((l) => typeof l === "string")].map((message) => ({ path: c.rel, message }))),
    pronouns: exported.flatMap((c, i) => pronounsIn(c.name, String(entries[i]!.content))),
  };
  if (result.errors.length) return result;
  const all = entries.flatMap((e, i): Meta[] => {
    const card = exported[i]!, entry = toWorldInfo(e, card, i, byOrder.indexOf(i) + 1, chain), level = card.level && levelOf(card);
    if (typeof level === "string" || !(level || card.when || card.daily)) return [entry];
    // Each of these looks at the messages from their start, so they go one in the other.
    const gates = [...(level ? [levelGate(level.levels, level.i)] : []), ...(card.when ? [timeGate(card.when)] : [])], open: Meta = { ...entry, disable: !isOn(card, cards) };
    const all = (own: string[]) => own.map((g, n) => (n < own.length - 1 ? `(?=${g})` : g)).join(""), draws = drawsOf(card.daily);
    if (!draws.length || open.disable) return [gates.length ? behind(open, all(gates), chain) : open];
    // The choice of SillyTavern depends on the chat and on the whole text, so each day has an entry with a text of its own.
    return Array.from({ length: CYCLE }, (_, d) => behind({ ...open, comment: `${open.comment} (day ${d + 1})`, content: `{{// ${card.rel.replace(/[{}]/g, "")}, day ${d + 1}}}${[open.content, pickOf(draws)].filter(Boolean).join("\n")}` }, all([...gates, dayGate(d + 1)]), chain));
  }).map((e, n): Meta => ({ ...e, uid: n, displayIndex: n }));
  if (exported.some((c) => (c.when || c.daily) && isOn(c, cards))) {
    const spoken = forBot ? languageOf(listBots(universe).bots.find((b) => b.file === forBot)?.fields ?? {}) : languageOfAll(universe);
    all.push({ ...ofLevels("Time of the story (reminder)", "", timeRule(spoken), all.length, { depth: 1, ignoreBudget: true, triggers: REPLIES }), key: [], constant: true });
  }
  for (const { name, levels, language } of withLevels.filter((b) => !twins.includes(b))) all.push(...entriesOf(name, levels, language, all.length));
  result.count = all.length;
  result.tokens = all.reduce((sum, e) => sum + tokens(e.content as string), 0);
  const world = Object.fromEntries(all.map((e, i) => [i, e]));
  result.json = JSON.stringify({ entries: world }, null, 2) + "\n";
  return result;
}

/** Unlike the one to JanitorAI, this export changes nothing in the ids nor in what the next import compares with. */
export function buildSillyTavern(universe: Universe, chain = false): SillyTavernResult {
  const result = worldInfo(universe, chain);
  if (!result.json) return result;
  if (!result.count) throw new LoreError("No card has a text: nothing to export.");
  writeAtomic(result.out, result.json);
  return result;
}

export interface BotExport extends Omit<SillyTavernResult, "out"> {
  /** Its image, or a drawing if it has none, with the character inside, in base64. */
  png?: { fileName: string; data: string };
}

/** An entry as SillyTavern itself writes it inside a character (convertWorldInfoToCharacterBook). */
function toBookEntry(e: Meta): Meta {
  return {
    // The name is the one of the format of characters: other sites show it, and SillyTavern has the comment instead.
    id: e.uid, keys: e.key, secondary_keys: e.keysecondary, name: e.comment, comment: e.comment, content: e.content,
    constant: e.constant, selective: e.selective, insertion_order: e.order, enabled: !e.disable,
    position: e.position === 0 ? "before_char" : "after_char", use_regex: true,
    extensions: {
      position: e.position, display_index: e.displayIndex, probability: e.probability, useProbability: e.useProbability,
      depth: e.depth, selectiveLogic: e.selectiveLogic, outlet_name: e.outletName, role: e.role, vectorized: e.vectorized,
      group: e.group, group_override: e.groupOverride, group_weight: e.groupWeight, use_group_scoring: e.useGroupScoring,
      exclude_recursion: e.excludeRecursion, prevent_recursion: e.preventRecursion, delay_until_recursion: e.delayUntilRecursion,
      scan_depth: e.scanDepth, match_whole_words: e.matchWholeWords, case_sensitive: e.caseSensitive,
      automation_id: e.automationId, sticky: e.sticky, cooldown: e.cooldown, delay: e.delay, triggers: e.triggers, ignore_budget: e.ignoreBudget,
      match_persona_description: e.matchPersonaDescription, match_character_description: e.matchCharacterDescription,
      match_character_personality: e.matchCharacterPersonality, match_character_depth_prompt: e.matchCharacterDepthPrompt,
      match_scenario: e.matchScenario, match_creator_notes: e.matchCreatorNotes,
    },
  };
}

/** Where a tool finds the persona, with its name apart. SillyTavern keeps what it does not know there. */
export const PERSONA_EXTENSION = "lore_builder_persona";
/** Before version 0.12 this was in the notes only. */
export const personaSection = (text: string) => `## Recommended persona\n\n${text}`;
/** The notes of the creator as they are exported, with the persona and the settings at the end. */
export function creatorNotes(fields: Meta, withSettings = true): string {
  const persona = personaText(fields), settings = withSettings ? String(fields[SETTINGS] ?? "").trim() : "";
  return [String(fields.creator_notes ?? ""), ...(persona ? [personaSection(persona)] : []), ...(settings ? [`## Recommended settings for SillyTavern\n\n${settings}`] : [])].filter(Boolean).join("\n\n");
}

/**
 * A character file (chara_card_v2) for SillyTavern, with the lorebook inside if asked. `ownCard` is the path of the card
 * about the same character: its entry is left out, since it would repeat the description. What is inside it stays.
 * With the lorebook, the world goes along too, see shared-world.ts. `withOff` adds the drafts and the cards that are off.
 * `forJanitor` leaves out the settings for SillyTavern.
 */
export function exportBot(universe: Universe, file: string, withLorebook: boolean, chain = false, ownCard?: string, withOff = false, given?: NewShareId, forJanitor = false): BotExport {
  const bot = listBots(universe).bots.find((b) => b.file === file);
  if (!bot) throw new LoreError(`${file} is no longer there, or cannot be read.`);
  const lorebook = withLorebook ? worldInfo(universe, chain, ownCard, withOff, file) : undefined;
  const result: BotExport = {
    fileName: `${botFile(bot.name, universe.name)}.json`, count: lorebook?.count ?? 0, disabled: lorebook?.disabled ?? 0,
    tokens: lorebook?.tokens ?? 0, errors: lorebook?.errors ?? [], notKept: lorebook?.notKept ?? [],
    pronouns: [
      // Not the notes of the creator, which the model does not get.
      ...pronounsIn(`${bot.name} (bot)`, [...BOT_FIELDS.filter((f) => f.key !== "creator_notes").map((f) => bot.fields[f.key] ?? ""), ...((bot.fields[GREETINGS] as string[] | null | undefined) ?? [])].join("\n")),
      ...(lorebook?.pronouns ?? []),
    ],
  };
  if (lorebook && !lorebook.json) return result;
  for (const c of lorebook ? universe.loadAll() : []) {
    const lost = Object.keys(c.sillytavern).filter((k) => !(k in IN_A_BOOK) && !["position", "selective", "keysecondary"].includes(k));
    if (c.isEntry && c.rel !== ownCard && lost.length) result.notKept.push({ path: c.rel, message: `${lost.join(", ")}: only a World Info file has a place for this` });
  }
  const levels = levelsOf(bot.fields), greeting = (t: string) => (levels ? greetingWithLevel(t, levels) : t);
  const text = (key: string) => key === "first_mes" ? greeting(String(bot.fields[key] ?? "")) : key === NOTE && levels ? noteWithLevels(String(bot.fields[key] ?? ""), levels, languageOf(bot.fields)) : String(bot.fields[key] ?? "");
  const main = { name: bot.name, ...Object.fromEntries(["description", "personality", "scenario", "first_mes", "mes_example"].map((k) => [k, text(k)])) };
  const entries = lorebook && Object.values(JSON.parse(lorebook.json!).entries as Record<string, Meta>).map(toBookEntry);
  const shared = entries && shareWorld(universe, { file, fields: bot.fields }, universe.loadAll(), withOff, sealOf(entries), given);
  // SillyTavern replaces the world of the same name: without a card, it must not take the place of the whole one.
  const world = universe.config().name, bookName = ownCard === undefined ? world : `${world} for ${bot.name}`;
  const { name: played, description } = personaOf(bot.fields), persona = { name: played, description: filledPersona(description) };
  const character = {
    ...main, // the first version of the format, read by other tools
    spec: "chara_card_v2", spec_version: "2.0",
    data: {
      ...main,
      creator_notes: creatorNotes(bot.fields, !forJanitor), system_prompt: text("system_prompt"), post_history_instructions: text("post_history_instructions"),
      alternate_greetings: ((bot.fields[GREETINGS] as string[] | null | undefined) ?? []).map(greeting), tags: tagsWithLanguage(bot.fields), creator: text("creator"), character_version: text("character_version"),
      // 4 messages before the end, as the system: the defaults of SillyTavern.
      extensions: { ...(text(NOTE).trim() && { depth_prompt: { prompt: text(NOTE), depth: 4, role: "system" } }), ...((persona.name || persona.description) && { [PERSONA_EXTENSION]: persona }), ...(shared && { [EXTENSION]: shared }) },
      ...(entries?.length && { character_book: { name: bookName, extensions: {}, entries } }),
    },
  };
  const json = JSON.stringify(character, null, 2) + "\n", image = bot.image ? readFileSync(imagePath(universe, file)) : noImage();
  return { ...result, json, png: { fileName: result.fileName.replace(/\.json$/, ".png"), data: withCharacter(image, json).toString("base64") } };
}
