import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { type AiSettings, aiContext, suggestText } from "../core/ai.js";
import { backUp, restoreBackup } from "../core/backup.js";
import { listBots } from "../core/bots.js";
import { readChat } from "../core/chat.js";
import { findConflicts, planConflicts } from "../core/checkup.js";
import { ConflictError, createCard, type InsideTo, moveCard, removeCard, saveCard } from "../core/edit.js";
import { build } from "../core/export.js";
import { LearnStore, lookAtChat, readPart } from "../core/learn.js";
import { lostNotes, readNotes, saveNotes, versionOf } from "../core/notes.js";
import { pageFile, readPage, savePage } from "../core/page.js";
import { buildSillyTavern, exportBot } from "../core/sillytavern.js";
import { listTrash, restoreCard } from "../core/trash.js";
import { tryBot } from "../core/try-bot.js";
import { hash, Universe } from "../core/universe.js";
import { deleteWorld, restoreWorld } from "../core/deleted.js";
import { RecentWorlds } from "../core/worlds.js";

const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-notes-"));
const ODILE = "characters/odile-marsh.md", HARBOR = "locations/harbor.md", BELL = "locations/harbor/drowned-bell.md";

/** An AI that keeps all that it gets. */
let got = "";
const provider = createServer(async (req, res) => {
  for await (const chunk of req) got += chunk;
  res.end(JSON.stringify({ choices: [{ message: { content: "<none/>" }, finish_reason: "stop" }] }));
});
let settings: AiSettings;
before(async () => {
  await new Promise<void>((done) => provider.listen(0, "127.0.0.1", done));
  settings = { provider: "other", url: `http://127.0.0.1:${(provider.address() as { port: number }).port}/v1`, key: "", model: "m" };
});
after(() => { provider.close(); provider.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

let made = 0;
function fresh() {
  const root = join(dir, `world-${++made}`);
  cpSync(DEMO, root, { recursive: true });
  rmSync(join(root, "notes"), { recursive: true, force: true }); // the one of the demo
  return new Universe(root);
}
const write = (u: Universe, rel: string, notes: string) => saveCard(u, rel, versionOf(u, rel), { fields: {}, notes });
const remove = (u: Universe, rel: string, to?: InsideTo) => removeCard(u, rel, versionOf(u, rel), to);

test("notes are saved next to the cards, and their file goes away with them", () => {
  const u = fresh(), file = u.read(ODILE), before = versionOf(u, ODILE);
  assert.equal(before, hash(file));
  write(u, ODILE, "  She lit the wrong lamp.\r\nNobody knows. ");
  assert.deepEqual([u.read(ODILE), readNotes(u, ODILE)], [file, "She lit the wrong lamp.\nNobody knows."]);
  assert.throws(() => saveCard(u, ODILE, before, { fields: {}, notes: "x" }), ConflictError); // they changed since
  saveCard(u, ODILE, versionOf(u, ODILE), { fields: { summary: "Keeper" } });
  assert.match(readNotes(u, ODILE), /wrong lamp/); // an edit of the rest leaves them
  write(u, ODILE, " ");
  assert.ok(!existsSync(u.notes));
});

test("nothing that leaves the world has the notes", async () => {
  const u = fresh(), MARK = "xyzzy-private";
  for (const p of u.paths()) saveNotes(u, p, `${MARK} ${p}`);
  const noNotes = (what: string, text: string) => { assert.ok(text.length > 100, what); assert.ok(!text.includes(MARK), what); };
  noNotes("JanitorAI", build(u).json!);
  noNotes("SillyTavern", buildSillyTavern(u, false).json!);
  for (const { file } of listBots(u).bots) {
    const { json, png } = exportBot(u, file, true, false, undefined, true), image = Buffer.from(png!.data, "base64");
    noNotes("bot", json!);
    // In the image, the character is text in base64, which can also be compressed.
    for (let at = 8; at < image.length;) {
      const size = image.readUInt32BE(at), type = image.toString("latin1", at + 4, at + 8), data = image.subarray(at + 8, at + 8 + size);
      at += size + 12;
      if (type === "IDAT" || size < 100) continue;
      const raw = data.toString("latin1"), text = Buffer.from(raw.slice(raw.indexOf("\0") + 1), "base64").toString("utf8");
      noNotes(`image, ${type}`, raw + text);
      if (type === "zTXt") noNotes("image", inflateSync(data.subarray(data.indexOf(0) + 2)).toString("latin1"));
    }
  }
  savePage(u, readPage(u).hash, { items: u.paths().map((card) => ({ card })) });
  noNotes("page", pageFile(u));

  const store = new LearnStore(join(dir, "learnt")), edit = { fields: {}, notes: `${MARK} not saved` };
  noNotes("write with AI", aiContext(u, { path: ODILE, edit }).text);
  await suggestText(u, settings, { path: ODILE, edit, idea: "Harbor, Bram Tillery" }).catch(() => {});
  for (let i = 0; i < planConflicts(u, store, settings).requests; i++) await findConflicts(u, store, settings, i).catch(() => {});
  await tryBot(u, settings, { file: "odile-marsh.yaml", messages: [{ isUser: true, text: "Tell me about the harbor and Bram Tillery." }] });
  const lines = [{ user_name: "a", character_name: "b" }, { name: "Odile Marsh", is_user: false, mes: "\"The harbor is closed.\"" }, { name: "Nell", is_user: true, mes: "Why?" }];
  const chat = readChat(lines.map((l) => JSON.stringify(l)).join("\n"), "Odile.jsonl")!, part = lookAtChat(u, store, settings, { chat }).parts[0]!;
  await readPart(u, store, settings, { chat, from: part.from, to: part.to });
  assert.ok(got.split("\"messages\"").length > 4);
  noNotes("AI", got);
});

test("notes follow their card, with what is inside it", () => {
  const u = fresh();
  write(u, HARBOR, "The tide tables are wrong.");
  write(u, BELL, "The bell is a copy.");
  const { path } = moveCard(u, HARBOR, versionOf(u, HARBOR), "_drafts"), bell = path.replace(".md", "/drowned-bell.md");
  assert.deepEqual([readNotes(u, path), readNotes(u, bell)], ["The tide tables are wrong.", "The bell is a copy."]);
  assert.deepEqual([readNotes(u, HARBOR), readNotes(u, BELL), existsSync(join(u.notes, "locations"))], ["", "", false]);

  remove(u, path, "trash");
  assert.deepEqual([readNotes(u, path), readNotes(u, bell), lostNotes(u)], ["", "", []]);
  const [item] = listTrash(u);
  assert.deepEqual([item!.name, item!.inside, listTrash(u).length], ["Harbor", 2, 3]); // the notes are not items
  const back = restoreCard(u, item!.file, true);
  assert.deepEqual([readNotes(u, back), readNotes(u, bell), listTrash(u)], ["The tide tables are wrong.", "The bell is a copy.", []]);

  // What was inside goes to the inbox with its own.
  const { moved } = remove(u, back, "inbox");
  assert.equal(readNotes(u, moved[bell]!), "The bell is a copy.");
  // Another type moves the card to another section.
  write(u, ODILE, "Hers.");
  const now = saveCard(u, ODILE, versionOf(u, ODILE), { fields: { tags: ["item"] }, notes: "Still hers." }).path;
  assert.deepEqual([now.split("/")[0], readNotes(u, now)], ["items", "Still hers."]);
});

test("notes whose card is gone are told, and a new card does not get them", () => {
  const u = fresh();
  write(u, ODILE, "Hers.");
  renameSync(u.file(ODILE), join(dir, "elsewhere.md"));
  assert.match(lostNotes(u).map((p) => p.message).join(), /^notes\/characters\/odile-marsh\.md has/);
  const path = createCard(u, { name: "Odile Marsh", to: "characters" });
  assert.deepEqual([path, readNotes(u, path)], ["characters/odile-marsh-2.md", ""]);
  // A card that comes back from the trash can does not replace them either.
  write(u, path, "Another one.");
  remove(u, path);
  mkdirSync(join(u.notes, "characters"), { recursive: true });
  writeFileSync(u.notesOf(path), "Lost.");
  const back = restoreCard(u, listTrash(u)[0]!.file);
  assert.deepEqual([readNotes(u, back), readFileSync(u.notesOf(path), "utf8")], ["Another one.", "Lost."]);
});

test("notes go with a backup, and with a world that is deleted then restored", () => {
  const u = fresh(), recent = new RecentWorlds(join(dir, "recent.json"));
  write(u, ODILE, "First.");
  const name = backUp(u).split(/[\\/]/).at(-1)!;
  write(u, ODILE, "Second.");
  restoreBackup(u, name);
  assert.equal(readNotes(u, ODILE), "First.");
  const { folder, leftovers } = deleteWorld(u, u.name, recent);
  assert.deepEqual([leftovers, readNotes(new Universe(folder), ODILE)], [true, "First."]); // the demo has other files
  assert.ok(!existsSync(u.notes));
  assert.equal(readNotes(new Universe(restoreWorld(folder, recent)), ODILE), "First.");
});
