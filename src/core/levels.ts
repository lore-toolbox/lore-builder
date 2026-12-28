/**
 * The levels of a story, such as Strangers, Friends, Close. An experimental feature: without it the page hides them, and the exports stay the same.
 * The bot ends each reply with a line such as [Bond: Friends], and the lorebook only lets a card in from a level up.
 * Also used by the page. What SillyTavern does with these keys is in its public/scripts/world-info.js (version 1.20.1).
 */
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

/**
 * Matches a text, the newest message first as SillyTavern has it, whose first status line has one of these levels.
 * An older line further on says nothing, and neither does the name of a level inside another one.
 */
const gate = ({ label, list }: Levels, from: number, to = list.length - 1) =>
  `(?:(?!${START(label)})[\\s\\S])*${START(label)}\\s*(?:${list.slice(from, to + 1).map((l) => escape(l.name)).join("|")})\\s*\\]`;

/** The key of SillyTavern for a level: that one or a later one, or only that one. */
export const levelKey = (levels: Levels, i: number, only = false) => `/^${gate(levels, i, only ? i : undefined)}/i`;

/**
 * A key that also asks for the level, for an entry whose secondary keys are already used. It finds the key as SillyTavern does,
 * in matchKeys: a single word between characters that are not of a word, or else the text anywhere.
 */
export function keyFromLevel(key: string, levels: Levels, i: number, { wholeWords, isCaseSensitive }: { wholeWords: boolean; isCaseSensitive: boolean }): string {
  const own = /^\/([\s\S]+?)\/([gimsuy]*)$/.exec(key), isRegex = own && !/(^|[^\\])\//.test(own[1]!);
  // Not ^, which the flag m would let match at any line.
  const start = `(?<![\\s\\S])(?=${gate(levels, i)})[\\s\\S]*?`;
  if (isRegex) return `/${start}(?:${own[1]})/${own[2]!.replace("y", "")}`;
  // Its macros, such as {{user}}, are replaced before it is read.
  const text = key.trim().split(/(\{\{[^{}]*\}\})/).map((part, n) => (n % 2 ? part : escape(part))).join("");
  return `/${start}${wholeWords && !/\s/.test(key.trim()) ? `(?:^|\\W)${text}(?:$|\\W)` : text}/${isCaseSensitive ? "" : "i"}`;
}

/** The level in the newest status line of these messages, given from the oldest to the newest. -1 without one. */
export function levelIn(levels: Levels, messages: string[]): number {
  const text = messages.toReversed().join("\n");
  return levels.list.findIndex((_, i) => new RegExp(`^${gate(levels, i, i)}`, "i").test(text));
}

/** The Character's Note with what the bot has to do. It comes first, so that what the note says last, often to leave the floor, stays last. */
export function noteWithLevels(note: string, levels: Levels): string {
  const { label, list } = levels, leads = list.filter((l) => l.leads).map((l) => `${l.name}: ${l.leads}`);
  // The form has no real level in it: SillyTavern can be set to look for keys in this note too.
  const rule = `End every reply with one line alone, in this form: [${label}: level]. It says where things stand between {{char}} and {{user}}. `
    + `The levels, in this order: ${list.map((l) => l.name).join(", ")}. Start at ${list[0]!.name}, then keep the level of your previous reply. `
    + "Go to the next one only after a real moment between {{char}} and {{user}}, one level at a time, never two in the same scene. "
    + "Write this line even when you stop to wait for {{user}}, and never speak of it in the story."
    + (leads.length ? `\nWhat leads to a level:\n${leads.map((l) => `- ${l}`).join("\n")}` : "");
  return [rule, note.trim()].filter(Boolean).join("\n\n");
}

/** A first message with the line of the first level, unless its author wrote one: the bot goes on from there. */
export const greetingWithLevel = (text: string, levels: Levels) =>
  !text.trim() || new RegExp(START(levels.label), "i").test(text) ? text : `${text.trimEnd()}\n\n${statusLine(levels, 0)}`;
