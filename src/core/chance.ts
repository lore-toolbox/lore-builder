/**
 * An event that comes up by chance, while the story goes on. SillyTavern does it all: it rolls the dice at each reply,
 * then counts the messages for which the event lasts, and those of the pause. Nothing here is a field of our own, so
 * it goes out and comes back like the other settings. Also used by the page.
 */
import type { Meta } from "./card.js";
import { isOfType } from "./sections.js";

export const EVENT = "event";
/** A pause that no chat gets through: there is no setting for "only once". */
export const ONCE = 100_000;
/** What an event starts with. The chance is for each reply, the others are in messages. */
export const USUAL = { probability: 10, sticky: 6, cooldown: 30 };
/** Near the end of the chat, as a note of the system: it is about what happens now. */
const POSITION = 4;

interface Something { meta: Meta; tags: string[] }
const positive = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const settingsOf = (meta: Meta) => (meta.sillytavern ?? {}) as Meta;

/** An event with less than 100% of chance. The other types can have a chance too, but the story does not wait for them. */
export const isByChance = ({ meta, tags }: Something) => typeof meta.probability === "number" && meta.probability < 100 && isOfType(tags, EVENT);

/** The keys that also name the card. Those of an event by chance are the places where it happens: a text about the harbor is not about it. */
export const namingKeys = (card: Something & { keys: string[] }) => (isByChance(card) ? [] : card.keys);

/** Its place in the prompt of SillyTavern. */
export const positionOf = (card: Something) => Number(settingsOf(card.meta).position ?? (isByChance(card) ? POSITION : 0));

/**
 * In a group, SillyTavern (1.20) drops an entry that has a pause as soon as it has started, even if it should last:
 * it counts the pause from the start, and its groups leave out all that is in a pause. So the three do not go together.
 */
export function isCutShort(meta: Meta): boolean {
  const st = settingsOf(meta);
  return String(meta.inclusionGroupRaw ?? "").trim() !== "" && positive(st.sticky) > 2 && positive(st.cooldown) > 0;
}

export interface Timing {
  /** In % for each reply. With a group, it is shared. */
  chance: number;
  /** For how many replies it stays, and how many are sure to go by before it can come back. */
  lasts: number; pause: number; isOnce: boolean;
  /** The first message where it can start. */
  from: number;
}
/** For how many replies it lasts, and then stays away, in a chat between two. */
export function repliesOf(meta: Meta): { lasts: number; pause: number } {
  const st = settingsOf(meta), sticky = positive(st.sticky), cooldown = Math.ceil(positive(st.cooldown) / 2);
  // Without a duration, the pause starts with the event itself.
  return { lasts: Math.max(1, Math.ceil(sticky / 2)), pause: Math.max(0, cooldown - (sticky ? 0 : 1)) };
}

/** Whether JanitorAI needs a script for it, see janitor-script.ts. Its lorebooks have a chance, but no duration, no pause and no level. */
export function needsScript(card: Something & { level?: unknown; when?: unknown; daily?: unknown }): boolean {
  const { lasts, pause } = repliesOf(card.meta);
  return !!card.level || !!card.when || !!card.daily || (isByChance(card) && (lasts > 1 || pause > 0));
}

/** What to expect of an event, in a chat between two: a reply of the bot for each message of the user. `rivals`: the other events of its group. */
export function timingOf({ meta }: { meta: Meta }, rivals = 0): Timing {
  const { lasts: replies, pause } = repliesOf(meta), lasts = isCutShort(meta) ? 1 : replies;
  return { chance: Math.min(100, positive(meta.probability)) / (rivals + 1), lasts, pause, isOnce: positive(settingsOf(meta).cooldown) >= ONCE, from: positive(meta.minMessages) };
}

const replies = (n: number) => (n === 1 ? "1 reply" : `${n} replies`);
/** The same, in a sentence. */
export function expectation(timing: Timing): string {
  const { chance, lasts, pause, isOnce, from } = timing;
  if (!chance) return "With no chance at all, it never happens.";
  const wait = Math.max(1, Math.round(100 / chance));
  return `On average, it starts after about ${replies(wait)}${from ? `, counted from message ${from}` : ""}, and lasts ${lasts === 1 ? "for one reply" : `for ${replies(lasts)}`}. ${
    isOnce ? "Then it never comes back in the same chat." : pause ? `Then it cannot come back for ${replies(pause)}.` : "It can come back right after."}`;
}
