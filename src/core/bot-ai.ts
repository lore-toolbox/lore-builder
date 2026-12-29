/** Writing with AI for a bot: how its chat starts. It is only a suggestion, nothing is written here. */
import { namingKeys } from "./chance.js";
import { type AiContext, type AiSettings, complete, excerpt } from "./ai.js";
import { NOTE } from "./bot-fields.js";
import { listBots } from "./bots.js";
import { LoreError, type Meta, tokens } from "./card.js";
import { render } from "./export.js";
import { languageIn } from "./languages.js";
import { mentionFinder } from "./mentions.js";
import { isOfType } from "./sections.js";
import type { Universe } from "./universe.js";

/** `fields`: the unsaved changes of the page. Without `language`, it is the one of the world, and an empty one follows the bot. */
export interface BotAiRequest { file: string; field: string; fields?: Meta; idea?: string; language?: string }
export interface BotSuggestion { text: string; /** The answer reached the limit before the end of the text. */ cut: boolean }

const FIELDS: Record<string, { name: string; rules: string }> = {
  scenario: {
    name: "scenario",
    rules: `The scenario says where and how the chat takes place. The model gets it with every message.

- One to three plain sentences, in the third person and the present tense: the place, the moment, why the two of them meet, and what is at stake if something is.
- It may say who {{user}} is and what brought them there. It never says what they do, say or feel from then on.
- No dialogue, no actions between asterisks, and no description of {{char}} that is already in the other fields.`,
  },
  first_mes: {
    name: "first message",
    rules: `The first message is what {{char}} posts to open the chat. It sets the tone and the length of all the replies.

- Begin in the middle of a small, concrete moment that fits the scenario: what {{char}} does, one or two things to see, hear or smell, then their own words.
- Their voice must be recognizable from the first line, as the description and the examples have it.
- Actions and narration go between asterisks, *like this*, and speech between double quotes. If the current text does it another way, keep that way.
- Between 60 and 180 words, unless the request says otherwise.
- Never write what {{user}} says, does, thinks or feels, not even a nod. End where {{user}} has a reason to answer: a question, a gesture that waits, a choice.`,
  },
};

/** How many of the cards that are mentioned go along. */
const MENTIONED = 12;
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function partsOf(universe: Universe, { file, field, fields }: BotAiRequest) {
  const kind = Object.hasOwn(FIELDS, field) ? FIELDS[field]! : undefined, bot = listBots(universe).bots.find((b) => b.file === file);
  if (!kind) throw new LoreError("AI does not write this field.");
  if (!bot) throw new LoreError("This bot is no longer there.");
  const now: Meta = { ...bot.fields, ...fields };
  return { kind, now, name: text(now.name) || bot.name, current: text(now[field]) };
}

/** The bot, the card of the world, and a few words on the cards that the bot or the request mentions. Never the private notes. */
export function botAiContext(universe: Universe, request: BotAiRequest): AiContext {
  const { kind, now, name, current } = partsOf(universe, request), { field } = request;
  const cards = universe.load().cards.filter((c) => !c.isDraft), world = cards.find((c) => c.isWorld);
  const others = [["Description", "description"], ["Personality", "personality"], ["Scenario", "scenario"], ["First message", "first_mes"], ["Examples of dialogue", "mes_example"], ["Note", NOTE]]
    .filter(([, key]) => key !== field && text(now[key!])).map(([label, key]) => `${label}:\n${text(now[key!])}`);
  const find = mentionFinder(cards.filter((c) => !c.isWorld).map((c) => ({ path: c.rel, name: c.name, keys: namingKeys(c) })), universe.config().genericKeys);
  // What the bot is about is in its own fields: its card would say it twice.
  const isOwn = (card: { name: string; tags: string[] }) => card.name.trim().toLowerCase() === name.toLowerCase() && isOfType(card.tags, "character");
  const mentioned = find([text(request.idea), current, text(now.scenario), text(now.description), text(now.first_mes)].join("\n\n")).map((p) => cards.find((c) => c.rel === p)!).filter((c) => !isOwn(c)).slice(0, MENTIONED);
  const all = [
    ...(world ? [`The world, ${world.name}:\n${render(world, cards) || "(no text)"}`] : []),
    ...(mentioned.length ? [`What is mentioned:\n${mentioned.map((c) => `- ${c.name}: ${excerpt(render(c, cards)) || c.summary || "(no text)"}`).join("\n")}`] : []),
    `The character, {{char}}:\nName: ${name}`, ...others,
    `The current ${kind.name}:\n<text>\n${current || "(empty)"}\n</text>`,
  ].join("\n\n");
  return { names: [name, ...(world ? [world.name] : [])], mentioned: mentioned.map((c) => c.name), text: all, tokens: tokens(all) };
}

export async function suggestBotText(universe: Universe, settings: AiSettings, request: BotAiRequest, signal?: AbortSignal): Promise<BotSuggestion> {
  const { kind, now, current } = partsOf(universe, request), idea = text(request.idea);
  const language = request.language === undefined ? universe.config().language : languageIn(request.language);
  if (request.language && !language) throw new LoreError("Give the language by its name only, such as French.");
  // Without an idea, the rest of the bot is enough for a first draft.
  if (!idea && current) throw new LoreError("Say what to change first.");
  if (!idea && !text(now.description)) throw new LoreError("Say what you want first, or write the description of the bot.");
  const rule = language ? `Write in ${language}, whatever the language of the request and of the other fields. If the current text is in another language, translate it.`
    : `Write in the language of ${current ? "the current text" : text(now.description) ? "the description" : "the request"}.`;
  const { text: answer, cut } = await complete(settings, [
    { role: "system", content: `You write one field of a character for roleplay: its ${kind.name}. A person plays {{user}}, and a chat model plays {{char}}.

${kind.rules}
- Agree with the other fields and with the world. They are context: do not repeat them.
- Be concrete, and avoid clichés.
- Write {{char}} and {{user}} exactly so, with their braces, where a name is needed. Keep every other {{…}} of the current text as it is.
- ${rule} Names of people and places stay as they are.
- If the current text is not empty, change only what the request is about.

Reply in this form, without a title, a comment or a code block:
<text>
the new ${kind.name}
</text>` },
    { role: "user", content: `${botAiContext(universe, request).text}\n\nThe request:\n${idea || `Write a ${kind.name} that suits this character.`}${language ? `\n\nWrite in ${language}.` : ""}` },
  ], "none", signal);
  const plain = /^```\w*\n([\s\S]*?)\n```$/.exec(answer)?.[1] ?? answer, whole = /<text>([\s\S]*?)<\/text>/i.exec(plain)?.[1];
  return { text: (whole ?? plain.replace(/<\/?text>/gi, "")).trim(), cut: cut && whole === undefined };
}
