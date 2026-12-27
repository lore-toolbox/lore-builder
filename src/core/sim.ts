import { type Card, tokens } from "./card.js";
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
  /** The entry also has a script or a special mode, which is not simulated. */
  scripted: boolean;
}

/** Finds a key of the card in a text. */
export function patternOf(key: string, card: Card): RegExp {
  let pattern = key.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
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

/** Which entries a message triggers, and why. */
export function simulate(text: string, cards: Card[]): { hits: SimHit[]; total: number } {
  const hits: SimHit[] = [];
  for (const c of ordered(cards)) {
    const calls = isOn(c, cards) && callsOf(c, (k) => matches(k, text, c));
    if (calls) hits.push({ path: c.rel, name: c.name, tokens: tokens(render(c, cards)), ...calls, constant: c.constant, scripted: c.isScripted });
  }
  return { hits, total: hits.reduce((sum, h) => sum + (h.triggered ? h.tokens : 0), 0) };
}
