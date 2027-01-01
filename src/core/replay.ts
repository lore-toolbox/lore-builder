/**
 * Plays a chat again, to see which cards each reply of the bot had with it. No AI, and nothing is saved.
 * It follows SillyTavern (world-info.js, version 1.20.1), and leaves out what depends on chance or time.
 */
import { listBots, ownCardOf } from "./bots.js";
import { isByChance } from "./chance.js";
import { type Card, LoreError, tokens } from "./card.js";
import { isOn, ordered, render } from "./export.js";
import { LEVEL_DEPTH } from "./levels.js";
import { atTime, callsOf, levelSaid, noLevel, patternOf } from "./sim.js";
import { timeIn } from "./story-time.js";
import type { Universe } from "./universe.js";

export interface ReplayRequest {
  messages: { name: string; isUser: boolean; text: string }[];
  /** How many of the last messages are searched for keys. */
  depth?: number;
  /** The most tokens for the cards of one reply. Missing: no limit. */
  budget?: number;
  /** Whether the text of a card can call others. */
  chain?: boolean;
  /** The bot of the chat: its own card is left out, as in an export of the bot. */
  bot?: string;
}
/** What called a card: a key, in a message (by its place in the chat) or in the text of another card. */
export interface ReplayCall { key: string; message?: number; /** The key is only in the name of who speaks. */ isName?: boolean; card?: string }
export interface ReplayCard { path: string; calls: ReplayCall[]; /** Why it stayed out. */ out?: "blocked" | "budget" }
/** The cards that go along with one reply. `message` is the last one before it. */
export interface ReplayTurn { message: number; cards: ReplayCard[]; tokens: number }
export interface ReplaySummary {
  path: string; name: string; tokens: number; isConstant: boolean; hasKeys: boolean;
  /** For how many replies it came in, was blocked by its secondary keys, or was left out by the budget. */
  used: number; blocked: number; cut: number;
  /** For how many replies each key called it, the most frequent first. */
  keys: [key: string, count: number][];
  /** Whether something of it is not played: a script, a chance, a group, or a delay. */
  isPartial: boolean;
}
export interface ReplayView { turns: ReplayTurn[]; cards: ReplaySummary[]; bot?: string; /** The names of the events by chance, which are left out: nobody knows when they would have come up. */ events: string[] }

const MAX_ROUNDS = 10, MAX_MESSAGES = 20_000;
const numberIn = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined);

/** The messages that a reply of the bot follows. The last one of the user counts too: its reply is still to come. */
export const beforeReplies = (messages: { isUser: boolean }[]) =>
  messages.flatMap((m, i) => (i + 1 < messages.length ? !messages[i + 1]!.isUser : m.isUser) ? [i] : []);

const NOT_PLAYED = ["sticky", "cooldown", "group", "triggers", "characterFilter"];
const isPartial = (c: Card) => c.isScripted || Number(c.meta.probability ?? 100) < 100 || Boolean(c.meta.inclusionGroupRaw)
  || NOT_PLAYED.some((k) => { const v = c.sillytavern[k]; return Array.isArray(v) ? v.length > 0 : Boolean(v); });

export function replay(universe: Universe, request: ReplayRequest): ReplayView {
  const { messages } = request;
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES || messages.some((m) => typeof m?.text !== "string" || typeof m.name !== "string")) throw new LoreError("Invalid messages.");
  const depth = numberIn(request.depth) ?? 2, budget = numberIn(request.budget) || Infinity;
  const { cards } = universe.load(), { bots } = listBots(universe);
  const said = (name: string) => messages.filter((m) => !m.isUser && m.name.trim().toLowerCase() === name.trim().toLowerCase()).length;
  const main = bots.map((b) => ({ file: b.file, count: said(b.name) })).filter((b) => b.count).sort((a, b) => b.count - a.count)[0]; // the one who speaks the most
  const bot = bots.find((b) => b.file === (request.bot === undefined ? main?.file : request.bot)), own = bot && ownCardOf(universe, bot.file);
  const positions = new Map(ordered(cards).map((c, i) => [c, Number(c.meta.insertion_order ?? (i + 1) * 100)]));
  // The end of the prompt is served first when there is a budget.
  const entries = [...positions.keys()].filter((c) => c.rel !== own && isOn(c, cards) && !isByChance(c) && c.meta.probability !== 0).sort((a, b) => positions.get(b)! - positions.get(a)!);
  const texts = new Map(entries.map((c) => [c, render(c, cards)])), sizes = new Map(entries.map((c) => [c, tokens(texts.get(c)!)]));

  // Each key is searched once in each message, so that a long chat stays fast.
  type Found = { inText: Uint8Array; inName: Uint8Array };
  const known = new Map<string, Found>();
  const find = (key: string, card: Card): Found => {
    const pattern = patternOf(key, card), id = `${pattern.flags} ${pattern.source}`;
    let found = known.get(id);
    if (!found) {
      found = { inText: Uint8Array.from(messages, (m) => Number(pattern.test(m.text))), inName: Uint8Array.from(messages, (m) => Number(pattern.test(`${m.name}:`))) };
      known.set(id, found);
    }
    return found;
  };
  const places = new Map(entries.map((c) => [c, new Map([...c.keys, ...c.secondary].map((k) => [k, find(k, c)]))]));
  const inCard = new Map<string, boolean>();
  const isInCard = (key: string, card: Card, from: Card) => {
    const pattern = patternOf(key, card), id = `${from.rel}\n${pattern.flags} ${pattern.source}`;
    return inCard.get(id) ?? (inCard.set(id, pattern.test(texts.get(from)!)), inCard.get(id)!);
  };

  const summary = new Map(entries.map((c): [Card, ReplaySummary & { counts: Map<string, number> }] => [c, {
    path: c.rel, name: c.name, tokens: sizes.get(c)!, isConstant: c.constant, hasKeys: c.keys.length > 0, used: 0, blocked: 0, cut: 0, keys: [], counts: new Map(), isPartial: isPartial(c),
  }]));
  const turns = beforeReplies(messages).map((message): ReplayTurn => {
    const far = messages.slice(Math.max(0, message + 1 - LEVEL_DEPTH), message + 1).map((m) => m.text), lacks = atTime(bot ? levelSaid(bot, far) : noLevel, timeIn(far));
    const here = new Map<Card, ReplayCard>(), blocked = new Map<Card, ReplayCard>();
    let sum = 0, isFull = false;
    /** Takes the cards that these calls bring, as long as the budget allows. */
    const take = (callsFor: (card: Card) => { calls: ReplayCall[]; triggered: boolean } | undefined) => {
      const fresh: Card[] = [];
      for (const card of entries) {
        if (here.has(card) || Number(card.meta.minMessages ?? 0) > message + 1) continue;
        const found = callsFor(card);
        if (!found) continue;
        if (!found.triggered || lacks(card)) { if (!blocked.has(card)) blocked.set(card, { path: card.rel, calls: found.calls, out: "blocked" }); continue; }
        const size = sizes.get(card)!, isFree = card.sillytavern.ignoreBudget === true;
        if (!isFree && (isFull || sum + size >= budget)) { isFull = true; here.set(card, { path: card.rel, calls: found.calls, out: "budget" }); continue; }
        sum += size;
        here.set(card, { path: card.rel, calls: found.calls });
        fresh.push(card);
      }
      return fresh;
    };
    let fresh = take((card) => {
      const from = Math.max(0, message + 1 - (numberIn(card.sillytavern.scanDepth) ?? depth)), of = places.get(card)!;
      const lastIn = (key: string): ReplayCall | undefined => {
        const { inText, inName } = of.get(key)!;
        for (let i = message; i >= from; i--) if (inText[i]) return { key, message: i };
        for (let i = message; i >= from; i--) if (inName[i]) return { key, message: i, isName: true };
        return undefined;
      };
      const found = callsOf(card, (k) => lastIn(k) !== undefined);
      return found && { calls: found.keys.map((k) => lastIn(k)!), triggered: found.triggered };
    });
    for (let round = 0; request.chain === true && fresh.length && !isFull && round < MAX_ROUNDS; round++) {
      const sources = fresh;
      fresh = take((card) => {
        for (const source of sources) {
          const found = card === source ? undefined : callsOf(card, (k) => isInCard(k, card, source));
          if (found?.keys.length) return { calls: found.keys.map((key) => ({ key, card: source.name })), triggered: found.triggered };
        }
        return undefined;
      });
    }
    for (const [card, { calls, out }] of [...here, ...[...blocked].filter(([c]) => !here.has(c))]) {
      const of = summary.get(card)!;
      of[out === "blocked" ? "blocked" : out === "budget" ? "cut" : "used"]++;
      for (const key of new Set(calls.map((c) => c.key))) of.counts.set(key, (of.counts.get(key) ?? 0) + 1);
    }
    return { message, cards: [...here.values(), ...[...blocked].filter(([c]) => !here.has(c)).map(([, r]) => r)], tokens: sum };
  });
  return {
    turns, events: cards.filter((c) => c.isEntry && isByChance(c) && isOn(c, cards)).map((c) => c.name), ...(bot && { bot: bot.name }),
    cards: [...summary.values()].map(({ counts, ...of }) => ({ ...of, keys: [...counts].sort((a, b) => b[1] - a[1]) })).sort((a, b) => b.used - a.used || a.name.localeCompare(b.name)),
  };
}
