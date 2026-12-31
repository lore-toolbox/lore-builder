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
import { greetingWithLevel, isNoteWithLevels, keyFromLevel, levelIn, levelKey, LEVELS, levelsOf, levelsProblem, momentIn, noteWithLevels, reminderOf } from "../core/levels.js";
import { janitorScript } from "../core/janitor-script.js";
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
  assert.equal(levelIn(levels, ["[Bond: Friends]", "[Bond: Enemies]"]), 1, "a level that does not exist changes nothing");
  assert.equal(levelIn(levels, ["We are friends."]), -1);
  assert.equal(levelIn(french, ["[Lien: Ami(e) / proche]"]), 1);
  assert.equal(levelIn(french, ["[LIEN: HABITUÉ]"]), 0);
  for (const key of [levelKey(french, 0), keyFromLevel("a/b", french, { wholeWords: true, isCaseSensitive: false, from: 1, within: 2 })]) assert.doesNotMatch(key.slice(1, key.lastIndexOf("/")), /\//, "a slash would end the key");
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
  assert.deepEqual([named("[Bond: Strangers]"), named("[Bond: Friends]"), named("[Bond: Close Friends]")], [["Odile Marsh, Bond: Strangers (reminder)"], ["Odile Marsh, Bond: Friends", "Odile Marsh, Bond: Friends (reminder)"], ["Odile Marsh, Bond: Close Friends (reminder)"]]);
  assert.deepEqual([named("Hm."), named("[Bond: Enemies]")], [["Odile Marsh, Bond (reminder)"], ["Odile Marsh, Bond (reminder)"]], "no level is said");
});

test("replies without the line keep the level, and the keys are searched no further than before", () => {
  setLevels();
  secret();
  const quiet = (n: number) => Array.from({ length: n }, (_, i) => (i % 2 ? "Odile Marsh: *She nods.*" : "Sam: Hm"));
  const comes = (chat: string[], depth = 2, injected = "") => inSillyTavern(entriesNow(), chat, depth, injected).includes("The wreck");
  const friends = "Odile Marsh: Hello.\n[Bond: Friends]";
  assert.ok(comes([friends, ...quiet(8), "Sam: The wreck?"]));
  assert.ok(comes([friends, ...quiet(8), "Odile Marsh: Hm.\n[Bond: Enemies]", "Sam: The wreck?"]));
  assert.ok(!comes([friends, "Odile Marsh: [Bond: Strangers]", ...quiet(8), "Sam: The wreck?"]), "the last one said");
  assert.ok(!comes([friends, ...quiet(30), "Sam: The wreck?"]), "too far");
  assert.ok(comes([friends, "Odile Marsh: The wreck.", "Sam: Hm"]));
  assert.ok(!comes([friends, "Sam: The wreck?", "Odile Marsh: Hm.", "Sam: Hm"]), "its keys are in the 2 newest messages only");
  assert.ok(!comes([friends, "Sam: Hm"], 2, "The wreck"), "nor in what SillyTavern adds after them");
  for (const [more, chat, isThere] of [
    [{ secondary: ["storm"] }, ["Sam: storm", "Odile Marsh: Hm.", "Sam: The wreck?"], false], [{ secondary: ["storm"], logic: "not_any" }, ["Sam: storm", "Odile Marsh: Hm.", "Sam: The wreck?"], true],
    [{ secondary: ["storm"], logic: "not_any" }, ["Odile Marsh: storm", "Sam: The wreck?"], false], [{ keys: ["/wr[ae]ck$/m"] }, ["Odile Marsh: A wrack\nHm", "Sam: Hm"], true],
    [{ keys: ["/wr[ae]ck/"] }, ["Sam: wrack", "Odile Marsh: Hm", "Sam: Hm"], false], [{ sillytavern: { scanDepth: 3 } }, ["Sam: wreck", "Odile Marsh: Hm", "Sam: Hm"], true],
    [{ constant: true, keys: [] }, quiet(8), true],
  ] as [Meta, string[], boolean][]) {
    secret(more);
    assert.equal(comes([friends, ...chat]), isThere, `${JSON.stringify(more)} ${chat.join(" | ")}`);
  }
  // With the texts of other cards to search too, the messages cannot be counted: as before.
  secret();
  const chained = Object.values(JSON.parse(buildSillyTavern(u, true).json!).entries as Record<string, Meta>);
  assert.ok(inSillyTavern(chained, [friends, "Sam: Hm"], 2, "The wreck").includes("The wreck"));
  assert.ok(!inSillyTavern(chained, [friends, ...quiet(4), "Sam: The wreck?"]).includes("The wreck"));
});

test("searching far stays fast on long replies", () => {
  setLevels();
  secret({ secondary: ["storm"], logic: "not_any" });
  const long = `Odile Marsh: ${"The wreckage [of] a word ".repeat(400)}`, entries = entriesNow(), start = performance.now();
  inSillyTavern(entries, ["[Bond: Friends]", ...Array(20).fill(long) as string[]]);
  assert.ok(performance.now() - start < 1000);
});

test("the bot is reminded of its level near the end of the chat, and of what leads to the next one", () => {
  setLevels();
  const reminders = () => (JSON.parse(exportBot(u, ODILE, true).json!).data.character_book.entries as { comment: string; content: string; extensions: Meta }[]).filter((e) => e.comment.endsWith("(reminder)"));
  const [first, afterDrop, second, , last, lost] = reminders();
  assert.match(first!.content, /^Until now: \[Bond: Strangers\]\. The next level is Friends\. What leads to it: They mend the lamp together\n[\s\S]*write \[Bond: Friends\]\. If not, write \[Bond: Strangers\]\.$/);
  assert.match(second!.content, /What leads to it: a real moment/);
  assert.match(last!.content, /^Until now: \[Bond: Close Friends\]\.\nWhat makes the level drop: [\s\S]*fits: \[Bond: Friends\] or \[Bond: Strangers\]\. If not, write \[Bond: Close Friends\]\.$/);
  assert.match(afterDrop!.content, /^Until now: \[Bond: Strangers\]\. The level went down not long ago\./);
  assert.ok(lost!.content.includes("one of these: Strangers, Friends, Close Friends."));
  assert.deepEqual([first!.extensions.position, first!.extensions.depth, first!.extensions.ignore_budget, first!.extensions.triggers], [4, 1, true, ["normal", "continue", "swipe", "regenerate"]]);

  const speaks = (language: string) => { saveBot(u, ODILE, bot().hash, { language }); return reminders()[0]!.content; };
  assert.match(speaks("fr"), /^Jusqu'ici : \[Bond: Strangers\]\. Le niveau suivant est Friends\./);
  assert.match(JSON.parse(exportBot(u, ODILE, true).json!).data.extensions.depth_prompt.prompt, /^Finis chacune de tes réponses/);
  assert.match(speaks("de"), /The rest of your reply stays in German\.$/);
});

test("an image of version 0.8 gives back the note of the author too", () => {
  const levels = levelsOf({ [LEVELS]: LEVEL_FIELD })!;
  const old = "End every reply with one line alone, in this form: [Bond: level]. It says where things stand between {{char}} and {{user}}. The levels, in this order: Strangers, Friends, Close Friends. Start at Strangers, then keep the level of your previous reply. "
    + "Go to the next one only after a real moment between {{char}} and {{user}}, one level at a time, never two in the same scene. Write this line even when you stop to wait for {{user}}, and never speak of it in the story.\nWhat leads to a level:\n- Friends: They mend the lamp together\n\nWait for them.";
  assert.ok(isNoteWithLevels(old, "Wait for them.", levels, "fr"));
  assert.ok(isNoteWithLevels(noteWithLevels("Wait for them.", levels, "fr"), "Wait for them.", levels, "fr"));
  assert.ok(!isNoteWithLevels(`${old} More.`, "Wait for them.", levels));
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
  const at = (level: string) => inSillyTavern(entries, [`Sella: Biscuit?\n\n[Trust: ${level}]`, "Sam: Have you ever been lost?"]).filter((n) => /Nine|Trust/.test(n) && !n.endsWith("(reminder)"));
  assert.deepEqual(["Customer", "Companion", "Friend", "Confidant"].map(at), [["Sella Quickthorn, Trust: Customer"], ["Sella Quickthorn, Trust: Companion"], ["The Nine Days", "Sella Quickthorn, Trust: Friend"], ["The Nine Days", "Sella Quickthorn, Trust: Confidant"]]);
  assert.ok(entries.every((e) => e.comment === "The Nine Days" || !String(e.content).includes("What really happened")));
  assert.deepEqual((levels as { list: unknown[] }).list.length, 4);
});

test("a level can drop, and does not come back for what happened before", () => {
  const list = [{ name: "Rivals" }, { name: "Strangers", leads: "They share a meal" }, { name: "Friends", leads: "They mend the lamp together", drops: "{{user}} breaks a promise" }, { name: "Close" }];
  setLevels({ label: "Bond", list });
  const all = () => entriesNow().filter((e) => String(e.comment).startsWith("Odile Marsh, Bond"));
  const says = (...names: string[]) => {
    const come = inSillyTavern(all(), [...names.flatMap((n) => [`Odile Marsh: Hm.\n[Bond: ${n}]`, "Sam: Hm"])]);
    assert.equal(come.length, 1, "one reminder, never two");
    return all().find((e) => e.comment === come[0])!;
  };
  // What makes it drop is the one of the level where the bot is, and it can go down by several.
  assert.match(String(says("Strangers", "Friends").content), /What makes the level drop: \{\{user\}\} breaks a promise\n.*now fits: \[Bond: Strangers\] or \[Bond: Rivals\]\. If what leads to the next level has happened, write \[Bond: Close\]\. If not, write \[Bond: Friends\]\.$/);
  assert.match(String(says("Strangers").content), /drop: \{\{user\}\} does something serious[^\n]*as at an earlier level[^\n]*\n.*write \[Bond: Rivals\] at once/);
  assert.doesNotMatch(String(says("Rivals").content), /drop/, "nothing is below the first one");
  // After a drop, what led to the level is not said: the model would find it in the chat again.
  const fell = says("Friends", "Strangers", "Strangers");
  assert.equal(fell.comment, "Odile Marsh, Bond: Strangers, after a drop (reminder)");
  assert.doesNotMatch(String(fell.content), /mend the lamp/);
  assert.match(String(fell.content), /has already counted[\s\S]*truly makes up for it/);
  assert.equal(says("Friends", "Strangers", "Friends").comment, "Odile Marsh, Bond: Friends (reminder)", "back up: as before");
  assert.equal(says("Close", "Friends", "Strangers", "Friends").comment, "Odile Marsh, Bond: Friends, after a drop (reminder)", "not yet where it was");
  assert.equal(says("Friends", ...Array(12).fill("Strangers") as string[]).comment, "Odile Marsh, Bond: Strangers (reminder)", "in the end, it can go up as any other");

  const look = (...lines: string[]) => lookAtTry(u, { provider: "other", url: "http://127.0.0.1:1/v1", key: "", model: "m" }, { file: ODILE, messages: lines.map((l) => ({ isUser: false, text: `Hm.\n[Bond: ${l}]` })) }).prompt.includes("went down not long ago");
  assert.deepEqual([look("Strangers", "Friends"), look("Friends", "Strangers")], [false, true]);
});

test("the story can start above the lowest level, and an earlier image still gives back its note", () => {
  const list = [{ name: "Hostile" }, { name: "Strangers" }, { name: "Friends" }];
  setLevels({ label: "Bond", list, start: "strangers" });
  const levels = levelsOf(bot().fields)!, { data } = JSON.parse(exportBot(u, ODILE, true).json!);
  assert.equal(levels.start, "Strangers");
  assert.ok(data.first_mes.endsWith("[Bond: Strangers]"));
  assert.match(data.extensions.depth_prompt.prompt, /Start at Strangers\./);
  const back = new Universe(worldFromCharacter(readCharacter(Buffer.from(exportBot(u, ODILE, true).png!.data, "base64")), join(root, "back-start"))), there = listBots(back).bots[0]!;
  assert.deepEqual([there.fields.first_mes, there.fields.character_note, there.fields[LEVELS]], [bot().fields.first_mes, bot().fields.character_note, bot().fields[LEVELS]]);
  assert.equal(levelsOf({ [LEVELS]: { label: "Bond", list, start: "Gone" } })!.start, undefined);

  const before = levelsOf({ [LEVELS]: LEVEL_FIELD })!, old = "End every reply with one line alone, in this form: [Bond: level]. It says where things stand between {{char}} and {{user}}. The levels, in this order: Strangers, Friends, Close Friends. Start at Strangers. "
    + "Before you write the line, look again at what just happened: if what leads to the next level has happened, go to that level. If not, keep the same one. Go up one level at a time, never two in the same scene. "
    + "Write this line even when you stop to wait for {{user}}, and never speak of it in the story.\nWhat leads to a level:\n- Friends: They mend the lamp together\n\nWait for them.";
  assert.ok(isNoteWithLevels(old, "Wait for them.", before));
});

test("with a pace, the next level is only offered once the bot was at its level for that many messages", () => {
  const list = [{ name: "Strangers" }, { name: "Friends", leads: "They mend the lamp together" }, { name: "Close" }];
  setLevels({ label: "Bond", list, pace: 6 });
  const all = entriesNow().filter((e) => String(e.comment).endsWith("(reminder)")), levels = levelsOf(bot().fields)!;
  /** The replies of the bot, each with one message of the user after it. */
  const says = (...names: string[]) => {
    const chat = names.flatMap((n) => [`Odile Marsh: Hm.${n && `\n[Bond: ${n}]`}`, "Sam: Hm"]), come = inSillyTavern(all, chat), { at, moment } = momentIn(levels, chat);
    assert.equal(come.length, 1, `one reminder, never ${come.length}`);
    const { comment, content } = all.find((e) => e.comment === come[0])!;
    assert.equal(content, reminderOf(levels, at, undefined, moment), "Try it says the same");
    return String(comment).replace(/^Odile Marsh, Bond: | \(reminder\)$/g, "");
  };
  const S = "Strangers", F = "Friends";
  assert.deepEqual([[S], [S, S, S], [S, S, S, S]].map((c) => says(...c)), ["Strangers, too early for the next", "Strangers, too early for the next", "Strangers"], "from the start of the chat too");
  assert.deepEqual([[S, S, S, S, F], [S, F, F, F], [S, F, F, F, F], [S, F, "", "", ""]].map((c) => says(...c)), ["Friends, too early for the next", "Friends, too early for the next", "Friends", "Friends"], "a reply without the line changes nothing");
  assert.deepEqual([[F, F, S], [F, S, S, S, S]].map((c) => says(...c)), ["Strangers, after a drop, too early for the next", "Strangers, after a drop"]);
  assert.equal(says(S, S, S, S, F, "Close"), "Close", "the last one waits for nothing");

  const held = reminderOf(levels, 1, undefined, "held"), first = reminderOf(levels, 0, "fr", "held");
  assert.ok(!held.includes("[Bond: Close]") && held.includes("write [Bond: Strangers] at once"), "a drop does not wait");
  assert.equal(first, "Il est trop tôt pour monter d'un niveau, quoi qu'il soit arrivé.\nTermine ta réponse par cette ligne seule : [Bond: Strangers]");
  assert.match(reminderOf(levels, 1, undefined, "fell"), /already counted.*too early/);
  for (const pace of [0, 1.5, "6", 301]) assert.ok(levelsProblem({ label: "Bond", list, pace }));
  assert.ok(janitorScript(u, ODILE).notes.some((n) => n.message.includes("cannot count")));
});

test("the longest pace stays fast on long replies", () => {
  setLevels({ label: "Bond", list: LEVEL_FIELD.list, pace: 300 });
  const long = `Odile Marsh: ${"The wreckage [of] a word ".repeat(120)}\n[Bond: Friends]`, entries = entriesNow(), start = performance.now();
  for (const reply of [long, long.replace("[Bond: Friends]", "")]) assert.equal(inSillyTavern(entries, Array(320).fill(reply) as string[]).filter((n) => n.endsWith("(reminder)")).length, 1);
  assert.ok(performance.now() - start < 2000, `${performance.now() - start} ms`);
});
