/** A chat exported by SillyTavern, and how a fact goes into a text. Also used by the page. */
import { headingsIn, LIST } from "./sections.js";

export interface ChatMessage { name: string; isUser: boolean; text: string }
/** `id` stays the same when the file is renamed. `hidden` counts the messages that SillyTavern hides from the model: they are left out. */
export interface Chat { name: string; id?: string; messages: ChatMessage[]; hidden: number }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Reads a JSONL file: a first line about the chat (chat_metadata), then one message per line.
 * Undefined if it is something else, such as the plain text that SillyTavern can also export: it does not say who the user is.
 */
export function readChat(text: string, fileName = ""): Chat | undefined {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim()).map((l): unknown => { try { return JSON.parse(l); } catch { return undefined; } }).filter(isObject);
  const said = lines.filter((l) => typeof l.mes === "string" && "is_user" in l && String(l.mes).trim());
  if (!said.length) return undefined;
  const meta = lines[0]!.chat_metadata, id = isObject(meta) && typeof meta.integrity === "string" ? meta.integrity : undefined;
  const seen = said.filter((l) => l.is_system !== true);
  return {
    name: fileName.replace(/\.jsonl$/i, "").trim() || "chat", ...(id && { id }), hidden: said.length - seen.length,
    messages: seen.map((l) => ({ name: typeof l.name === "string" ? l.name.trim() : "", isUser: l.is_user === true, text: String(l.mes).replace(/\r\n?/g, "\n").trim() })),
  };
}

/** Something to write in a text. `replaces` is a passage of it, word for word, that is no longer true. `section` is a heading. */
export interface Fact { text: string; replaces?: string; section?: string }

const escape = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

/** Where a passage is in a text, whatever its spaces and line breaks. Never across a list. */
export function findPassage(text: string, passage: string): { start: number; end: number } | undefined {
  const words = passage.trim().split(/\s+/).filter(Boolean);
  if (!words.length || LIST.test(passage)) return undefined;
  const m = new RegExp(words.map(escape).join("\\s+")).exec(text);
  return m ? { start: m.index, end: m.index + m[0].length } : undefined;
}

/** Adds a line after `before`, as one more item if it ends with a list of items. */
const after = (before: string, text: string) => {
  const bullet = /(?:^|\n)([-*•] )[^\n]*$/.exec(before)?.[1];
  return !before ? text : bullet ? `${before}\n${bullet}${text}` : `${before}\n\n${text}`;
};

/** Writes a fact in a text: in the place of what it replaces, or at the end of its section, or at the end. Nothing else changes. */
export function placeFact(body: string, { text, replaces, section }: Fact): string {
  const now = body.trimEnd(), fact = text.trim();
  if (!fact) return body;
  const old = replaces && findPassage(now, replaces);
  if (old) return now.slice(0, old.start) + fact + now.slice(old.end);
  const title = section?.replace(/^#+\s*/, "").trim().toLowerCase(), headings = [...now.matchAll(/^#{1,6}[ \t]+(.*?)[ \t]*$/gm)];
  const i = title ? headings.findIndex((h) => h[1]!.toLowerCase() === title) : -1;
  if (i >= 0) {
    const end = headings[i + 1]?.index ?? now.length, start = headings[i]!.index + headings[i]![0].length;
    const own = now.slice(start, end).trim(), rest = now.slice(end);
    return `${now.slice(0, start)}\n${own ? after(own, fact) : fact}${rest && `\n\n${rest}`}`;
  }
  if (title && headingsIn(now).size) return `${now}\n\n## ${section!.replace(/^#+\s*/, "").trim()}\n${fact}`;
  // A list of cards stays at the end, with the line that introduces it.
  const list = /(?:^|\n\n)((?:(?!\n\n)[\s\S])*\{\{\s*children[^{}]*\}\})$/i.exec(now);
  if (list && !headings.length) { const above = now.slice(0, list.index).trimEnd(); return `${above ? after(above, fact) : fact}\n\n${list[1]}`; }
  return after(now, fact);
}
