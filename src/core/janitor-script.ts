/**
 * What the lorebooks of JanitorAI cannot do, as a script of the type Advanced that its author pastes there: how long an event lasts,
 * its pause, and the levels of a story. Tried on their site on 2026-12-29. What such a script gets there:
 * the number of messages, the date of the first one, which each chat has of its own, and the last 3 messages, with those of the bot.
 * It keeps nothing from one message to the next. So it plays the dice again from the start of the chat each time,
 * with numbers that only depend on the date of the chat, the event and the reply.
 */
import { basename, join } from "node:path";
import { languageOf } from "./bot-language.js";
import { listBots } from "./bots.js";
import { type Card, LOGIC } from "./card.js";
import { isByChance, needsScript, ONCE, repliesOf } from "./chance.js";
import { isOn, ordered, render } from "./export.js";
import { countedReminder, countsOf, indexOfLevel, type Levels, levelsOf, noteWithLevels, reminderOf, startOf, stepsOf } from "./levels.js";
import { janitorScriptFile } from "./names.js";
import { languageOfAll } from "./sillytavern.js";
import { DAYS, drawsOf, PARTS, TIME_WORDS, timeRule } from "./story-time.js";
import { type Universe, writeAtomic } from "./universe.js";

/** Replies. A single stretch of the chat for an event tied to a place that only happens once, and the pause of one that waits for a level. */
const STRETCH = 10, LONG_PAUSE = 30;

/** What has to be in the script: the cards that are off in the lorebook, and the bots that need one of their own, for their levels. */
export interface ScriptNeeds { cards: string[]; /** Of these cards. */ names: string[]; bots: { file: string; name: string }[] }
export interface ScriptResult { fileName: string; script: string; /** Without anything in it, there is nothing to paste. */ isEmpty: boolean; /** What does not go as in SillyTavern. */ notes: { path: string; message: string }[] }

/** Undefined when the lorebook does it all. */
export function scriptNeeds(universe: Universe, cards = universe.loadAll()): ScriptNeeds | undefined {
  const inside = cards.filter((c) => c.isEntry && isOn(c, cards) && needsScript(c));
  const bots = listBots(universe).bots.filter((b) => levelsOf(b.fields)).map(({ file, name }) => ({ file, name }));
  return inside.length || bots.length ? { cards: inside.map((c) => c.rel), names: inside.map((c) => c.name), bots } : undefined;
}

/** The script for a bot. Without one, for any bot without levels: it only has the events. */
export function janitorScript(universe: Universe, file?: string): ScriptResult {
  const cards = universe.loadAll(), bot = file === undefined ? undefined : listBots(universe).bots.find((b) => b.file === file);
  const levels = bot && levelsOf(bot.fields), notes: ScriptResult["notes"] = [];
  const entries = ordered(cards).filter((c) => isOn(c, cards) && needsScript(c)).flatMap((c) => {
    const from = c.level && c.level.bot === file && levels ? indexOfLevel(levels, c.level.from) : -1;
    if (c.level && from < 0) {
      if (c.level.bot === file) notes.push({ path: c.rel, message: `the level "${c.level.from}" is no longer there, so it never comes up` });
      return [];
    }
    const { entry, note } = entryOf(c, from, render(c, cards));
    if (note) notes.push({ path: c.rel, message: note });
    return [entry];
  });
  if (bot && levels?.pace) notes.push({ path: `bots/${bot.file}`, message: "the pace of its levels stays out: a script only sees the last 3 messages, so it cannot count since when the level holds" });
  return { fileName: janitorScriptFile(universe.config().name, bot?.name), script: codeOf(entries, levels, bot && languageOf(bot.fields), entries.some((e) => "when" in e || "daily" in e) ? { rule: timeRule(bot ? languageOf(bot.fields) : languageOfAll(universe)), ...TIME_WORDS } : undefined), isEmpty: !entries.length && !levels, notes };
}

function entryOf(card: Card, from: number, text: string) {
  const draws = drawsOf(card.daily), { meta } = card, isEvent = isByChance(card), { lasts, pause } = repliesOf(meta), isOnce = pause >= ONCE / 2, waits = !card.constant, once = isEvent && isOnce;
  const group = String(meta.inclusionGroupRaw ?? "").split(",").map((g) => g.trim()).filter(Boolean);
  const first = Math.max(1, Math.ceil(Number(meta.minMessages ?? 0) / 2));
  // Whether the story was at the place before is not known: only the last messages are.
  const isStretch = once && waits && from < 0, comesBack = once && from >= 0;
  const entry = {
    id: card.rel, name: card.name, text,
    ...(waits && { keys: card.allKeys, ...(card.secondary.length && { also: card.allSecondary, logic: LOGIC.indexOf(card.logic) }), words: meta.matchWholeWords !== false, exact: meta.case_sensitive === true }),
    ...(from >= 0 && { level: from }),
    ...(card.when && { when: { ...(card.when.parts && { parts: card.when.parts.map((p) => PARTS.indexOf(p)) }), ...(card.when.days && { days: card.when.days.map((d) => DAYS.indexOf(d)) }) } }),
    ...(draws.length && { daily: draws }),
    first,
    ...(typeof meta.probability === "number" && meta.probability < 100 && { chance: meta.probability }),
    ...(isEvent && { event: true, lasts: isStretch ? Math.max(STRETCH, lasts) : lasts, pause: comesBack ? LONG_PAUSE : pause, ...(group.length && { group, weight: Number(meta.groupWeight ?? 100) || 1 }) }),
  };
  const note = isStretch ? `it can only happen in one stretch of ${Math.max(STRETCH, lasts)} replies, which is different in each chat. If the story is not at its place then, it does not happen in this chat`
    : comesBack ? `it can come back, after ${LONG_PAUSE} replies: the script cannot know that it already happened` : undefined;
  return { entry, note };
}

/** In a script, these two would end the line. */
const literal = (v: unknown) => JSON.stringify(v).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");

function codeOf(entries: unknown[], levels: Levels | undefined, language?: string, time?: object): string {
  // With points, one reminder for each level, where the script puts the lines of the count.
  const counted = levels?.points && { points: levels.points, reminders: levels.list.map((_, i) => countedReminder(levels, i, { now: "{{line 0}}", up: "{{line 1}}", big: "{{line 2}}", down: "{{line 3}}" }, language)), lines: levels.list.map((_, i) => countsOf(levels, i).map((n) => { const { now, up, big, down } = stepsOf(levels, i, n); return [now, up, big, down]; })) };
  const story = levels && { label: levels.label, names: levels.list.map((l) => l.name), behaviors: levels.list.map((l) => l.behavior ?? ""), rule: noteWithLevels("", levels, language), start: startOf(levels), reminders: levels.list.map((_, i) => reminderOf(levels, i, language)), dropped: levels.list.map((_, i) => (i < levels.list.length - 1 ? reminderOf(levels, i, language, "dropped") : "")), lost: reminderOf(levels, undefined, language), ...counted };
  return `// Made by Lore Builder. Do not change it here: change your cards, and export again.
// On JanitorAI, this is a script of the type Advanced. It goes with the lorebook.
(function () {
  var CARDS = [${entries.map((e) => `\n    ${literal(e)}`).join(",")}
  ];
  var LEVELS = ${literal(story ?? null)};
  var TIME = ${literal(time ?? null)};
${ENGINE}})();
`;
}

/** Old JavaScript only: their guides do not agree on what else works. */
const ENGINE = String.raw`
  var chat = context.chat || {}, character = context.character || {}, list = chat.last_messages || [], messages = [];
  for (var i = 0; i < list.length; i++) messages.push(String((list[i] && list[i].message) || ""));
  if (!messages.length) messages.push(String(chat.last_message || ""));
  var count = Number(chat.message_count) || 0, reply = Math.max(1, Math.floor(count / 2));

  // The dice: a number from 0 to 1, always the same for this chat, this card and this reply.
  function times(a, b) { return ((((a >>> 16) * b) << 16) + (a & 65535) * b) | 0; }
  function mix(h) { h = times(h ^ (h >>> 16), 0x45d9f3b); h = times(h ^ (h >>> 16), 0x45d9f3b); return h ^ (h >>> 16); }
  function numberOf(text) { var h = 2166136261 | 0; for (var i = 0; i < text.length; i++) h = times(h ^ text.charCodeAt(i), 16777619); return mix(h); }
  function dice(card, at) { return (mix(card.seed + times(at, 0x9e3779b1 | 0)) >>> 0) / 4294967296; }

  function isLetter(c) { return !!c && (c.toLowerCase() !== c.toUpperCase() || (c >= "0" && c <= "9") || c === "_"); }
  function has(key, card) {
    for (var m = 0; m < messages.length; m++) {
      var text = card.exact ? messages[m] : messages[m].toLowerCase(), word = card.exact ? key : key.toLowerCase(), at = word ? text.indexOf(word) : -1;
      while (at >= 0) {
        if (!card.words || (!isLetter(text.charAt(at - 1)) && !isLetter(text.charAt(at + word.length)))) return true;
        at = text.indexOf(word, at + 1);
      }
    }
    return false;
  }
  function found(keys, card) { var n = 0; for (var k = 0; k < keys.length; k++) if (has(keys[k], card)) n++; return n; }
  function isCalled(card) {
    if (!card.keys) return true;
    if (!found(card.keys, card)) return false;
    if (!card.also) return true;
    var n = found(card.also, card), all = card.also.length;
    return [n > 0, n < all, n === 0, n === all][card.logic];
  }

  // The points just after the line, such as <!-- 3/10 -->. Without any, 0.
  function pointsAfter(rest) {
    var said = LEVELS.points ? /^\s*<!--\s*(\d+)\s*\/\s*(\d+)\s*-->/.exec(rest) : null;
    return said && Number(said[2]) === LEVELS.points && Number(said[1]) <= LEVELS.points ? Number(said[1]) : 0;
  }
  function counted() {
    var lines = LEVELS.lines[level], now = lines[Math.min(points, lines.length - 1)], text = LEVELS.reminders[level];
    for (var l = 0; l < now.length; l++) text = text.split("{{line " + l + "}}").join(now[l]);
    return text;
  }

  // The level in the newest line such as [Bond: Friends]. A higher one before it: the story just went down. The first message may have no line yet.
  var level = -1, highest = -1, points = 0;
  if (LEVELS) {
    for (var m = messages.length - 1; m >= 0; m--) {
      var line = /\[\s*([^:\]]+?)\s*:\s*([^\]]+?)\s*\]/g, one;
      while ((one = line.exec(messages[m]))) {
        if (one[1].toLowerCase() !== LEVELS.label.toLowerCase()) continue;
        for (var n = 0; n < LEVELS.names.length; n++) if (LEVELS.names[n].toLowerCase() === one[2].toLowerCase()) { if (level < 0) { level = n; points = pointsAfter(messages[m].slice(line.lastIndex)); } highest = Math.max(highest, n); }
      }
    }
    if (level < 0 && count <= 2) level = highest = LEVELS.start;
  }

  // The time in the newest line such as [Day 3, Saturday, evening].
  var day = 0, weekday = -1, part = -1;
  function placeIn(words, said) { for (var w = 0; w < words.length; w++) for (var x = 0; x < words[w].length; x++) if (words[w][x].toLowerCase() === said.toLowerCase()) return w; return -1; }
  for (var t = messages.length - 1; TIME && t >= 0 && !day; t--) {
    var when = /\[\s*(?:Day|Jour)\s*(\d+)\s*,\s*([^,\]]+?)\s*,\s*([^,\]]+?)\s*(?:,[^\]]*)?\]/ig, said;
    while (!day && (said = when.exec(messages[t]))) {
      weekday = placeIn(TIME.days, said[2]); part = placeIn(TIME.parts, said[3]);
      if (weekday >= 0 && part >= 0) day = Number(said[1]);
    }
  }
  function isTime(card) {
    if (!card.when) return true;
    return day > 0 && (!card.when.parts || card.when.parts.indexOf(part) >= 0) && (!card.when.days || card.when.days.indexOf(weekday) >= 0);
  }
  // One text for each day, always the same in this chat. The first message may have no line yet.
  function ofDay(card) {
    var today = day || (count <= 2 ? 1 : 0), sum = 0;
    if (!card.daily || !today) return "";
    for (var i = 0; i < card.daily.length; i++) sum += card.daily[i].weight;
    var left = dice(card, 1000000 + today) * sum;
    for (var j = 0; j < card.daily.length; j++) if ((left -= card.daily[j].weight) < 0) return card.daily[j].text;
    return card.daily[card.daily.length - 1].text;
  }

  // Plays the events again, from the first reply to this one.
  var events = [];
  for (var c = 0; c < CARDS.length; c++) {
    CARDS[c].seed = numberOf(String(chat.first_message_date || "") + "|" + CARDS[c].id);
    if (CARDS[c].event) { CARDS[c].end = 0; CARDS[c].next = CARDS[c].first; events.push(CARDS[c]); }
  }
  function share(a, b) {
    if (a.group && b.group) for (var i = 0; i < a.group.length; i++) if (b.group.indexOf(a.group[i]) >= 0) return true;
    return false;
  }
  for (var r = 1; r <= reply; r++) {
    var ready = [];
    for (var e = 0; e < events.length; e++) {
      var isFree = r >= events[e].next;
      for (var o = 0; o < events.length && isFree; o++) if (o !== e && events[o].end >= r && share(events[e], events[o])) isFree = false;
      if (isFree) { events[e].rank = events[e].group ? Math.pow(dice(events[e], -r), 100 / events[e].weight) : 0; ready.push(events[e]); }
    }
    // Of a group, one is chosen, and only that one rolls the dice.
    for (var a = 0; a < ready.length; a++) {
      var isChosen = true;
      for (var b = 0; b < ready.length; b++) if (a !== b && share(ready[a], ready[b]) && ready[b].rank > ready[a].rank) isChosen = false;
      if (isChosen && dice(ready[a], r) * 100 < ready[a].chance) { ready[a].end = r + ready[a].lasts - 1; ready[a].next = ready[a].end + ready[a].pause + 1; }
    }
  }

  function named(text) {
    var user = chat.persona_name || chat.user_name, name = character.chat_name || character.name;
    if (typeof user === "string" && user) text = text.split("{{user}}").join(user);
    if (typeof name === "string" && name) text = text.split("{{char}}").join(name);
    return text;
  }
  var known = [], now = [], names = [];
  for (var d = 0; d < CARDS.length; d++) {
    var card = CARDS[d], isOn = card.event ? card.end >= reply : count >= card.first * 2 - 1 && (card.chance === undefined || dice(card, reply) * 100 < card.chance);
    if (!isOn || (card.level !== undefined && level < card.level) || !isTime(card) || !isCalled(card)) continue;
    var ofToday = ofDay(card), full = card.text && ofToday ? card.text + "\n" + ofToday : card.text || ofToday;
    if (card.daily && !ofToday) continue;
    (card.event ? now : known).push(named(full)); names.push(card.name);
  }
  if (LEVELS) { known.push(named(LEVELS.rule)); if (level >= 0 && LEVELS.behaviors[level]) known.push(named(LEVELS.behaviors[level])); }
  // Last, and said to be now: a text in the scenario is far from the end of the chat.
  if (now.length) known.push("This happens right now, and changes the scene:\n" + now.join("\n\n"));
  // The nearest to the end that a script can put it.
  if (LEVELS) known.push(named(level < 0 ? LEVELS.lost : LEVELS.points ? counted() : highest > level ? LEVELS.dropped[level] : LEVELS.reminders[level]));
  if (TIME) known.push(TIME.rule);
  if (known.length) context.character.scenario = [String(character.scenario || "")].concat(known).join("\n\n");
  console.log("Lore Builder: reply " + reply + (LEVELS ? ", level " + (level < 0 ? "not found" : LEVELS.names[level] + (LEVELS.points ? " " + points + "/" + LEVELS.points : "")) : "") + (TIME ? ", time " + (day ? "day " + day + ", " + TIME.days[weekday][0] + ", " + TIME.parts[part][0] : "not found") : "") + ", cards: " + (names.join(", ") || "none"));
`;

/** The files of `lore build`: one for each bot with levels, and one for the others. */
export function writeScripts(universe: Universe): { path: string; notes: ScriptResult["notes"] }[] {
  const needs = scriptNeeds(universe);
  if (!needs) return [];
  return [...needs.bots.map((b) => b.file), undefined].map((file) => {
    const { fileName, script, notes } = janitorScript(universe, file), path = join(universe.root, "dist", "janitorai", basename(fileName));
    writeAtomic(path, script);
    return { path, notes };
  });
}
