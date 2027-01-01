import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { listBots, saveBot } from "../core/bots.js";
import { Card, type Meta, parseCard } from "../core/card.js";
import { applyEdit } from "../core/edit.js";
import { build } from "../core/export.js";
import { importJson } from "../core/import.js";
import { janitorScript } from "../core/janitor-script.js";
import { LEVELS } from "../core/levels.js";
import { buildSillyTavern } from "../core/sillytavern.js";
import { simulate } from "../core/sim.js";
import { CYCLE, drawn, timeIn, timeRule, whenText } from "../core/story-time.js";
import { lookAtTry } from "../core/try-bot.js";
import { Universe } from "../core/universe.js";
import { inSillyTavern } from "./in-sillytavern.js";

const root = mkdtempSync(join(tmpdir(), "lore-time-")), dir = join(root, "world"), ODILE = "odile-marsh.yaml";
let u: Universe;
beforeEach(() => { rmSync(dir, { recursive: true, force: true }); cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true }); u = new Universe(dir); });
after(() => rmSync(root, { recursive: true, force: true }));

const market = (more: Meta = {}) => u.save(new Card("locations/market.md", { name: "The market", keys: ["market"], when: { days: ["Saturday"], parts: ["morning", "afternoon"] }, ...more }, "Stalls everywhere."));
const TEXTS = [{ text: "It is sunny." }, { text: "It rains: a lot.", weight: 3 }, { text: "Fog, thick and cold." }];
const weather = (more: Meta = {}, text = "") => u.save(new Card("rules/weather.md", { name: "The weather", constant: true, daily: TEXTS, ...more }, text));
const entries = () => Object.values(JSON.parse(buildSillyTavern(u).json!).entries as Record<string, Meta>);
const chat = (line: string, say = "To the market!") => ["Sam: Hello", `Odile Marsh: ${line}\nShe nods.`, `Sam: ${say}`];
const inLorebook = (messages: string[]) => inSillyTavern(entries(), messages);
function inScript(says: string[], { date = "2026-01-02T10:00:00.000Z", count = 40 } = {}): string {
  const last = says.slice(-3).map((message) => ({ message, date })), context = { chat: { message_count: count, first_message_date: date, last_messages: last, last_message: says.at(-1)!, persona_name: "Sam" }, character: { scenario: "", name: "Odile" } };
  runInNewContext(janitorScript(u, ODILE).script, { context, console: { log: () => {} } });
  return context.character.scenario;
}

test("the time is read in the newest line, in English and in French", () => {
  assert.deepEqual(timeIn(["[Day 2, Friday, night]", "[Day 3, Saturday, evening]", "Hm."]), { day: 3, weekday: "Saturday", part: "evening" });
  assert.deepEqual(timeIn(["**[jour 12, Dimanche, après-midi, 15h]** Bonjour"]), { day: 12, weekday: "Sunday", part: "afternoon" });
  for (const text of ["Day 3, Saturday, evening", "[Day 3, Saturday]", "[Day three, Saturday, evening]", "[Bond: Friends]", timeRule(), timeRule("fr")]) assert.equal(timeIn([text]), undefined, text);
  assert.match(timeRule("de"), /stays in German/);
  assert.equal(whenText({ days: ["Sunday", "Saturday"], parts: ["night"] }), "on Saturday or Sunday, at night");
});

test("a card comes up at its time only, in SillyTavern, on JanitorAI, in the simulator and in Try it", () => {
  market();
  const cases: [string, boolean][] = [["[Day 6, Saturday, morning]", true], ["[Jour 6, samedi, matin]", true], ["[Day 6, Saturday, evening]", false], ["[Day 7, Sunday, morning]", false], ["No line.", false]];
  for (const [line, isThere] of cases) {
    assert.equal(inLorebook(chat(line)).includes("The market"), isThere, `SillyTavern ${line}`);
    assert.equal(inScript(chat(line)).includes("Stalls everywhere."), isThere, `JanitorAI ${line}`);
    assert.equal(simulate(`market ${line}`, u.loadAll()).hits.find((h) => h.name === "The market")!.triggered, isThere, `simulator ${line}`);
    const look = lookAtTry(u, { provider: "other", url: "http://127.0.0.1:1/v1", key: "", model: "m" }, { file: ODILE, messages: [{ isUser: false, text: line }, { isUser: true, text: "The market?" }] });
    assert.equal(look.cards.find((c) => c.name === "The market")!.isBlocked, !isThere, `Try it ${line}`);
    assert.ok(look.prompt.includes(timeRule()));
  }
  assert.ok(!inLorebook(chat("[Day 6, Saturday, morning]", "Home!")).includes("The market"), "its key is still needed");
  assert.ok(!inLorebook(["Odile Marsh: [Day 6, Saturday, morning]", "Sam: The market", "Odile Marsh: [Day 6, Saturday, evening]"]).includes("The market"), "an older line no longer counts");
});

test("the bot is only asked for the line when a card needs it", () => {
  const isAsked = () => [entries().some((e) => e.content === timeRule()), inScript(chat("Hm.")).includes(timeRule())];
  assert.deepEqual(isAsked(), [false, false]);
  market({ enabled: false });
  assert.deepEqual(isAsked(), [false, false]);
  market();
  assert.deepEqual(isAsked(), [true, true]);
});

test("a level and a time both have to be right", () => {
  saveBot(u, ODILE, listBots(u).bots.find((b) => b.file === ODILE)!.hash, { [LEVELS]: { label: "Bond", list: [{ name: "Strangers" }, { name: "Friends" }] } });
  for (const more of [{}, { secondary: ["fish"] }, { keys: [], constant: true }] as Meta[]) {
    market({ level: { bot: ODILE, from: "Friends" }, ...more });
    for (const [time, level, isThere] of [["Saturday", "Friends", true], ["Sunday", "Friends", false], ["Saturday", "Strangers", false]] as const) {
      const said = ["Sam: Hi", `Odile Marsh: [Day 6, ${time}, morning]\nShe nods.\n[Bond: ${level}]`, "Sam: Fish at the market!"];
      assert.deepEqual([inLorebook(said).includes("The market"), inScript(said).includes("Stalls")], [isThere, isThere], `${JSON.stringify(more)} ${time} ${level}`);
    }
  }
});

test("each day of the story has one entry in SillyTavern, with a draw of its own", () => {
  weather({}, "Above the bay:");
  const all = entries().filter((e) => String(e.comment).startsWith("The weather"));
  assert.equal(all.length, CYCLE);
  assert.equal(new Set(all.map((e) => e.content)).size, CYCLE, "the choice depends on the text");
  assert.ok(String(all[0]!.content).endsWith("Above the bay:\n{{pick::It is sunny.::It rains: a lot.::It rains: a lot.::It rains: a lot.::Fog, thick and cold.}}"));
  const day = (line: string) => inLorebook(chat(line, "Hi")).filter((n) => n.startsWith("The weather"));
  assert.deepEqual([day("[Day 1, Monday, night]"), day("[Day 13, Monday, night]"), day("[Day 30, Monday, night]"), day("[Day 31, Monday, night]"), day("No line.")],
    [["The weather (day 1)"], ["The weather (day 13)"], ["The weather (day 30)"], ["The weather (day 1)"], ["The weather (day 1)"]]);
  assert.equal(new Set(entries().map((e) => e.uid)).size, entries().length);
  weather({ enabled: false });
  assert.deepEqual(entries().filter((e) => String(e.comment).startsWith("The weather")).map((e) => e.disable), [true]);
});

test("the script draws one text for a day, which stays the same, and follows how often each comes", () => {
  weather();
  const on = (day: number, date?: string, part = "morning") => TEXTS.findIndex((t) => inScript(["Hi", `[Day ${day}, Monday, ${part}]`, "Ok"], date ? { date } : {}).includes(t.text));
  assert.equal(on(4), on(4, undefined, "night"));
  const days = Array.from({ length: 300 }, (_, i) => on(i + 1)), often = TEXTS.map((_, i) => days.filter((d) => d === i).length);
  assert.ok(often[1]! > 150 && often[1]! < 210 && often[0]! > 35 && often[2]! > 35, `${often}`);
  assert.notDeepEqual(days.slice(0, 20), Array.from({ length: 20 }, (_, i) => on(i + 1, "2026-05-05T10:00:00.000Z")), "another chat has its own");
  assert.ok(TEXTS.some((t) => inScript(["Hello"], { count: 1 }).includes(t.text)), "the first reply has a weather too");
  assert.deepEqual([drawn([{ text: "a", weight: 1 }, { text: "b", weight: 3 }], 0.2), drawn([{ text: "a", weight: 1 }, { text: "b", weight: 3 }], 0.3)], ["a", "b"]);
});

test("Try it gives the text of the day, and never the others", () => {
  weather();
  const prompt = (day: number) => lookAtTry(u, { provider: "other", url: "http://127.0.0.1:1/v1", key: "", model: "m" }, { file: ODILE, messages: [{ isUser: false, text: `[Day ${day}, Monday, night]` }, { isUser: true, text: "Hm." }] }).prompt;
  for (const day of [1, 2, 3]) assert.equal(TEXTS.filter((t) => prompt(day).includes(t.text)).length, 1);
});

test("the lorebook of JanitorAI has these cards off, and its import changes nothing here", () => {
  market({ id: "11111111-1111-4111-8111-111111111111" });
  weather({ id: "22222222-2222-4222-8222-222222222222" });
  const before = [u.read("locations/market.md"), u.read("rules/weather.md")], { json, inScript: names } = build(u, true), data = JSON.parse(json!) as Meta[];
  assert.ok(names.includes("locations/market.md") && names.includes("rules/weather.md"));
  assert.ok(data.filter((e) => ["The market", "The weather"].includes(String(e.name))).every((e) => e.enabled === false && !("when" in e) && !("daily" in e)));
  assert.deepEqual(importJson(u, data.filter((e) => e.id)).conflicts, []);
  assert.deepEqual([u.read("locations/market.md"), u.read("rules/weather.md")], before);
});

test("only a right time and right texts are kept", () => {
  const card = new Card("a.md", { name: "A" }, "");
  assert.deepEqual(applyEdit(card, { fields: { when: { parts: ["night"] }, daily: TEXTS } }).meta, { name: "A", when: { parts: ["night"] }, daily: TEXTS });
  for (const when of [{}, { parts: [] }, { parts: ["noon"] }, { days: "Monday" }, { hour: 3 }, []]) assert.throws(() => applyEdit(card, { fields: { when } }), /invalid value/);
  for (const daily of [[], "rain", [{ text: 3 }], [{ text: "a", weight: 0 }]]) assert.throws(() => applyEdit(card, { fields: { daily } }), /invalid value/);
  assert.throws(() => parseCard("a.md", "---\nname: A\nwhen: night\n---\n"), /when must be/);
  assert.ok(new Card("a.md", { name: "A", daily: TEXTS }, "").isEntry);
});

test("looking for the time stays fast on long replies", () => {
  weather(); market();
  const long = Array.from({ length: 20 }, (_, i) => `Odile Marsh: ${i ? "" : "[Day 3, Monday, night] "}${"[Day 3, Mon She walks. ".repeat(300)}`), start = performance.now();
  inLorebook(long);
  assert.ok(performance.now() - start < 3000, `${performance.now() - start} ms`);
});
