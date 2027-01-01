import { isByChance, needsScript } from "./chance.js";
import { type Card, compare, DEFAULTS, LOGIC, LoreError, type Meta, sameValue, tokens } from "./card.js";
import { LINKS, linksOf, sentenceOf } from "./links.js";
import { lint, type Problem } from "./lint.js";
import { idProblems } from "./ids.js";
import { isOfType, LIST, typeOf } from "./sections.js";
import { recordExport } from "./sync.js";
import { ancestorsOf } from "./tree.js";
import { type Universe, writeAtomic } from "./universe.js";

const byRank = (a: Card, b: Card) => a.rank - b.rank || compare(a.name, b.name);

/** The enabled cards directly inside a card, in list order. For the world, the cards directly in its sections. */
export const childrenOf = (card: Card, cards: Card[]) =>
  cards.filter((c) => c.enabled && (card.isWorld ? c.isListed && !c.parent : c.parent === card.rel)).sort(byRank);

/** The cards that contain this one, the closest first. */
export const parentsOf = (card: Card, cards: Card[]): Card[] =>
  ancestorsOf(card.rel).flatMap((path) => cards.find((c) => c.rel === path) ?? []);

/** Whether the entry can trigger. A card that is off turns off everything inside it, without changing their own switch. */
export const isOn = (card: Card, cards: Card[]) => card.enabled && parentsOf(card, cards).every((c) => c.enabled);

/** Whether part of the text is generated, so that an exported text must not replace it. */
export const isGenerated = (card: Card) => LIST.test(card.body);

/** What to tell instead of a link that the model does not get. */
export type Silent = "off" | "level" | "chance" | "gone" | "empty";
/** The sentence of a link. A card that the model must not know, or not yet, is never named: it can be a secret. */
export function sentenceFor(card: Card, link: { to: string; text: string }, cards: Card[]): { sentence: string } | { silent: Silent } {
  const other = cards.find((c) => c.rel === link.to);
  if (!other) return { silent: "gone" };
  if (!isOn(other, cards)) return { silent: "off" };
  if (other.level && !sameValue(other.level, card.level)) return { silent: "level" };
  if (isByChance(other)) return { silent: "chance" };
  const sentence = sentenceOf(card, other, link.text);
  return sentence ? { sentence } : { silent: "empty" };
}

/** The sentences of the links of a card, that end its text. One that its text already has is not repeated. */
function linkLines(card: Card, cards: Card[]): string {
  const lines = card.text.split("\n").map((l) => l.trim());
  return [...new Set(linksOf(card.meta).flatMap((l) => { const said = sentenceFor(card, l, cards); return "sentence" in said && !lines.includes(said.sentence) ? [said.sentence] : []; }))].join("\n");
}

/**
 * The list each placeholder of the card stands for: the cards inside it, or only those of one type, under the name
 * of their type. LINKS is for the sentences of its links, if any. With a single type, a text just above the placeholder is already its heading.
 */
export function listsOf(card: Card, cards: Card[]): Record<string, string> {
  const lists: Record<string, string> = {}, inside = isGenerated(card) ? childrenOf(card, cards) : [];
  for (const m of card.text.matchAll(new RegExp(LIST, "gi"))) {
    const [placeholder, type] = m;
    if (placeholder in lists) continue;
    const groups = new Map<string, { rank: number; lines: string[] }>();
    for (const c of inside) {
      // A list would tell what has to wait for a level, or for its chance.
      if (c.level || isByChance(c) || (type !== undefined && !isOfType(c.tags, type))) continue;
      const { label, rank } = typeOf(c.tags), group = groups.get(label) ?? { rank, lines: [] };
      group.lines.push(c.summary ? `- ${c.name}: ${c.summary}` : `- ${c.name}`);
      groups.set(label, group);
    }
    const above = /([^\n]+)\n?$/.exec(card.text.slice(0, m.index))?.[1]?.trim();
    const hasHeading = groups.size === 1 && above && !above.endsWith("}}");
    lists[placeholder] = [...groups].sort(([a, x], [b, y]) => x.rank - y.rank || compare(a, b))
      .flatMap(([label, { lines }]) => (hasHeading ? lines : [`${label}:`, ...lines])).join("\n");
  }
  const links = card.isEntry ? linkLines(card, cards) : "";
  if (links) lists[LINKS] = links;
  return lists;
}

/** The text sent to the model, with {{children}} replaced with its list, and the sentences of the links at the end. */
export function render(card: Card, cards: Card[]): string {
  let { text } = card;
  const { [LINKS]: links, ...lists } = listsOf(card, cards);
  for (const [placeholder, list] of Object.entries(lists)) text = text.replaceAll(placeholder, () => list);
  return links ? `${text.trimEnd()}\n\n${links}` : text;
}

/** The lorebook entries, in export order. */
export function ordered(cards: Card[]): Card[] {
  return cards.filter((c) => c.isEntry)
    .sort((a, b) => (a.order === b.order ? 0 : a.order - b.order) || compare(a.rel, b.rel));
}

export function toJson(card: Card, position: number, cards: Card[]): Meta {
  const entry: Meta = {
    ...card.janitor,
    ...Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, k in card.meta ? card.meta[k] : v])),
    // On JanitorAI, a script brings it, see janitor-script.ts. In the lorebook too, it would come twice, or too early.
    ...((!isOn(card, cards) || needsScript(card)) && { enabled: false }),
    // Without a text of its own, its texts for each day are in the script, and an entry with nothing in it could be refused.
    content: render(card, cards) || card.name, name: card.name, tags: card.tags,
    key: card.allKeys, keysRaw: card.keysRaw,
    keysecondary: card.allSecondary, keysecondaryRaw: card.secondaryRaw,
    selectiveLogic: LOGIC.indexOf(card.logic),
    priority: card.meta.priority ?? position,
    insertion_order: card.meta.insertion_order ?? position * 100,
  };
  if (card.id) entry.id = card.id; // otherwise JanitorAI assigns the id on upload
  return Object.fromEntries(Object.entries(entry).sort(([a], [b]) => compare(a, b)));
}

export interface BuildResult {
  /** The exported JSON, missing if the build failed. */
  json?: string;
  count: number;
  /** How many of the entries are off: drafts, disabled cards and what is inside them. */
  disabled: number;
  tokens: number;
  /** The cards that are off there, because a script brings them, see janitor-script.ts. */
  inScript: string[];
  errors: Problem[];
  /** Changed or missing ids: they block the build unless acceptIds is set. */
  idErrors: Problem[];
  /** Cards still waiting for an id from JanitorAI. */
  withoutId: string[];
}

export function build(universe: Universe, acceptIds = false): BuildResult {
  const cards = universe.loadAll();
  const errors = lint(cards, universe.config()).filter((p) => p.level === "error");
  const { changed, gone } = idProblems(cards, universe.knownIds());
  const idErrors = acceptIds ? [] : [...changed, ...gone];
  const entries = ordered(cards).map((c, i) => toJson(c, i + 1, cards));
  const result: BuildResult = {
    count: entries.length, disabled: cards.filter((c) => c.isEntry && !isOn(c, cards)).length, errors, idErrors,
    tokens: entries.reduce((sum, e) => sum + tokens(e.content as string), 0),
    inScript: cards.filter((c) => c.isEntry && needsScript(c) && isOn(c, cards)).map((c) => c.rel),
    withoutId: cards.filter((c) => c.isEntry && !c.id).map((c) => c.rel),
  };
  if (errors.length || idErrors.length) return result;
  if (!entries.length) throw new LoreError("No card has a text: nothing to export.");
  result.json = JSON.stringify(entries, null, 2) + "\n";
  writeAtomic(universe.out, result.json);
  universe.saveIds(cards);
  recordExport(universe, ordered(cards).map((c, i) => {
    const lists = listsOf(c, cards);
    return { path: c.rel, entry: entries[i]!, ...(Object.keys(lists).length > 0 && { lists }) };
  }));
  return result;
}
