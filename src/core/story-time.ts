/**
 * The time of the story, which the bot writes at the top of each reply: [Day 3, Saturday, evening]. An experimental feature.
 * A card can wait for a part of the day or a day of the week, and can draw one of several texts for each day, such as the weather.
 * It works like the levels, see levels.ts: the lorebook reads the newest line. Also used by the page.
 */
import { languageName } from "./bot-language.js";

export const WHEN = "when", DAILY = "daily";
/** Places in DAYS and PARTS, as a card has them. */
export interface When { parts?: string[]; days?: string[] }
export interface Draw { text: string; /** How often, next to the others. 1 without it. */ weight?: number }

export const PARTS = ["morning", "afternoon", "evening", "night"];
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** Every language is read, whatever the one that the bot is asked for: a world can have bots in both. */
const PART_WORDS = [["morning", "matin"], ["afternoon", "après-midi", "apres-midi"], ["evening", "soir"], ["night", "nuit"]];
const DAY_WORDS = [["Monday", "lundi"], ["Tuesday", "mardi"], ["Wednesday", "mercredi"], ["Thursday", "jeudi"], ["Friday", "vendredi"], ["Saturday", "samedi"], ["Sunday", "dimanche"]];
export const TIME_WORDS = { days: DAY_WORDS, parts: PART_WORDS };
const MAX_TEXTS = 50, MAX_WEIGHT = 20, MAX_LENGTH = 2000;

const isListOf = (v: unknown, known: string[]) => v === undefined || (Array.isArray(v) && v.length > 0 && v.every((x) => known.includes(x)) && new Set(v).size === v.length);
export const isWhen = (v: unknown): v is When => typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length > 0 && Object.keys(v).every((k) => k === "parts" || k === "days")
  && isListOf((v as When).parts, PARTS) && isListOf((v as When).days, DAYS);
export const isDaily = (v: unknown): v is Draw[] => Array.isArray(v) && v.length > 0 && v.length <= MAX_TEXTS && v.every((d) => typeof d === "object" && d !== null && typeof d.text === "string" && d.text.length <= MAX_LENGTH
  && (d.weight === undefined || (Number.isInteger(d.weight) && d.weight >= 1 && d.weight <= MAX_WEIGHT)));
/** Those with something in them. */
export const drawsOf = (daily: Draw[] | undefined) => (daily ?? []).filter((d) => d.text.trim()).map((d) => ({ text: d.text.trim(), weight: d.weight ?? 1 }));

/** When a card comes up, in words. */
export function whenText({ parts, days }: When): string {
  const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`);
  return [days && `on ${list(DAYS.filter((d) => days.includes(d)))}`, parts && `in the ${list(PARTS.filter((p) => parts.includes(p)))}`].filter(Boolean).join(", ").replace("in the night", "at night");
}

const oneOf = (words: string[][], known: string[], wanted?: string[]) => `(?:${words.filter((_, i) => !wanted || wanted.includes(known[i]!)).flat().join("|")})`;
/** A line of this time. What a bot adds after it, such as an hour, is let through. No slash in it: it would end a key of SillyTavern. */
const line = ({ parts, days }: When = {}, day = "\\d+") => `\\[\\s*(?:Day|Jour)\\s*0*${day}\\s*,\\s*${oneOf(DAY_WORDS, DAYS, days)}\\s*,\\s*${oneOf(PART_WORDS, PARTS, parts)}\\s*(?:,[^\\]\\x01]*)?\\]`;
/** Matches a text, the newest message first as SillyTavern has it, whose first line of the time is this one. */
const gateOf = (own: string) => `(?:(?!${line()})[\\s\\S])*${own}`;
export const timeGate = (when: When) => gateOf(line(when));

/** After these days, the draws of SillyTavern start again. */
export const CYCLE = 30;
const LAST_DAY = 999;
/** For a day from 1 to CYCLE, and those that share its draw. Without any line, the story is at its first day. */
export function dayGate(day: number): string {
  const days = Array.from({ length: Math.ceil(LAST_DAY / CYCLE) }, (_, i) => day + i * CYCLE).join("|"), own = gateOf(line({}, `(?:${days})`));
  return day === 1 ? `(?:${own}|(?![\\s\\S]*${line()}))` : own;
}

export interface StoryTime { day: number; weekday: string; part: string }
/** The time in the newest line of these messages, given from the oldest to the newest. */
export function timeIn(messages: string[]): StoryTime | undefined {
  for (const text of messages.toReversed()) {
    const [, day, weekday, part] = new RegExp(line().replace("\\d+", "(\\d+)").replace(/\(\?:(Monday)/, "($1").replace(/\(\?:(morning)/, "($1"), "i").exec(text) ?? [];
    const is = (words: string[][], said: string) => words.findIndex((w) => w.some((x) => x.toLowerCase() === said.toLowerCase()));
    if (day && weekday && part) return { day: Number(day), weekday: DAYS[is(DAY_WORDS, weekday)]!, part: PARTS[is(PART_WORDS, part)]! };
  }
  return undefined;
}
/** Without a time, a card that waits for one stays out. */
export const isNow = (when: When | undefined, time: StoryTime | undefined) => !when || (time !== undefined && (!when.parts || when.parts.includes(time.part)) && (!when.days || when.days.includes(time.weekday)));

/** The text of a day. `dice` is a number from 0 to 1, always the same for this day. */
export function drawn(draws: { text: string; weight: number }[], dice: number): string {
  let left = dice * draws.reduce((sum, d) => sum + d.weight, 0);
  for (const d of draws) if ((left -= d.weight) < 0) return d.text;
  return draws.at(-1)?.text ?? "";
}

/** What the bot has to write, in its language when it is one of these. No real time in the form: SillyTavern can be set to look for keys in such a text. */
export function timeRule(language?: string): string {
  return language === "fr"
    ? "Commence ta réponse par une ligne à part, qui dit à quel moment se passe la scène, sous cette forme : [Jour numéro, jour de la semaine, moment]. Le moment est matin, après-midi, soir ou nuit, rien d'autre. "
      + "Garde le moment de ta dernière ligne, sauf si la scène a avancé depuis. Le temps ne recule jamais. Après une nuit vient le matin du jour suivant, avec le numéro et le jour de la semaine qui suivent. "
      + "S'il n'y a pas encore de ligne, c'est le Jour 1, au moment qui convient à la scène. N'en parle jamais dans l'histoire."
    : "Begin your reply with one line alone that says when the scene happens, in this form: [Day number, weekday, part of the day]. The part of the day is morning, afternoon, evening or night, nothing else. "
      + "Keep the time of your last line, unless the scene has moved on since. Time never goes back. After a night comes the morning of the next day, with the next number and the next weekday. "
      + "If there is no such line yet, it is Day 1, at the moment that fits the scene. Never speak of this line in the story."
      + (!language || language === "en" ? "" : ` Write this line in English. The rest of your reply stays in ${languageName(language)}.`);
}
