import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { listBots, saveBot } from "../core/bots.js";
import { readCharacter, worldFromCharacter } from "../core/character-file.js";
import { Card, type Meta } from "../core/card.js";
import { build } from "../core/export.js";
import { importJson } from "../core/import.js";
import { greetingWithLevel, keyFromLevel, levelIn, levelKey, LEVELS, levelsOf, levelsProblem, noteWithLevels } from "../core/levels.js";
import { buildSillyTavern, exportBot } from "../core/sillytavern.js";
import { atLevel, simulate } from "../core/sim.js";
import { lookAtTry } from "../core/try-bot.js";
import { Universe } from "../core/universe.js";
import { demoNamed, LEVELS_DEMO, openDemo, openLevelsDemo } from "../core/worlds.js";

const root = mkdtempSync(join(tmpdir(), "lore-levels-")), dir = join(root, "world"), ODILE = "odile-marsh.yaml";
const LEVEL_FIELD = { label: "Bond", list: [{ name: "Strangers" }, { name: "Friends", leads: "They mend the lamp together", behavior: "{{char}} laughs more." }, { name: "Close Friends" }] };
let u: Universe;
beforeEach(() => { rmSync(dir, { recursive: true, force: true }); cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), dir, { recursive: true }); u = new Universe(dir); });
after(() => rmSync(root, { recursive: true, force: true }));
const bot = (file = ODILE) => listBots(u).bots.find((b) => b.file === file)!;
const setLevels = (value: unknown = LEVEL_FIELD, file = ODILE) => saveBot(u, file, bot(file).hash, { [LEVELS]: value });
const secret = (more: Meta = {}, name = "wreck") => u.save(new Card(`locations/${name}.md`, { name: "The wreck", summary: "SECRETLINE", keys: ["wreck"], level: { bot: ODILE, from: "Friends" }, ...more }, "She saw it sink."));

/** Which entries SillyTavern brings, as in world-info.js 1.20.1: parseRegexFromString, matchKeys, and the start of checkWorldInfo. */
function inSillyTavern(entries: Meta[], chat: string[], depth = 2, injected = ""): string[] {
  const regexOf = (key: string) => { const m = /^\/([\w\W]+?)\/([gimsuy]*)$/.exec(key); return m && !/(^|[^\\])\//.test(m[1]!) ? new RegExp(m[1]!.replace("\\/", "/"), m[2]) : undefined; };
  const names = (t: string) => t.replaceAll("{{user}}", "Sam").replaceAll("{{char}}", "Odile Marsh");
  return entries.filter((e) => {
    if (e.disable) return false;
    if (e.constant) return true;
    const found = chat.toReversed().slice(0, (e.scanDepth as number | null) ?? depth).map((t) => t.trim()), text = `\x01${found.join("\n\x01")}${injected && `\n\x01${injected}`}`;
    const isThere = (raw: string) => {
      const key = names(raw).trim(), regex = regexOf(key), low = (t: string) => (e.caseSensitive ? t : t.toLowerCase());
      if (regex) return regex.test(text);
      if (!e.matchWholeWords || /\s/.test(key)) return low(text).includes(low(key));
      return new RegExp(`(?:^|\\W)(${low(key).replace(/[/\-\\^$*+?.()|[\]{}]/g, "\\$&")})(?:$|\\W)`).test(low(text));
    };
    if (!(e.key as string[]).some(isThere)) return false;
    const second = e.keysecondary as string[], hits = second.filter(isThere).length;
    return !e.selective || !second.length || [hits > 0, hits < second.length, hits === 0, hits === second.length][e.selectiveLogic as number]!;
  }).map((e) => String(e.comment));
}
const entriesNow = () => Object.values(JSON.parse(buildSillyTavern(u).json!).entries as Record<string, Meta>);
const comes = (level: string, say = "Tell me about the wreck.") => inSillyTavern(entriesNow(), [`Sam: Hello`, `Odile Marsh: *She nods.*\n\n${level}`, `Sam: ${say}`]).includes("The wreck");

test("only the newest line counts, whatever the names look like", () => {
  const levels = levelsOf({ [LEVELS]: LEVEL_FIELD })!, french = levelsOf({ [LEVELS]: { label: "Lien", list: [{ name: "Habitué" }, { name: "Ami(e) / proche" }] } })!;
  assert.equal(levelIn(levels, ["[Bond: Close Friends]", "Hi", "[Bond: Friends]", "And you?"]), 1);
  assert.equal(levelIn(levels, ["**[bond : close friends]**"]), 2);
  assert.equal(levelIn(levels, ["[Bond: Close Friends]", "[Bond: Enemies]"]), -1, "a level that does not exist opens nothing");
  assert.equal(levelIn(levels, ["We are friends."]), -1);
  assert.equal(levelIn(french, ["[Lien: Ami(e) / proche]"]), 1);
  assert.equal(levelIn(french, ["[LIEN: HABITUÉ]"]), 0);
  for (const key of [levelKey(french, 0), keyFromLevel("a/b", french, 1, { wholeWords: true, isCaseSensitive: false })]) assert.doesNotMatch(key.slice(1, key.lastIndexOf("/")), /\//, "a slash would end the key");
  for (const wrong of [{ label: "", list: [{ name: "A" }] }, { label: "Bond", list: [] }, { label: "Bond", list: [{ name: "A" }, { name: "a " }] }, { label: "Bond", list: [{ name: "[A]" }] }, { label: "a:b", list: [{ name: "A" }] }]) assert.ok(levelsProblem(wrong));
});

test("SillyTavern gets a secret from its level up, and never before", () => {
  setLevels();
  secret();
  assert.deepEqual(["[Bond: Strangers]", "[Bond: Friends]", "[Bond: Close Friends]", ""].map((l) => comes(l)), [false, true, true, false]);
  assert.equal(comes("[Bond: Friends]", "Nice weather."), false, "its own keys are still needed");
  const chat = ["Odile Marsh: [Bond: Friends]", "Sam: ok", "Odile Marsh: [Bond: Strangers]", "Sam: The wreck?"];
  assert.ok(!inSillyTavern(entriesNow(), chat, 10).includes("The wreck"), "an older line in range says nothing");
  assert.ok(!inSillyTavern(entriesNow(), ["Sam: The wreck?"], 2, noteWithLevels("", levelsOf(bot().fields)!)).includes("The wreck"), "nor does the note, when it is searched too");

  // Secondary keys keep their own meaning, and a card that is always there waits too.
  const cases: [Meta, string, boolean][] = [
    [{ secondary: ["storm"] }, "The wreck, in the storm", true], [{ secondary: ["storm"] }, "The wreck", false],
    [{ secondary: ["storm"], logic: "not_any" }, "The wreck, in the storm", false], [{ secondary: ["storm"], logic: "not_any" }, "The wreck", true],
    [{ secondary: ["storm"], logic: "not_any" }, "The wreckage", false], [{ secondary: ["storm"], logic: "not_any", keys: ["old {{user}} wreck"] }, "The old Sam wreck", true],
    [{ secondary: ["storm"], logic: "not_any", keys: ["/^.*wr[ae]ck/m"] }, "The wrack", true], [{ secondary: ["storm"], logic: "not_any", keys: ["Wreck"], case_sensitive: true }, "The wreck", false],
    [{ constant: true, keys: [] }, "Hello", true],
  ];
  for (const [more, say, isThere] of cases) {
    secret(more);
    assert.equal(comes("[Bond: Friends]", say), isThere, `${JSON.stringify(more)} ${say}`);
    assert.equal(comes("[Bond: Strangers]", say), false, `${JSON.stringify(more)} ${say}, too early`);
  }
  secret({}, "wreck");
  u.save(new Card("locations/wreck.md", { name: "The wreck", keys: ["wreck"], level: { bot: ODILE, from: "Friends" } }, "@@activate\nShe saw it sink."));
  assert.equal(comes("[Bond: Friends]"), false, "a mark that goes around the keys: off");
});

test("no list tells what waits, and the sentence of a level only comes at that level", () => {
  setLevels();
  secret();
  const all = entriesNow();
  assert.ok(all.every((e) => !String(e.content).includes("SECRETLINE")));
  const named = (line: string) => inSillyTavern(all, [`Odile Marsh: ${line}`, "Sam: Hm"]).filter((n) => n.startsWith("Odile Marsh, Bond"));
  assert.deepEqual([named("[Bond: Strangers]"), named("[Bond: Friends]"), named("[Bond: Close Friends]")], [[], ["Odile Marsh, Bond: Friends"], []]);
});

test("the bot gets the rule before its own note, and comes back as it was", () => {
  const before = exportBot(u, ODILE, true, false).json;
  setLevels();
  const levels = levelsOf(bot().fields)!, exported = exportBot(u, ODILE, true), { data } = JSON.parse(exported.json!);
  assert.ok(data.extensions.depth_prompt.prompt.startsWith("End every reply with one line alone, in this form: [Bond: level]."));
  assert.ok(data.extensions.depth_prompt.prompt.endsWith(String(bot().fields.character_note)), "what it says last stays last");
  assert.ok(data.first_mes.endsWith("\n\n[Bond: Strangers]"));
  assert.equal(greetingWithLevel("Hi\n[Bond: Friends]", levels), "Hi\n[Bond: Friends]", "the one of the author stays");

  secret();
  const back = new Universe(worldFromCharacter(readCharacter(Buffer.from(exportBot(u, ODILE, true).png!.data, "base64")), join(root, "back"))), there = listBots(back).bots[0]!;
  assert.deepEqual([there.fields.first_mes, there.fields.character_note, there.fields[LEVELS]], [bot().fields.first_mes, bot().fields.character_note, bot().fields[LEVELS]]);
  assert.deepEqual(back.loadAll().find((c) => c.name === "The wreck")!.level, { bot: there.file, from: "Friends" });

  rmSync(u.file("locations/wreck.md"));
  setLevels("");
  assert.equal(exportBot(u, ODILE, true, false).json, before, "without levels, nothing changes");
});

test("the cards of one bot stay out of the others", () => {
  setLevels();
  secret();
  assert.ok(!exportBot(u, "bram-tillery.yaml", true).json!.includes('"comment": "The wreck"'));
  setLevels({ label: "bond", list: [{ name: "Friends" }] }, "bram-tillery.yaml");
  assert.equal(comes("[Bond: Friends]"), false);
  assert.match(buildSillyTavern(u).notKept[0]!.message, /two bots have levels with the label/);
  assert.ok(exportBot(u, ODILE, true).json!.includes('"comment": "The wreck"'), "one bot alone has no such doubt");
});

test("a level with another name keeps its cards, and one that is gone closes them", () => {
  setLevels();
  secret();
  setLevels({ ...LEVEL_FIELD, list: LEVEL_FIELD.list.map((l) => (l.name === "Friends" ? { name: "Allies" } : l)) });
  assert.equal(u.loadAll().find((c) => c.name === "The wreck")!.level!.from, "Allies");
  setLevels({ label: "Bond", list: [{ name: "Strangers" }] });
  assert.equal(comes("[Bond: Allies]"), false);
  assert.match(buildSillyTavern(u).notKept[0]!.message, /no longer there/);
});

test("the simulator and Try it follow the level, and the lorebook of JanitorAI gets the card off", () => {
  setLevels();
  secret({ id: "11111111-1111-4111-8111-111111111111" });
  const cards = u.loadAll(), hit = (i?: number) => simulate("The wreck", cards, i === undefined ? undefined : atLevel(bot(), i)).hits.find((x) => x.name === "The wreck")!;
  assert.deepEqual([hit().triggered, hit().level, hit(0).triggered, hit(1).triggered, hit(2).triggered, hit(1).level], [false, "Friends", false, true, true, undefined]);

  const look = (line: string) => lookAtTry(u, { provider: "other", url: "http://127.0.0.1:1/v1", key: "", model: "m" }, { file: ODILE, messages: [{ isUser: false, text: `Hm.\n${line}` }, { isUser: true, text: "The wreck?" }] });
  assert.deepEqual([look("[Bond: Strangers]"), look("[Bond: Friends]")].map((v) => [v.cards.find((c) => c.name === "The wreck")!.isBlocked, v.prompt.includes("Odile Marsh laughs more.")]), [[true, false], [false, true]]);

  const { json, inScript } = build(u, true);
  assert.ok(inScript.includes("locations/wreck.md"));
  const data = JSON.parse(json!) as Meta[];
  assert.equal(data.find((e) => e.name === "The wreck")!.enabled, false);
  const card = u.read("locations/wreck.md");
  assert.deepEqual(importJson(u, data.filter((e) => e.id)).conflicts, []);
  assert.equal(u.read("locations/wreck.md"), card, "an import does not turn it off here");
});

test("Sella has levels in a demo of its own, and none in the one of everybody", () => {
  const [plain, tried] = [new Universe(openDemo(root, demoNamed("brackenhold").root, "Brackenhold").root), new Universe(openLevelsDemo(root).root)], SELLA = "sella-quickthorn.yaml";
  const [before, sella] = [plain, tried].map((w) => listBots(w).bots.find((b) => b.file === SELLA)!), { [LEVELS]: levels, ...rest } = sella!.fields;
  assert.deepEqual(rest, before!.fields, "the same Sella, apart from the levels");
  assert.ok(!exportBot(plain, SELLA, true).json!.match(/\[Trust|Nine Days/));
  assert.deepEqual(openLevelsDemo(root), { root: tried.root, isOld: false, isEdited: false });
  assert.equal(tried.config().name, LEVELS_DEMO.name);

  const entries = Object.values(JSON.parse(buildSillyTavern(tried).json!).entries as Record<string, Meta>);
  const at = (level: string) => inSillyTavern(entries, [`Sella: Biscuit?\n\n[Trust: ${level}]`, "Sam: Have you ever been lost?"]).filter((n) => /Nine|Trust/.test(n));
  assert.deepEqual(["Customer", "Companion", "Friend", "Confidant"].map(at), [["Sella Quickthorn, Trust: Customer"], ["Sella Quickthorn, Trust: Companion"], ["The Nine Days", "Sella Quickthorn, Trust: Friend"], ["The Nine Days", "Sella Quickthorn, Trust: Confidant"]]);
  assert.ok(entries.every((e) => e.comment === "The Nine Days" || !String(e.content).includes("What really happened")));
  assert.deepEqual((levels as { list: unknown[] }).list.length, 4);
});
