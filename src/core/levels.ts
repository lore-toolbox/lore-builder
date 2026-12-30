/**
 * The levels of a story, such as Strangers, Friends, Close. An experimental feature: without it the page hides them, and the exports stay the same.
 * The bot ends each reply with a line such as [Bond: Friends], and the lorebook only lets a card in from a level up.
 * Also used by the page. What SillyTavern does with these keys is in its public/scripts/world-info.js (version 1.20.1).
 */
import { languageName } from "./bot-language.js";

export const LEVELS = "levels";

export interface Level { name: string; /** What leads to it. */ leads?: string; /** How the character is once there. */ behavior?: string }
export interface Levels { label: string; list: Level[] }
/** On a card: only from this level of this bot. */
export interface FromLevel { bot: string; from: string }

/** What does not fit in a line such as [Bond: Friends], or that SillyTavern would replace. */
const UNSAFE = /[[\]{}<>\n\r]/;
const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Why these levels cannot be used, for the user. Undefined if they can. */
export function levelsProblem(v: unknown): string | undefined {
  const { label, list } = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  if (!Array.isArray(list) || !list.length || list.some((l) => typeof l !== "object" || l === null)) return "Levels must be a list.";
  const names = list.map((l) => clean(l.name));
  if (!clean(label) || UNSAFE.test(clean(label)) || clean(label).includes(":")) return "Give the levels a label, such as Bond, without brackets or a colon.";
  if (names.some((n) => !n || UNSAFE.test(n))) return "Give each level a name, without brackets.";
  if (names.some((n, i) => names.findIndex((o) => same(o, n)) !== i)) return "Two levels have the same name.";
  if (list.some((l) => ["leads", "behavior"].some((k) => l[k] !== undefined && typeof l[k] !== "string"))) return "The sentences of a level must be texts.";
  return undefined;
}

/** The levels of a bot. Undefined without any, or if they cannot be used. */
export function levelsOf(fields: Record<string, unknown>): Levels | undefined {
  const v = fields[LEVELS];
  if (v === undefined || v === null || levelsProblem(v)) return undefined;
  const { label, list } = v as { label: string; list: Level[] };
  return { label: clean(label), list: list.map((l) => ({ name: clean(l.name), ...(clean(l.leads) && { leads: clean(l.leads) }), ...(clean(l.behavior) && { behavior: clean(l.behavior) }) })) };
}

export const indexOfLevel = ({ list }: Levels, name: string) => list.findIndex((l) => same(l.name, name));
export const statusLine = ({ label, list }: Levels, i: number) => `[${label}: ${list[i]!.name}]`;

// A slash ends a key of SillyTavern that is a regular expression, so it is written another way.
const escape = (s: string) => s.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&").replaceAll("/", "\\x2f");
const START = (label: string) => `\\[\\s*${escape(label)}\\s*:`;

/** A line with one of the levels. One with anything else says nothing, as a reply without a line. */
const line = ({ label, list }: Levels, from = 0, to = list.length - 1) => `${START(label)}\\s*(?:${list.slice(from, to + 1).map((l) => escape(l.name)).join("|")})\\s*\\]`;
/** Matches a text, the newest message first as SillyTavern has it, whose first status line has one of these levels. An older one further on says nothing. */
const gate = (levels: Levels, from: number, to?: number) => `(?:(?!${line(levels)})[\\s\\S])*${line(levels, from, to)}`;

/** How many messages back the line is looked for: a bot that forgets it for some replies keeps its level. */
export const LEVEL_DEPTH = 20;

/** The key of SillyTavern for a level: that one or a later one, or only that one. */
export const levelKey = (levels: Levels, i: number, only = false) => `/^${gate(levels, i, only ? i : undefined)}/i`;
/** The key of SillyTavern for a chat where no line says the level. */
export const noLevelKey = (levels: Levels) => `/^(?![\\s\\S]*${line(levels)})/i`;

export interface KeyOptions { wholeWords: boolean; isCaseSensitive: boolean; /** Asks for this level too. */ from?: number; /** Only in this many of the newest messages. */ within?: number }

/**
 * A key that also asks for the level, or that stays in the newest messages when the entry searches further for the level.
 * It finds the key as SillyTavern does, in matchKeys: a single word between characters that are not of a word, or else the text anywhere.
 */
export function keyFromLevel(key: string, levels: Levels, { wholeWords, isCaseSensitive, from, within }: KeyOptions): string {
  const own = /^\/([\s\S]+?)\/([gimsuy]*)$/.exec(key), isRegex = own && !/(^|[^\\])\//.test(own[1]!);
  // Not ^, which the flag m would let match at any line.
  const start = from === undefined ? "" : `(?<![\\s\\S])(?=${gate(levels, from)})[\\s\\S]*?`;
  // SillyTavern puts \x01 before each message. The count comes after the key, so that it is only done where the key is.
  const end = within === undefined ? "" : `(?<=(?<![\\s\\S])(?:\\x01[^\\x01]*){1,${within}})`;
  if (isRegex) return `/${start}(?:${own[1]})${end}/${own[2]!.replace("y", "")}`;
  // Its macros, such as {{user}}, are replaced before it is read.
  const text = key.trim().split(/(\{\{[^{}]*\}\})/).map((part, n) => (n % 2 ? part : escape(part))).join("");
  return `/${start}${wholeWords && !/\s/.test(key.trim()) ? `(?<!\\w)${text}(?!\\w)` : text}${end}/${isCaseSensitive ? "" : "i"}`;
}

/** The level in the newest status line of these messages, given from the oldest to the newest. -1 without one. */
export function levelIn(levels: Levels, messages: string[]): number {
  const text = messages.toReversed().join("\n");
  return levels.list.findIndex((_, i) => new RegExp(`^${gate(levels, i, i)}`, "i").test(text));
}

/**
 * What the bot is told, in its language when it is one of these: an order in another language can change the one of its reply.
 * The rule is in the bot. The reminder comes near the end of the chat at each reply: without it, a model forgets the line, or copies the last one.
 */
interface Sentences {
  rule(label: string, names: string, first: string): string;
  leads: string;
  /** What leads to a level when its author does not say it. */
  moment: string;
  next(now: string, name: string, leads: string, then: string): string;
  last(now: string): string;
  lost(label: string, names: string): string;
}
const ENGLISH: Sentences = {
  // The form has no real level in it: SillyTavern can be set to look for keys in this note too.
  rule: (label, names, first) => `End every reply with one line alone, in this form: [${label}: level]. It says where things stand between {{char}} and {{user}}. `
    + `The levels, in this order: ${names}. Start at ${first}. Before you write the line, look again at what just happened: if what leads to the next level has happened, go to that level. If not, keep the same one. `
    + "Go up one level at a time, never two in the same scene. "
    + "Write this line even when you stop to wait for {{user}}, and never speak of it in the story.",
  leads: "What leads to a level:", moment: "a real moment between {{char}} and {{user}} brings them there",
  next: (now, name, leads, then) => `Until now: ${now}. The next level is ${name}. What leads to it: ${leads}\nEnd your reply with one line alone. Before you write it, reread what just happened, your reply included. If this has happened, write ${then}. If not, write ${now}.`,
  last: (now) => `End your reply with this line alone: ${now}`,
  lost: (label, names) => `End your reply with one line alone, in this form: [${label}: level]. Choose the level that fits what already happened in the story, one of these: ${names}.`,
};
const FRENCH: Sentences = {
  rule: (label, names, first) => `Finis chacune de tes réponses par une ligne à part, sous cette forme : [${label}: niveau]. Elle dit où en sont {{char}} et {{user}}. `
    + `Les niveaux, dans cet ordre : ${names}. Commence à ${first}. Avant d'écrire la ligne, relis ce qui vient de se passer : si ce qui mène au niveau suivant est arrivé, passe à ce niveau. Sinon, garde le même. `
    + "Monte d'un seul niveau à la fois, jamais deux dans la même scène. "
    + "Écris cette ligne même quand tu t'arrêtes pour attendre {{user}}, et n'en parle jamais dans l'histoire.",
  leads: "Ce qui mène à un niveau :", moment: "un vrai moment entre {{char}} et {{user}} les y amène",
  next: (now, name, leads, then) => `Jusqu'ici : ${now}. Le niveau suivant est ${name}. Ce qui y mène : ${leads}\nTermine ta réponse par une ligne seule. Avant de l'écrire, relis ce qui vient de se passer, ta réponse comprise. Si c'est arrivé, écris ${then}. Sinon, écris ${now}.`,
  last: (now) => `Termine ta réponse par cette ligne seule : ${now}`,
  lost: (label, names) => `Termine ta réponse par une ligne seule, sous cette forme : [${label}: niveau]. Choisis le niveau qui correspond à ce qui s'est déjà passé dans l'histoire, parmi : ${names}.`,
};
const sentencesIn = (language?: string) => (language === "fr" ? FRENCH : ENGLISH);
const namesOf = ({ list }: Levels) => list.map((l) => l.name).join(", ");
/** An order in English must not make the bot leave its own language. */
const staysIn = (language?: string) => (!language || language === "en" || language === "fr" ? "" : ` The rest of your reply stays in ${languageName(language)}.`);

/** What the bot is told when it is at a level. Without one, no line says it yet, or any more. */
export function reminderOf(levels: Levels, i: number | undefined, language?: string): string {
  const say = sentencesIn(language), after = i === undefined ? undefined : levels.list[i + 1];
  return (i === undefined ? say.lost(levels.label, namesOf(levels)) : after ? say.next(statusLine(levels, i), after.name, after.leads ?? `${say.moment}.`, statusLine(levels, i + 1)) : say.last(statusLine(levels, i)))
    + staysIn(language);
}

const withRule = (rule: string, title: string, note: string, { list }: Levels) => {
  const leads = list.filter((l) => l.leads).map((l) => `- ${l.name}: ${l.leads}`);
  return [rule + (leads.length ? `\n${title}\n${leads.join("\n")}` : ""), note.trim()].filter(Boolean).join("\n\n");
};
/** The Character's Note with what the bot has to do. It comes first, so that what the note says last, often to leave the floor, stays last. */
export function noteWithLevels(note: string, levels: Levels, language?: string): string {
  const say = sentencesIn(language);
  return withRule(say.rule(levels.label, namesOf(levels), levels.list[0]!.name) + staysIn(language), say.leads, note, levels);
}
/** Whether this note is the one of the author with the rule, also as version 0.8 wrote it in the images that people have. */
export function isNoteWithLevels(text: string, note: string, levels: Levels, language?: string): boolean {
  const old = `End every reply with one line alone, in this form: [${levels.label}: level]. It says where things stand between {{char}} and {{user}}. `
    + `The levels, in this order: ${namesOf(levels)}. Start at ${levels.list[0]!.name}, then keep the level of your previous reply. `
    + "Go to the next one only after a real moment between {{char}} and {{user}}, one level at a time, never two in the same scene. "
    + "Write this line even when you stop to wait for {{user}}, and never speak of it in the story.";
  return text === noteWithLevels(note, levels, language) || text === withRule(old, ENGLISH.leads, note, levels);
}

/** A first message with the line of the first level, unless its author wrote one: the bot goes on from there. */
export const greetingWithLevel = (text: string, levels: Levels) =>
  !text.trim() || new RegExp(START(levels.label), "i").test(text) ? text : `${text.trimEnd()}\n\n${statusLine(levels, 0)}`;
