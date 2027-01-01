/**
 * The levels of a story, such as Strangers, Friends, Close.
 * The bot ends each reply with a line such as [Bond: Friends], and the lorebook only lets a card in from a level up.
 * Also used by the page. What SillyTavern does with these keys is in its public/scripts/world-info.js (version 1.20.1).
 */
import { languageName } from "./bot-language.js";

export const LEVELS = "levels";

export interface Level { name: string; /** What leads to it. */ leads?: string; /** What makes the story go back from it to a lower one. */ drops?: string; /** How the character is once there. */ behavior?: string }
export interface Levels { label: string; list: Level[]; /** The name of the level where the story starts. Missing: the first one. */ start?: string; /** How many messages a level holds, at least, before the next one is offered. Only in SillyTavern. */ pace?: number }
/** The longest pace: the messages are searched that far back. */
export const MAX_PACE = 300;
/** On a card: only from this level of this bot. */
export interface FromLevel { bot: string; from: string }

/** What does not fit in a line such as [Bond: Friends], or that SillyTavern would replace. */
const UNSAFE = /[[\]{}<>\n\r]/;
const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Why these levels cannot be used, for the user. Undefined if they can. */
export function levelsProblem(v: unknown): string | undefined {
  const { label, list, pace } = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  if (!Array.isArray(list) || !list.length || list.some((l) => typeof l !== "object" || l === null)) return "Levels must be a list.";
  const names = list.map((l) => clean(l.name));
  if (!clean(label) || UNSAFE.test(clean(label)) || clean(label).includes(":")) return "Give the levels a label, such as Bond, without brackets or a colon.";
  if (names.some((n) => !n || UNSAFE.test(n))) return "Give each level a name, without brackets.";
  if (names.some((n, i) => names.findIndex((o) => same(o, n)) !== i)) return "Two levels have the same name.";
  if (list.some((l) => ["leads", "drops", "behavior"].some((k) => l[k] !== undefined && typeof l[k] !== "string"))) return "The sentences of a level must be texts.";
  if (pace !== undefined && !isPace(pace)) return `The number of messages between two levels goes from 1 to ${MAX_PACE}.`;
  return undefined;
}
const isPace = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_PACE;

/** The levels of a bot. Undefined without any, or if they cannot be used. */
export function levelsOf(fields: Record<string, unknown>): Levels | undefined {
  const v = fields[LEVELS];
  if (v === undefined || v === null || levelsProblem(v)) return undefined;
  const { label, list, start, pace } = v as { label: string; list: Level[]; start?: unknown; pace?: number }, at = list.findIndex((l) => same(l.name, clean(start)));
  return { label: clean(label), ...(at > 0 && { start: clean(list[at]!.name) }), ...(pace !== undefined && { pace }), list: list.map((l) => ({ name: clean(l.name), ...(clean(l.leads) && { leads: clean(l.leads) }), ...(clean(l.drops) && { drops: clean(l.drops) }), ...(clean(l.behavior) && { behavior: clean(l.behavior) }) })) };
}

export const indexOfLevel = ({ list }: Levels, name: string) => list.findIndex((l) => same(l.name, name));
/** Where the story starts. */
export const startOf = (levels: Levels) => (levels.start === undefined ? 0 : Math.max(0, indexOfLevel(levels, levels.start)));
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

/** For a level: that one or a later one, or only that one. */
export const levelGate = (levels: Levels, i: number, only = false) => gate(levels, i, only ? i : undefined);
/** The same, as a key of SillyTavern. */
export const levelKey = (levels: Levels, i: number, only = false) => `/^${levelGate(levels, i, only)}/i`;
/** After this level, the newest one, a higher one further back: the story went down from it. */
const fallen = (levels: Levels, i: number) => `${gate(levels, i, i)}[\\s\\S]*${line(levels, i + 1)}`;
/**
 * This level for as many messages as the pace asks: its line is that far back, with no other level since.
 * SillyTavern puts \x01 before each message, and what it adds after them has no line of a level in it.
 */
function settled(levels: Levels, i: number): string {
  const others = levels.list.filter((_, n) => n !== i), no = others.length ? `(?!${line({ ...levels, list: others })})` : "";
  return `(?:\\x01(?:${no}[^\\x01])*){${levels.pace}}(?=\\x01)(?:${no}[\\s\\S])*${line(levels, i, i)}`;
}
/** Which reminder a bot needs. `dropped`: the story went down to its level. `held`: it is too early for the next one. `fell`: both. */
export type Moment = "usual" | "dropped" | "held" | "fell";
/** The reminders of a level, each with its key of SillyTavern: one of them comes, never two. */
export function momentKeys(levels: Levels, i: number): [Moment, string][] {
  const isHere = gate(levels, i, i);
  if (i === levels.list.length - 1) return [["usual", `/^${isHere}/i`]];
  const pairs = (start: string, still: Moment, down: Moment): [Moment, string][] => [[still, `/^${start}(?!${fallen(levels, i)})${isHere}/i`], [down, `/^${start}${fallen(levels, i)}/i`]];
  return levels.pace ? [...pairs(`(?=${settled(levels, i)})`, "usual", "dropped"), ...pairs(`(?!${settled(levels, i)})`, "held", "fell")] : pairs("", "usual", "dropped");
}
/** How far back the reminders look: a drop, or the start of a level, has to be seen once the pace is over. */
export const reminderDepth = (levels: Levels) => LEVEL_DEPTH + (levels.pace ?? 0);
/** The key of SillyTavern for a chat where no line says the level. */
export const noLevelKey = (levels: Levels) => `/^(?![\\s\\S]*${line(levels)})/i`;

export interface KeyOptions { wholeWords: boolean; isCaseSensitive: boolean; /** Also asks for this, from the start of the messages, see gate. */ gate?: string; /** Only in this many of the newest messages. */ within?: number }

/**
 * A key that also asks for the level or the time of the story, or that stays in the newest messages when the entry searches further for them.
 * It finds the key as SillyTavern does, in matchKeys: a single word between characters that are not of a word, or else the text anywhere.
 */
export function keyBehind(key: string, { wholeWords, isCaseSensitive, gate, within }: KeyOptions): string {
  const own = /^\/([\s\S]+?)\/([gimsuy]*)$/.exec(key), isRegex = own && !/(^|[^\\])\//.test(own[1]!);
  // Not ^, which the flag m would let match at any line.
  const start = gate === undefined ? "" : `(?<![\\s\\S])(?=${gate})[\\s\\S]*?`;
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

/** The level that these messages say, given from the oldest to the newest, and which reminder it needs. */
export function momentIn(levels: Levels, messages: string[]): { at: number; moment: Moment } {
  const far = messages.slice(-reminderDepth(levels)), text = far.toReversed().map((m) => `\x01${m}`).join("\n"), at = levelIn(levels, far);
  const moment = at < 0 ? undefined : momentKeys(levels, at).find(([, key]) => new RegExp(key.slice(1, -2), "i").test(text));
  return { at, moment: moment?.[0] ?? "usual" };
}

/**
 * What the bot is told, in its language when it is one of these: an order in another language can change the one of its reply.
 * The rule is in the bot. The reminder comes near the end of the chat at each reply: without it, a model forgets the line, or copies the last one.
 */
interface Sentences {
  rule(label: string, names: string, first: string): string;
  /** The rule of versions 0.9 and 0.10, in the images that people have. */
  before(label: string, names: string, first: string): string;
  leads: string;
  /** What leads to a level when its author does not say it. */
  moment: string;
  /** What makes a level drop when its author does not say it. */
  harm: string;
  /** What leads back up after a drop. */
  amends: string;
  now(line: string): string;
  /** For the replies after a drop: neither what came before it nor what caused it counts any more. */
  dropped: string;
  /** Before the pace is over. */
  held: string;
  next(name: string, leads: string): string;
  drops(what: string): string;
  /** What to write. `up` and `downs` are lines, the nearest one first. */
  end(now: string, up: string | undefined, downs: string[]): string;
  last(now: string): string;
  lost(label: string, names: string): string;
}
const ENGLISH: Sentences = {
  // The form has no real level in it: SillyTavern can be set to look for keys in this note too.
  rule: (label, names, first) => `End every reply with one line alone, in this form: [${label}: level]. It says where things stand between {{char}} and {{user}}. `
    + `The levels, in this order: ${names}. Start at ${first}. Before you write the line, look again at what just happened: if what leads to the next level has happened, go to that level. If not, keep the same one. `
    + "Go up one level at a time, never two in the same scene. "
    + "Something serious that {{user}} does to {{char}} makes the level drop at once, by one or more. Teasing, a small quarrel or a bad mood does not. After a drop, what happened before it no longer counts. "
    + "Write this line even when you stop to wait for {{user}}, and never speak of it in the story.",
  before: (label, names, first) => `End every reply with one line alone, in this form: [${label}: level]. It says where things stand between {{char}} and {{user}}. `
    + `The levels, in this order: ${names}. Start at ${first}. Before you write the line, look again at what just happened: if what leads to the next level has happened, go to that level. If not, keep the same one. `
    + "Go up one level at a time, never two in the same scene. "
    + "Write this line even when you stop to wait for {{user}}, and never speak of it in the story.",
  leads: "What leads to a level:", moment: "a real moment between {{char}} and {{user}} brings them there",
  harm: "{{user}} does something serious to {{char}}, such as violence, a grave insult or a betrayal, or treats {{char}} again as at an earlier level, as if nothing had changed between them. Not teasing, a small quarrel or a bad mood",
  amends: "{{user}} truly makes up for it, by acts. A few words of apology are not enough",
  now: (line) => `Until now: ${line}.`,
  dropped: "The level went down not long ago. What made it drop has already counted: only something new can lower it again. What happened before the drop no longer counts.",
  held: "It is too early to go up a level, whatever has happened.",
  next: (name, leads) => `The next level is ${name}. What leads to it: ${leads}`,
  drops: (what) => `What makes the level drop: ${what}`,
  end: (now, up, downs) => "End your reply with one line alone. Before you write it, reread what just happened, your reply included. "
    + (downs.length ? `If what makes the level drop has happened, ${downs.length > 1 ? `write at once the one that now fits: ${downs.join(" or ")}` : `write ${downs[0]} at once`}. ` : "")
    + (up ? `If ${downs.length ? "what leads to the next level" : "this"} has happened, write ${up}. ` : "") + `If not, write ${now}.`,
  last: (now) => `End your reply with this line alone: ${now}`,
  lost: (label, names) => `End your reply with one line alone, in this form: [${label}: level]. Choose the level that fits what already happened in the story, one of these: ${names}.`,
};
const FRENCH: Sentences = {
  rule: (label, names, first) => `Finis chacune de tes réponses par une ligne à part, sous cette forme : [${label}: niveau]. Elle dit où en sont {{char}} et {{user}}. `
    + `Les niveaux, dans cet ordre : ${names}. Commence à ${first}. Avant d'écrire la ligne, relis ce qui vient de se passer : si ce qui mène au niveau suivant est arrivé, passe à ce niveau. Sinon, garde le même. `
    + "Monte d'un seul niveau à la fois, jamais deux dans la même scène. "
    + "Un acte grave de {{user}} envers {{char}} fait baisser le niveau aussitôt, d'un ou de plusieurs. Une taquinerie, une petite dispute ou une mauvaise humeur, non. Après une baisse, ce qui s'est passé avant ne compte plus. "
    + "Écris cette ligne même quand tu t'arrêtes pour attendre {{user}}, et n'en parle jamais dans l'histoire.",
  before: (label, names, first) => `Finis chacune de tes réponses par une ligne à part, sous cette forme : [${label}: niveau]. Elle dit où en sont {{char}} et {{user}}. `
    + `Les niveaux, dans cet ordre : ${names}. Commence à ${first}. Avant d'écrire la ligne, relis ce qui vient de se passer : si ce qui mène au niveau suivant est arrivé, passe à ce niveau. Sinon, garde le même. `
    + "Monte d'un seul niveau à la fois, jamais deux dans la même scène. "
    + "Écris cette ligne même quand tu t'arrêtes pour attendre {{user}}, et n'en parle jamais dans l'histoire.",
  leads: "Ce qui mène à un niveau :", moment: "un vrai moment entre {{char}} et {{user}} les y amène",
  harm: "{{user}} commet un acte grave envers {{char}}, comme une violence, une insulte grave ou une trahison, ou traite de nouveau {{char}} comme à un niveau d'avant, comme si rien n'avait changé entre eux. Pas une taquinerie, une petite dispute ou une mauvaise humeur",
  amends: "{{user}} se rattrape vraiment, par des actes. Quelques mots d'excuse ne suffisent pas",
  now: (line) => `Jusqu'ici : ${line}.`,
  dropped: "Le niveau a baissé il y a peu. Ce qui l'a fait baisser a déjà compté : seul un nouvel acte peut le faire baisser encore. Ce qui s'est passé avant la baisse ne compte plus.",
  held: "Il est trop tôt pour monter d'un niveau, quoi qu'il soit arrivé.",
  next: (name, leads) => `Le niveau suivant est ${name}. Ce qui y mène : ${leads}`,
  drops: (what) => `Ce qui fait baisser le niveau : ${what}`,
  end: (now, up, downs) => "Termine ta réponse par une ligne seule. Avant de l'écrire, relis ce qui vient de se passer, ta réponse comprise. "
    + (downs.length ? `Si ce qui fait baisser le niveau est arrivé, écris aussitôt ${downs.length > 1 ? `celle qui convient maintenant : ${downs.join(" ou ")}` : downs[0]}. ` : "")
    + (up ? `Si ${downs.length ? "ce qui mène au niveau suivant est" : "c'est"} arrivé, écris ${up}. ` : "") + `Sinon, écris ${now}.`,
  last: (now) => `Termine ta réponse par cette ligne seule : ${now}`,
  lost: (label, names) => `Termine ta réponse par une ligne seule, sous cette forme : [${label}: niveau]. Choisis le niveau qui correspond à ce qui s'est déjà passé dans l'histoire, parmi : ${names}.`,
};
const sentencesIn = (language?: string) => (language === "fr" ? FRENCH : ENGLISH);
const namesOf = ({ list }: Levels) => list.map((l) => l.name).join(", ");
/** An order in English must not make the bot leave its own language. */
const staysIn = (language?: string) => (!language || language === "en" || language === "fr" ? "" : ` The rest of your reply stays in ${languageName(language)}.`);

/** What the bot is told when it is at a level. Without one, no line says it yet, or any more. */
export function reminderOf(levels: Levels, i: number | undefined, language?: string, moment: Moment = "usual"): string {
  const say = sentencesIn(language), { list } = levels;
  if (i === undefined) return say.lost(levels.label, namesOf(levels)) + staysIn(language);
  const now = statusLine(levels, i), isHeld = moment === "held" || moment === "fell", isDropped = moment === "dropped" || moment === "fell", next = isHeld ? undefined : list[i + 1], lower = list.slice(0, i).map((_, n) => statusLine(levels, n)).reverse();
  if (!next && !lower.length) return (isHeld ? `${say.held}\n` : "") + say.last(now) + staysIn(language);
  return [
    [say.now(now), isDropped && say.dropped, isHeld && say.held, next && say.next(next.name, isDropped ? `${say.amends}.` : next.leads ?? `${say.moment}.`)].filter(Boolean).join(" "),
    ...(lower.length ? [say.drops(list[i]!.drops ?? `${say.harm}.`)] : []),
    say.end(now, next && statusLine(levels, i + 1), lower),
  ].join("\n") + staysIn(language);
}

const withRule = (rule: string, title: string, note: string, { list }: Levels) => {
  const leads = list.filter((l) => l.leads).map((l) => `- ${l.name}: ${l.leads}`);
  return [rule + (leads.length ? `\n${title}\n${leads.join("\n")}` : ""), note.trim()].filter(Boolean).join("\n\n");
};
/** The Character's Note with what the bot has to do. It comes first, so that what the note says last, often to leave the floor, stays last. */
export function noteWithLevels(note: string, levels: Levels, language?: string): string {
  const say = sentencesIn(language);
  return withRule(say.rule(levels.label, namesOf(levels), levels.list[startOf(levels)]!.name) + staysIn(language), say.leads, note, levels);
}
/** Whether this note is the one of the author with the rule, also as an earlier version wrote it in the images that people have. */
export function isNoteWithLevels(text: string, note: string, levels: Levels, language?: string): boolean {
  const old = `End every reply with one line alone, in this form: [${levels.label}: level]. It says where things stand between {{char}} and {{user}}. `
    + `The levels, in this order: ${namesOf(levels)}. Start at ${levels.list[0]!.name}, then keep the level of your previous reply. `
    + "Go to the next one only after a real moment between {{char}} and {{user}}, one level at a time, never two in the same scene. "
    + "Write this line even when you stop to wait for {{user}}, and never speak of it in the story.";
  const say = sentencesIn(language), before = say.before(levels.label, namesOf(levels), levels.list[0]!.name) + staysIn(language);
  return text === noteWithLevels(note, levels, language) || text === withRule(before, say.leads, note, levels) || text === withRule(old, ENGLISH.leads, note, levels);
}

/** A first message with the line of the level where the story starts, unless its author wrote one: the bot goes on from there. */
export const greetingWithLevel = (text: string, levels: Levels) =>
  !text.trim() || new RegExp(START(levels.label), "i").test(text) ? text : `${text.trimEnd()}\n\n${statusLine(levels, startOf(levels))}`;
