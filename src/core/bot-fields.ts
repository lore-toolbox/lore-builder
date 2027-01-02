/** The fields of a bot, shared with the page. Same names and order as the character panel of SillyTavern. */
export interface BotField { key: string; label: string; hint: string; group: "main" | "more"; rows: number; always?: boolean; start?: { button: string; text: string } }

/** SillyTavern keeps it apart, as a "depth prompt". */
export const NOTE = "character_note";

/** Only in this tool: they are exported in the notes of the creator. */
export const PERSONA = "recommended_persona", PERSONA_NAME = "recommended_persona_name", SETTINGS = "recommended_settings";

const OUTLINE = ["Name", "Age", "Appearance", "Background", "Languages", "Personality"];
/** What to fill in for a persona. Its name has a field of its own. */
export const PERSONA_OUTLINE = OUTLINE.slice(1).map((label) => `${label}: `).join("\n");

/** A persona without the lines of the outline that nobody filled in. */
export function filledPersona(text: string): string {
  const lines = text.split("\n"), label = (line = "") => OUTLINE.find((l) => line.trimStart().startsWith(`${l}:`));
  return lines.filter((line, i) => {
    const own = label(line);
    if (!own || line.trim() !== `${own}:`) return true;
    const next = lines.slice(i + 1).find((l) => l.trim());
    return next !== undefined && !label(next); // its text is on the next line
  }).join("\n").trim();
}

/** The name and the description of the persona. Before version 0.12 both were in one text, often with its name on the first line. */
export function personaOf(fields: Record<string, unknown>): { name: string; description: string } {
  const name = String(fields[PERSONA_NAME] ?? "").trim(), description = String(fields[PERSONA] ?? "");
  const first = name ? undefined : /^\s*Name:[^\S\n]*(\S[^\n]*?)[^\S\n]*(?:\n|$)/.exec(description);
  return first && first[1]!.length <= 100 ? { name: first[1]!, description: description.slice(first[0].length) } : { name, description };
}
/** To read it in one piece. */
export function personaText(fields: Record<string, unknown>): string {
  const { name, description } = personaOf(fields), text = filledPersona(description);
  return [name && `Name: ${name}`, text].filter(Boolean).join("\n");
}

/** A note that suits most bots, for their author to adapt. */
export const STARTER_NOTE = "Let {{char}} talk: their own words lead, with light narration around them. Closeness grows slowly, over many scenes. "
  + "Small new details keep the story alive. Never repeat the pattern of the last replies; when a scene has run its course, let it end naturally and drift into the next one. "
  + "As soon as {{user}} is asked something, meets someone or has to act, end the reply there and wait. Never write what {{user}} says or does.";

/** `always`: part of every message sent to the model, as the name is. `start`: a text offered while the field is empty. */
export const BOT_FIELDS: BotField[] = [
  { key: "description", label: "Description", group: "main", rows: 12, always: true, hint: "Who the character is, body and mind. {{char}} stands for its name, {{user}} for yours." },
  { key: "first_mes", label: "First message", group: "main", rows: 8, hint: "Starts every chat, and sets the tone and length of the replies." },
  { key: "personality", label: "Personality summary", group: "main", rows: 3, always: true, hint: "A few words, optional if the description says it all." },
  { key: "scenario", label: "Scenario", group: "main", rows: 3, always: true, hint: "Where and how the chat takes place." },
  { key: NOTE, label: "Character's Note", group: "main", rows: 3, always: true, hint: "Put again near the latest messages at every reply, so the model keeps following it in a long chat. For the pace, the tone, or when to leave you the floor. Keep it short.", start: { button: "Insert a starter note", text: STARTER_NOTE } },
  { key: "mes_example", label: "Examples of dialogue", group: "main", rows: 6, hint: "Begin each example with <START> on its own line, then {{user}}: … and {{char}}: … lines." },
  { key: PERSONA_NAME, label: "Recommended persona: name", group: "main", rows: 1, hint: "" },
  { key: PERSONA, label: "Recommended persona: description", group: "main", rows: 6, hint: "Who you suggest to play, if this bot is written for someone in particular. Optional, and nobody has to follow it: SillyTavern shows it in the Creator's Notes, and the model does not get it. To play it, copy it into your own persona there.", start: { button: "Insert an outline", text: PERSONA_OUTLINE } },
  { key: SETTINGS, label: "Recommended settings for SillyTavern", group: "more", rows: 3, hint: "What suits this bot, such as the length of the replies or the model that you tried it with. Optional, and the bot must work without it. It goes in the Creator's Notes, and Lore Builder shows it when someone downloads the bot. The model does not get it." },
  { key: "system_prompt", label: "Main Prompt", group: "more", rows: 3, hint: "Replaces your own main prompt for this character. Usually empty." },
  { key: "post_history_instructions", label: "Post-History Instructions", group: "more", rows: 3, hint: "Replaces your own instructions placed after the chat. Usually empty." },
  { key: "creator_notes", label: "Creator's Notes", group: "more", rows: 3, hint: "For the people who use the bot. Not sent to the model." },
];
export const GREETINGS = "alternate_greetings";

/** What to say of a character, to start its description from. All of it is optional. */
export const SHEET: { label: string; example: string; rows: number }[] = [
  { label: "Age", example: "34", rows: 1 },
  { label: "Occupation", example: "Keeper of the lighthouse", rows: 1 },
  { label: "Appearance", example: "Tall, grey braid, a coat with too many pockets", rows: 2 },
  { label: "Personality", example: "Patient, dry humor, hates being thanked", rows: 2 },
  { label: "Habits", example: "Counts the boats, talks to the gulls", rows: 2 },
];
/** As text, one line for each that was filled in: from then on, it is a description like any other. */
export const sheetText = (values: string[]) => SHEET.flatMap(({ label }, i) => { const value = (values[i] ?? "").trim().replace(/\s+/g, " "); return value ? [`${label}: ${value}`] : []; }).join("\n");
