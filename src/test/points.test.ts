import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { listBots, saveBot } from "../core/bots.js";
import { readCharacter, worldFromCharacter } from "../core/character-file.js";
import { Card, type Meta } from "../core/card.js";
import { janitorScript } from "../core/janitor-script.js";
import { LEVELS, levelsOf, levelsProblem, momentIn, reminderOf, stepsOf } from "../core/levels.js";
import { buildSillyTavern, exportBot } from "../core/sillytavern.js";
import { lookAtTry } from "../core/try-bot.js";
import { Universe } from "../core/universe.js";
import { inSillyTavern } from "./in-sillytavern.js";

const root = mkdtempSync(join(tmpdir(), "lore-points-")), dir = join(root, "world"), ODILE = "odile-marsh.yaml";
const FIELD = { label: "Bond", points: 10, list: [{ name: "Wary" }, { name: "Friends", leads: "They mend the lamp together", drops: "{{user}} breaks a promise" }, { name: "Close" }] };
let u: Universe;
const bot = (from = u) => listBots(from).bots.find((b) => b.file === ODILE)!;
const setLevels = (value: unknown) => saveBot(u, ODILE, bot().hash, { [LEVELS]: value });
beforeEach(() => { rmSync(dir, { recursive: true, force: true }); cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true }); u = new Universe(dir); setLevels(FIELD); });
after(() => rmSync(root, { recursive: true, force: true }));

const levels = () => levelsOf(bot().fields)!;
const line = (name: string, count: number) => `[Bond: ${name}] <!-- ${count}/10 -->`;
const entries = () => Object.values(JSON.parse(buildSillyTavern(u).json!).entries as Record<string, Meta>);
/** What the script of JanitorAI adds. */
function inScript(says: string[]): string {
  const last = says.slice(-3).map((message) => ({ message })), context = { chat: { message_count: 40, first_message_date: "2026-01-02", last_messages: last, last_message: says.at(-1)!, persona_name: "{{user}}" }, character: { scenario: "", name: "{{char}}" } };
  runInNewContext(janitorScript(u, ODILE).script, { context, console: { log: () => {} } });
  return context.character.scenario;
}

test("the next lines are counted for the bot, up to the next level and down to the one before", () => {
  const steps = (i: number, n: number) => Object.values(stepsOf(levels(), i, n));
  assert.deepEqual(steps(1, 3), [line("Friends", 3), line("Friends", 4), line("Friends", 6), line("Friends", 2)]);
  assert.deepEqual(steps(1, 9), [line("Friends", 9), line("Close", 0), line("Close", 0), line("Friends", 8)]);
  assert.deepEqual(steps(1, 0), [line("Friends", 0), line("Friends", 1), line("Friends", 3), line("Wary", 9)]);
  assert.equal(stepsOf(levels(), 0, 0).down, line("Wary", 0), "nothing is below the lowest");
  assert.deepEqual([stepsOf(levels(), 2, 9).up, stepsOf(levels(), 2, 10).up], [line("Close", 10), line("Close", 10)], "nor above the highest");
});

test("SillyTavern, the script of JanitorAI and Try it give the same reminder, and only one", () => {
  const all = entries().filter((e) => String(e.comment).endsWith("(reminder)"));
  const cases: [string, number, number][] = [[line("Wary", 0), 0, 0], [line("Friends", 3), 1, 3], ["[bond : friends]  <!--07/10-->", 1, 7], [line("Friends", 10), 1, 9], [line("Close", 10), 2, 10], ["[Bond: Friends]", 1, 0], ["[Bond: Friends] <!-- 42/10 -->", 1, 0], ["[Bond: Friends] <!-- 4/5 -->", 1, 0]];
  for (const [said, i, count] of cases) {
    const chat = [`Odile Marsh: Hm.\n${line("Wary", 5)}`, "Sam: Hm", `Odile Marsh: Hm.\n${said}`, "Sam: And now?"], come = inSillyTavern(all, chat), wanted = reminderOf(levels(), i, undefined, "usual", count);
    assert.equal(come.length, 1, said);
    assert.equal(all.find((e) => e.comment === come[0])!.content, wanted, said);
    assert.deepEqual(momentIn(levels(), chat), { at: i, moment: "usual", count }, said);
    assert.ok(inScript(chat).endsWith(wanted), `JanitorAI ${said}`);
  }
  assert.ok(!inScript([line("Friends", 3)]).includes("{{line"));
  const { prompt } = lookAtTry(u, { provider: "other", url: "http://127.0.0.1:1/v1", key: "", model: "m" }, { file: ODILE, messages: [{ isUser: false, text: line("Friends", 3) }, { isUser: true, text: "Hi" }] });
  assert.ok(prompt.includes(`write ${line("Friends", 6)}`) && prompt.includes("User breaks a promise"));
});

test("a serious act still makes the level drop at once, to the middle of its count", () => {
  const says = reminderOf(levels(), 2, undefined, "usual", 4);
  assert.ok(says.includes(`the one that now fits: ${line("Friends", 5)} or ${line("Wary", 5)}`));
  assert.ok(!says.includes("counts a lot"), "nothing leads higher than the last level");
  assert.doesNotMatch(reminderOf(levels(), 0, undefined, "usual", 4), /level drop/);
});

test("a card still waits for its level, whatever the points", () => {
  u.save(new Card("locations/wreck.md", { name: "The wreck", keys: ["wreck"], level: { bot: ODILE, from: "Friends" } }, "She saw it sink."));
  for (const [said, isThere] of [[line("Wary", 9), false], [line("Friends", 0), true], ["[Bond: Friends]", true]] as const) {
    const chat = [`Odile Marsh: Hm.\n${said}`, "Sam: The wreck?"];
    assert.deepEqual([inSillyTavern(entries(), chat).includes("The wreck"), inScript(chat).includes("She saw it sink.")], [isThere, isThere], said);
  }
});

test("the first message starts at 0, the note says the rule, and the bot comes back as it was", () => {
  const before = bot().fields, file = exportBot(u, ODILE, true), { data } = JSON.parse(file.json!);
  assert.ok(data.first_mes.endsWith(line("Wary", 0)));
  assert.match(data.extensions.depth_prompt.prompt, /\[Bond: level\] <!-- points\/10 -->[\s\S]*never speak of this line or of points/);
  const back = new Universe(worldFromCharacter(readCharacter(Buffer.from(file.png!.data, "base64")), join(root, "back")));
  for (const key of ["first_mes", "character_note", LEVELS]) assert.deepEqual(bot(back).fields[key], before[key], key);
});

test("the points go from 3 to 20, and replace the pace", () => {
  for (const points of [2, 21, 4.5, "10"]) assert.ok(levelsProblem({ ...FIELD, points }));
  assert.deepEqual([levelsOf({ [LEVELS]: { ...FIELD, pace: 30 } })!.pace, levelsOf({ [LEVELS]: { ...FIELD, pace: 30 } })!.points], [undefined, 10]);
  for (const language of ["fr", "de"]) {
    saveBot(u, ODILE, bot().hash, { language });
    const chat = [line("Friends", 3)], said = inScript(chat);
    assert.ok(said.includes(line("Friends", 4)) && !said.includes("{{line"), language);
  }
});

test("many points stay fast on long replies", () => {
  setLevels({ ...FIELD, points: 20, list: [...FIELD.list, { name: "Kin" }, { name: "Sworn" }] });
  const all = entries().filter((e) => String(e.comment).endsWith("(reminder)")), chat = Array.from({ length: 20 }, (_, i) => `Odile Marsh: ${"She walks [Bond: F on. ".repeat(250)}${i ? "" : "\n[Bond: Sworn] <!-- 20/20 -->"}`), start = performance.now();
  assert.equal(inSillyTavern(all, chat).length, 1);
  assert.ok(performance.now() - start < 3000, `${performance.now() - start} ms`);
});
