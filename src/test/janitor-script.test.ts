import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { listBots, saveBot } from "../core/bots.js";
import { Card, type Meta } from "../core/card.js";
import { build } from "../core/export.js";
import { importJson } from "../core/import.js";
import { janitorScript, scriptNeeds } from "../core/janitor-script.js";
import { LEVELS } from "../core/levels.js";
import { Universe } from "../core/universe.js";

const root = mkdtempSync(join(tmpdir(), "lore-script-")), dir = join(root, "world"), ODILE = "odile-marsh.yaml";
let u: Universe;
beforeEach(() => {
  rmSync(dir, { recursive: true, force: true });
  cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true });
  u = new Universe(dir);
  for (const c of u.loadAll()) if (c.rel.startsWith("events/")) rmSync(join(u.world, c.rel));
});
after(() => rmSync(root, { recursive: true, force: true }));
const event = (name: string, meta: Meta, text = `${name} happens.`) => u.save(new Card(`events/${name.toLowerCase()}.md`, { name, constant: true, ...meta }, text));
const levels = () => saveBot(u, ODILE, listBots(u).bots.find((b) => b.file === ODILE)!.hash, { [LEVELS]: { label: "Bond", list: [{ name: "Strangers" }, { name: "Friends", behavior: "{{char}} laughs more." }, { name: "Close" }] } });

/** One message, as on their site: the script gets the last 3 messages, and what it wrote before is gone. */
function run(script: string, reply: number, { date = "2026-01-02T10:00:00.000Z", says = [] as string[] } = {}): string {
  const last = says.map((message, i) => ({ message, is_bot: (says.length - i) % 2 === 0, date }));
  const context = { chat: { message_count: reply * 2, first_message_date: date, last_messages: last, last_message: says.at(-1) ?? "", persona_name: "Sam" }, character: { scenario: "Before.", name: "Odile" } };
  runInNewContext(script, { context, console: { log: () => {} } });
  return context.character.scenario;
}
const dateOf = (chat: number) => new Date(1.8e12 + chat * 1000).toISOString();
/** For each reply, whether the text is there. */
const play = (script: string, chat: number, replies: number, text: string, says?: (r: number) => string[]) =>
  Array.from({ length: replies }, (_, i) => run(script, i + 1, { date: dateOf(chat), says: says?.(i + 1) ?? [] }).includes(text));
/** The lengths of the times when it was on, then of the ones when it was off in between. */
function lengths(on: boolean[]): { on: number[]; off: number[] } {
  const runs = on.join(",").match(/true(,true)*|false(,false)*/g)!.map((r) => ({ isOn: r.startsWith("true"), n: r.split(",").length }));
  const inside = runs.slice(runs[0]!.isOn ? 0 : 1, -1);
  return { on: inside.filter((r) => r.isOn).map((r) => r.n), off: inside.filter((r) => !r.isOn).map((r) => r.n) };
}

test("a script plays an event of JanitorAI with its chance, its duration and its pause", () => {
  event("Storm", { probability: 20, minMessages: 6, sillytavern: { sticky: 6, cooldown: 10 } });
  const { script } = janitorScript(u), first: number[] = [];
  for (let chat = 0; chat < 400; chat++) {
    const on = play(script, chat, 60, "Storm happens."), { on: lasted, off } = lengths(on);
    assert.ok(lasted.every((n) => n === 3), `${lasted}`);
    assert.ok(off.every((n) => n >= 5), `${off}`);
    assert.deepEqual(on.slice(0, 2), [false, false], "not before message 6");
    first.push(on.indexOf(true) - 1);
  }
  const mean = first.reduce((a, b) => a + b) / first.length;
  assert.ok(mean > 4.3 && mean < 5.7, `about 1 reply out of 5, got one in ${mean}`);
  assert.ok(new Set(first).size > 10, "each chat has its own");
  assert.equal(run(script, 7), run(script, 7));
});

test("an event that happens once never comes back, and those of a group never go on together", () => {
  event("Letter", { probability: 30, sillytavern: { sticky: 4, cooldown: 100000 } });
  for (const name of ["Rain", "Snow"]) event(name, { probability: 50, inclusionGroupRaw: "weather", sillytavern: { sticky: 6, cooldown: 4 } });
  const { script } = janitorScript(u);
  let [rain, snow] = [0, 0];
  for (let chat = 0; chat < 60; chat++) {
    assert.equal(play(script, chat, 80, "Letter happens.").filter(Boolean).length, 2);
    for (let r = 1; r <= 40; r++) {
      const text = run(script, r, { date: dateOf(chat) }), [a, b] = [text.includes("Rain happens."), text.includes("Snow happens.")];
      assert.ok(!(a && b));
      rain += Number(a); snow += Number(b);
    }
  }
  assert.ok(rain / snow > 0.8 && rain / snow < 1.25, `${rain} ${snow}`);
});

test("an event tied to a place needs it in the last messages, and still happens only once", () => {
  event("Boat", { constant: false, keys: ["harbor"], probability: 30, sillytavern: { sticky: 6, cooldown: 100000 } });
  const { script, notes } = janitorScript(u);
  assert.match(notes[0]!.message, /one stretch of 10 replies/);
  const there = (chat: number, word: string) => play(script, chat, 80, "Boat happens.", () => ["Hm.", `We go to the ${word}.`]);
  for (let chat = 0; chat < 40; chat++) {
    const on = there(chat, "Harbor");
    assert.equal(on.filter(Boolean).length, 10);
    assert.equal(on.lastIndexOf(true) - on.indexOf(true), 9);
    assert.ok(!there(chat, "harbors").includes(true), "whole words");
  }
});

test("the lorebook leaves to the script what it cannot do, and only that", () => {
  assert.equal(scriptNeeds(u), undefined);
  event("Storm", { probability: 5, sillytavern: { sticky: 6 } });
  event("Gull", { probability: 5 });
  assert.deepEqual(scriptNeeds(u), { cards: ["events/storm.md"], names: ["Storm"], bots: [] });
  const entries = JSON.parse(build(u, true).json!) as Meta[], of = (name: string) => entries.find((e) => e.name === name)!;
  assert.deepEqual([of("Storm").enabled, of("Gull").enabled, of("Gull").probability], [false, true, 5]);
  assert.ok(!janitorScript(u).script.includes("Gull"));
  // Once pasted there, and brought back with its ids.
  const card = u.read("events/storm.md"), back = entries.map((e, i) => ({ ...e, id: e.id ?? `22222222-2222-4222-8222-${String(i).padStart(12, "0")}` }));
  assert.deepEqual(importJson(u, back, { acceptIds: true }).conflicts, []);
  assert.equal(u.read("events/storm.md").replace(/^id: .*\n/m, ""), card, "an import does not turn it off here");
});

test("with levels, the script asks for the line, reads the newest one, and keeps the cards until then", () => {
  levels();
  u.save(new Card("lore/key.md", { name: "The key", keys: ["lighthouse"], level: { bot: ODILE, from: "Friends" } }, "{{char}} gives {{user}} a brass key."));
  u.save(new Card("lore/always.md", { name: "Always", constant: true, level: { bot: ODILE, from: "Close" } }, "She was never a keeper. "));
  assert.deepEqual(scriptNeeds(u)!.bots.map((b) => b.file), [ODILE]);
  const { script, fileName } = janitorScript(u, ODILE), at = (says: string[], reply = 9) => { const s = run(script, reply, { says }); return [s.includes("Odile gives Sam a brass key."), s.includes("Odile laughs more."), s.includes("never a keeper")]; };
  assert.match(fileName, /Odile Marsh - JanitorAI script\.js$/);
  assert.match(run(script, 1, { says: ["Hello.", "Hi."] }), /^Before\.\n\nEnd every reply with one line alone, in this form: \[Bond: level\]\. It says where things stand between Odile and Sam/);
  assert.deepEqual(at(["Hm. [Bond: Strangers]", "The lighthouse?"]), [false, false, false]);
  assert.deepEqual(at(["Hm. [Bond: Friends]", "The lighthouse?"]), [true, true, false]);
  assert.deepEqual(at(["Hm. [bond : friends ]", "The sea?"]), [false, true, false]);
  assert.deepEqual(at(["The lighthouse?", "Hm. [Bond: Close]", "And?"]), [true, false, true]);
  assert.deepEqual(at(["The lighthouse?", "Hm.", "And?"]), [false, false, false], "without a line, nothing is told");
  // Another bot does not get them.
  const other = janitorScript(u).script;
  assert.ok(!/brass key|never a keeper|Strangers/.test(other));
  assert.ok(!script.includes(" "));
});

test("the script stays fast in a long chat, and only uses old JavaScript", () => {
  for (let i = 0; i < 20; i++) event(`E${i}`, { probability: 5, inclusionGroupRaw: i % 2 ? "a" : "b", groupWeight: 50, sillytavern: { sticky: 6, cooldown: 30 } });
  const { script } = janitorScript(u), start = performance.now();
  run(script, 1000);
  assert.ok(performance.now() - start < 500);
  assert.doesNotMatch(script.replace(/^ {4}\{.*$/gm, ""), /=>|`|\b(let|const|try|class)\b/);
});

test("a script reminds the bot of its level last, and one reply without the line changes nothing", () => {
  levels();
  event("Storm", { probability: 100, sillytavern: { sticky: 2 } });
  const { script } = janitorScript(u, ODILE), at = (...says: string[]) => run(script, 5, { says });
  for (const says of [["Hello.\n[Bond: Friends]", "Hm"], ["Hello.\n[Bond: Friends]", "Hm", "She nods."]]) {
    assert.ok(at(...says).includes("Odile laughs more."));
    assert.match(at(...says), /Until now: \[Bond: Friends\]\. The next level is Close\.[^\n]*Odile and Sam[^\n]*\nWhat makes the level drop: [^\n]*\n[^\n]*If not, write \[Bond: Friends\]\.$/);
  }
  assert.ok(at("Hello.\n[Bond: Friends]", "Hm", "Get out.\n[Bond: Strangers]").includes("The level went down not long ago."));
  assert.ok(!at("Hello.\n[Bond: Strangers]", "Hm", "Ha!\n[Bond: Friends]").includes("went down"));
  assert.match(at("She nods.", "Hm"), /one of these: Strangers, Friends, Close\.$/, "no line in what JanitorAI shows");
});
