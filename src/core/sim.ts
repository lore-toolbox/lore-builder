import { type Card, type Meta, tokens } from "./card.js";
import { countsAlone, shortForm, WITHOUT_ACCENTS } from "./accents.js";
import type { Levels } from "./levels.js";
import { indexOfLevel, levelIn, levelsOf } from "./levels.js";
import { isNow, type StoryTime, timeIn, whenText } from "./story-time.js";
import { isOn, ordered, render } from "./export.js";

export interface SimHit {
  path: string;
  name: string;
  tokens: number;
  /** false: a key matched, but the secondary keys block the entry. */
  triggered: boolean;
  keys: string[];
  secondary: string[];
  constant: boolean;
  /** In %, when it is not sure to come up: it is not in the total. */
  chance?: number;
  /** The entry also has a script or a special mode, which is not simulated. */
  scripted: boolean;
  /** The level that the card waits for, when it is what blocks it. */
  level?: string;
  /** The same, for the time of the story. */
  when?: string;
}

/** What the story lacks for a card. Undefined if it can come up. */
export type Lacks = (card: Card) => { level: string } | { when: string } | undefined;
/** Without a level, a card that waits for one stays out. */
export const noLevel: Lacks = (card) => (card.level ? { level: card.level.from } : undefined);
/** At this level of this bot. */
export const atLevel = (bot: { file: string; fields: Meta }, index: number): Lacks => {
  const levels = levelsOf(bot.fields);
  return (card) => { const from = card.level?.bot === bot.file && levels ? indexOfLevel(levels, card.level.from) : -1; return !card.level || (from >= 0 && from <= index) ? undefined : { level: card.level.from }; };
};
/** At the level that these messages say, the newest last. */
export const levelSaid = (bot: { file: string; fields: Meta }, messages: string[]): Lacks => {
  const levels: Levels | undefined = levelsOf(bot.fields);
  return atLevel(bot, levels ? levelIn(levels, messages) : -1);
};

/** The same, and only at this time. */
export const atTime = (lacks: Lacks, time: StoryTime | undefined): Lacks => (card) => lacks(card) ?? (isNow(card.when, time) ? undefined : { when: whenText(card.when!) });

/** Finds a key of the card in a text, also without its accents. */
export function patternOf(key: string, card: Card): RegExp {
  const isAlone = card.keys.includes(key) || countsAlone(card.logic), short = card.meta[WITHOUT_ACCENTS] === false || !isAlone ? undefined : shortForm(key);
  const forms = [key, ...(short === undefined ? [] : [short])].map((k) => k.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"));
  let pattern = short === undefined ? forms[0]! : `(?:${forms.join("|")})`;
  if (card.meta.matchWholeWords ?? true) pattern = `(?<![\\p{L}\\p{N}_])${pattern}(?![\\p{L}\\p{N}_])`;
  return new RegExp(pattern, card.meta.case_sensitive ? "u" : "iu");
}

/** Whether a key of the card comes up in a text. */
export const matches = (key: string, text: string, card: Card) => patternOf(key, card).test(text);

/** Which of its keys call a card, given those that come up. Undefined if nothing calls it. `triggered` is false when its secondary keys block it. */
export function callsOf(card: Card, comesUp: (key: string) => boolean): Pick<SimHit, "keys" | "secondary" | "triggered"> | undefined {
  const keys = card.keys.filter(comesUp);
  if (!keys.length && !card.constant) return undefined;
  const secondary = card.secondary.filter(comesUp);
  const triggered = card.constant || !card.secondary.length || {
    and_any: secondary.length > 0, not_any: secondary.length === 0,
    and_all: secondary.length === card.secondary.length, not_all: secondary.length < card.secondary.length,
  }[card.logic];
  return { keys, secondary, triggered };
}

const chanceOf = (c: Card) => (typeof c.meta.probability === "number" ? c.meta.probability : 100);

/** Which entries a message triggers, and why. Without more, the time of the story is the one that the text says. */
export function simulate(text: string, cards: Card[], lacks = atTime(noLevel, timeIn([text]))): { hits: SimHit[]; total: number } {
  const hits: SimHit[] = [];
  for (const c of ordered(cards)) {
    const calls = isOn(c, cards) && callsOf(c, (k) => matches(k, text, c));
    const missing = calls && lacks(c);
    if (calls) hits.push({ path: c.rel, name: c.name, tokens: tokens(render(c, cards)), ...calls, ...(missing && { triggered: false, ...missing }), constant: c.constant, ...(chanceOf(c) < 100 && { chance: chanceOf(c) }), scripted: c.isScripted });
  }
  return { hits, total: hits.reduce((sum, h) => sum + (h.triggered && h.chance === undefined ? h.tokens : 0), 0) };
}
