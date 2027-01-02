/**
 * A short chat with a bot, to see how it works with the lorebook. Nothing is saved.
 * The prompt follows the one of SillyTavern for a chat model, with its default settings (openai.js and world-info.js,
 * version 1.20.1). It stays an approximation: a preset, an extension or another app sends something else.
 */
import { createHash } from "node:crypto";
import { type AiSettings, complete, isReady, type Message } from "./ai.js";
import { NOTE } from "./bot-fields.js";
import { languageOf } from "./bot-language.js";
import { listBots, ownCardOf } from "./bots.js";
import { isByChance, positionOf } from "./chance.js";
import { type Card, LoreError, tokens } from "./card.js";
import { isOn, ordered, render } from "./export.js";
import { greetingWithLevel, LEVEL_DEPTH, levelIn, levelsOf, momentIn, noteWithLevels, reminderOf } from "./levels.js";
import { drawn, drawsOf, timeIn, timeRule } from "./story-time.js";
import { atTime, type Lacks, levelSaid, simulate } from "./sim.js";
import type { Universe } from "./universe.js";

export interface TryMessage { isUser: boolean; text: string }
/** `you` is the name of the user, and `persona` what is said of them. `depth` is how many of the last messages are searched for keys. */
export interface TryRequest { file: string; messages: TryMessage[]; you?: string; persona?: string; depth?: number; chain?: boolean; /** The events by chance that are going on. The others do not come up. */ events?: string[] }
/** `by`: the keys that called it, or what else did. `isBlocked`: its secondary keys kept it out. */
export interface TryCard { path: string; name: string; tokens: number; by: string; isBlocked: boolean }
export interface TryView { cards: TryCard[]; /** What is sent. */ prompt: string; tokens: number; host: string; model: string }
export interface TryAnswer extends TryView { text: string; cut: boolean; /** The estimated size of the answer. */ answered: number }

const MAIN = "Write {{char}}'s next reply in a fictional chat between {{char}} and {{user}}.";
/** How far before the end the Character's Note goes, and an entry that asks for a depth without saying which. */
const DEPTH = 4;
const AFTER = 1, AT_DEPTH = 4;
const MAX_ROUNDS = 10;

interface Found { card: Card; by: string }

/** The cards that these messages trigger, in the order of the export, and those that are blocked. */
function triggered(cards: Card[], own: string | undefined, lines: string[], count: number, depth: number, chain: boolean, lacks: Lacks, events: string[]): { found: Found[]; blocked: Found[] } {
  const all = new Map<string, Found>(), blocked = new Map<string, Found>();
  const look = (text: string, from?: string) => {
    const fresh: Card[] = [];
    for (const hit of simulate(text, cards, lacks).hits) {
      const card = cards.find((c) => c.rel === hit.path)!, by = from ? `${hit.keys.join(", ")}, in the text of ${from}` : hit.constant ? "always there" : hit.keys.join(", ");
      if (isByChance(card) || card.rel === own || all.has(card.rel) || card.meta.probability === 0 || Number(card.meta.minMessages ?? 0) > count) continue;
      if (!hit.triggered) { blocked.set(card.rel, blocked.get(card.rel) ?? { card, by }); continue; }
      all.set(card.rel, { card, by });
      fresh.push(card);
    }
    return fresh;
  };
  const going = cards.filter((c) => c.isEntry && isByChance(c) && events.includes(c.rel) && isOn(c, cards));
  for (const card of going) all.set(card.rel, { card, by: "you made it happen" });
  let fresh = [...going, ...look(depth > 0 ? lines.slice(-depth).join("\n") : "")];
  for (let round = 0; chain && fresh.length && round < MAX_ROUNDS; round++) fresh = fresh.flatMap((c) => look(render(c, cards), c.name));
  for (const path of all.keys()) blocked.delete(path);
  const order = ordered(cards).map((c) => c.rel), sorted = (m: Map<string, Found>) => [...m.values()].sort((a, b) => order.indexOf(a.card.rel) - order.indexOf(b.card.rel));
  return { found: sorted(all), blocked: sorted(blocked) };
}

/** The text that this card draws for a day: here, the same in each chat. */
function ofDay(card: Card, char: string, day: number): string {
  const draws = drawsOf(card.daily);
  return draws.length ? drawn(draws, createHash("sha256").update(`${char}|${card.rel}|${day}`).digest().readUInt32BE() / 2 ** 32) : "";
}

function prepare(universe: Universe, settings: AiSettings, request: TryRequest): { messages: Message[]; view: TryView; char: string } {
  if (!isReady(settings)) throw new LoreError("AI is not set up yet: give a provider, a key and a model in Settings.");
  const bot = listBots(universe).bots.find((b) => b.file === request.file);
  if (!bot) throw new LoreError(`${request.file} is no longer there, or cannot be read.`);
  if (!Array.isArray(request.messages) || request.messages.some((m) => typeof m?.text !== "string")) throw new LoreError("Invalid messages.");
  const { cards } = universe.load(), char = bot.name, you = (typeof request.you === "string" && request.you.trim()) || "User";
  const fill = (t: string) => t.replace(/\{\{\s*char\s*\}\}|<BOT>/gi, () => char).replace(/\{\{\s*user\s*\}\}|<USER>/gi, () => you).trim();
  const field = (key: string) => fill(String(bot.fields[key] ?? "").replace(/\r\n?/g, "\n"));
  // A character can bring its own main prompt, and put the usual one in it.
  const own = (key: string, usual: string) => (field(key) ? field(key).replace(/\{\{\s*original\s*\}\}/gi, () => fill(usual)).trim() : fill(usual));
  const levels = levelsOf(bot.fields);
  const chat = request.messages.map((m, i) => ({ role: m.isUser ? "user" as const : "assistant" as const, text: fill(levels && !i && !m.isUser ? greetingWithLevel(m.text, levels) : m.text) }));
  const lines = chat.map((m) => `${m.role === "user" ? you : char}: ${m.text}`), depth = Number.isInteger(request.depth) ? Math.max(0, request.depth!) : 2;
  const far = chat.slice(-LEVEL_DEPTH).map((m) => m.text), at = levels ? levelIn(levels, far) : -1, now = levels && levels.list[at]?.behavior, told = levels && momentIn(levels, chat.map((m) => m.text));
  const note = levels ? fill(noteWithLevels(String(bot.fields[NOTE] ?? "").replace(/\r\n?/g, "\n"), levels, languageOf(bot.fields))) : field(NOTE);
  const time = timeIn(far), hasTime = cards.some((c) => c.isEntry && (c.when || c.daily) && isOn(c, cards));
  const { found, blocked } = triggered(cards, ownCardOf(universe, request.file), lines, chat.length, depth, request.chain === true, atTime(levelSaid(bot, far), time), Array.isArray(request.events) ? request.events : []);
  const placeOf = positionOf, textOf = (c: Card) => fill([render(c, cards), ofDay(c, char, time?.day ?? 1)].filter(Boolean).join("\n"));
  const world = (isHere: (place: number) => boolean) => found.filter((f) => isHere(placeOf(f.card))).map((f) => textOf(f.card)).join("\n");
  const examples = field("mes_example").split(/<START>/i).map((e) => e.trim()).filter(Boolean).map((e) => `[Example Chat]\n${e}`);
  // SillyTavern sends each of these apart. Together, they also suit the models that only take one message of the system.
  const start = [own("system_prompt", MAIN), world((p) => p !== AFTER && p !== AT_DEPTH), fill(String(request.persona ?? "")), field("description"), field("personality"), field("scenario"),
    world((p) => p === AFTER), ...examples, "[Start a new Chat]"].filter(Boolean).join("\n\n");
  const inside = [...(note ? [{ depth: DEPTH, text: note }] : []), ...(now ? [{ depth: DEPTH, text: fill(now) }] : []), ...(told ? [{ depth: 1, text: fill(reminderOf(levels!, told.at < 0 ? undefined : told.at, languageOf(bot.fields), told.moment, told.count)) }] : []), ...(hasTime ? [{ depth: 1, text: timeRule(languageOf(bot.fields)) }] : []), ...found.filter((f) => placeOf(f.card) === AT_DEPTH).map((f) => ({ depth: Number(f.card.sillytavern.depth ?? DEPTH), text: textOf(f.card) }))];
  const messages: Message[] = [{ role: "system", content: start }];
  for (let i = 0; i <= chat.length; i++) {
    const notes = inside.filter((n) => Math.max(0, chat.length - n.depth) === i).map((n) => n.text);
    if (notes.length) messages.push({ role: "system", content: notes.join("\n") });
    if (chat[i]) messages.push({ role: chat[i]!.role, content: chat[i]!.text });
  }
  const last = own("post_history_instructions", "");
  if (last) messages.push({ role: "system", content: last });
  const cardOf = (isBlocked: boolean) => ({ card, by }: Found): TryCard => ({ path: card.rel, name: card.name, by, isBlocked, tokens: tokens(textOf(card)) });
  return { messages, char, view: {
    cards: [...found.map(cardOf(false)), ...blocked.map(cardOf(true))], tokens: messages.reduce((sum, m) => sum + tokens(m.content), 0),
    prompt: messages.map((m) => `--- ${m.role} ---\n${m.content}`).join("\n\n"), host: new URL(settings.url).host, model: settings.model,
  } };
}

/** What would be sent. Nothing is. */
export const lookAtTry = (universe: Universe, settings: AiSettings, request: TryRequest): TryView => prepare(universe, settings, request).view;

/** Sends the chat, and returns the next message of the bot. */
export async function tryBot(universe: Universe, settings: AiSettings, request: TryRequest, signal?: AbortSignal): Promise<TryAnswer> {
  const { messages, view, char } = prepare(universe, settings, request);
  if (!request.messages.at(-1)?.isUser) throw new LoreError("Write a message first.");
  const { text, cut } = await complete(settings, messages, "none", signal);
  const reply = text.startsWith(`${char}:`) ? text.slice(char.length + 1).trim() : text;
  return { ...view, text: reply, cut, answered: tokens(text) };
}
