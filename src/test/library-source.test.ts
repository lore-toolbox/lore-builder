import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { setBotImage } from "../core/bots.js";
import { contentId } from "../core/content-id.js";
import { setCardImage } from "../core/card-images.js";
import { downloadWorld } from "../core/download.js";
import { readListedPages } from "../core/library-index.js";
import { type LibraryFile, Publisher } from "../core/publish.js";
import { exportBot } from "../core/sillytavern.js";
import { shareId } from "../core/shared-world.js";
import { Universe } from "../core/universe.js";
import { onDisk, worldFiles } from "../core/world-files.js";

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-source-")), ODILE = "odile-marsh.yaml";
Object.assign(process.env, { GIT_AUTHOR_NAME: "Demo", GIT_AUTHOR_EMAIL: "demo@example.invalid", GIT_COMMITTER_NAME: "Demo", GIT_COMMITTER_EMAIL: "demo@example.invalid" });
after(() => rmSync(dir, { recursive: true, force: true }));
let made = 0;

const contentOf = (u: Universe) => Object.fromEntries(worldFiles(u).map((p) => [p, readFileSync(onDisk(u, p)).toString("base64")]));

/** The demo world with images on its cards, a draft and a private note, a repo, and computers. */
function start(visibility: "private" | "public" = "private") {
  const n = ++made, u = new Universe(join(dir, `world-${n}`)), repo = join(dir, `repo-${n}.git`), work = join(dir, `work-${n}`), into = join(dir, `into-${n}`);
  cpSync(DEMO, u.root, { recursive: true, filter: (f) => f !== join(DEMO, "card-images") }); // it gives its own
  setBotImage(u, ODILE, PIXEL);
  mkdirSync(u.file("_drafts"), { recursive: true });
  writeFileSync(u.file("_drafts/idea.md"), "---\nname: Idea\n---\nLater.");
  for (const card of ["characters/odile-marsh.md", "locations/harbor.md", "_drafts/idea.md"]) setCardImage(u, card, { data: PIXEL });
  mkdirSync(join(u.root, "notes/characters"), { recursive: true });
  writeFileSync(join(u.root, "notes/characters/odile-marsh.md"), "A secret.");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", repo]);
  const git = (...args: string[]) => execFileSync("git", ["-C", repo, "-c", "core.quotePath=false", ...args], { encoding: "utf8" });
  const bot = (of = u): LibraryFile => { const { fileName, data } = exportBot(of, ODILE, true).png!; return { bot: ODILE, name: fileName, image: Buffer.from(data, "base64") }; };
  bot(); // gives the world its id
  let computers = 0;
  const computer = () => new Publisher(join(dir, `home-${n}-${++computers}`), async () => visibility), p = computer();
  return {
    u, repo, into, p, computer, git, bot, world: { id: shareId(u), universe: u },
    files: () => git("ls-tree", "-r", "--name-only", "main").trim().split("\n").filter((f) => !f.startsWith("thumbnails/")),
    publishBot: async () => { const file = bot(), plan = await p.libraryPlan(repo, file, []); await p.publishImage(repo, file, [], plan.id); },
    send: async (from = p, universe = u, options = {}) => { const world = { id: shareId(universe), universe }, plan = await from.sourcePlan(repo, world, options); await from.publishSource(repo, world, options, plan.id); return plan; },
    source: async (from = p, universe = u) => (await from.libraryState(repo, [], undefined, [{ id: shareId(universe), universe }])).state.sources[0],
    rename: (name: string) => writeFileSync(u.settings, readFileSync(u.settings, "utf8").replace(/^name:.*$/m, `name: ${name}`)),
    byHand: (change: (work: string) => void) => {
      rmSync(work, { recursive: true, force: true });
      execFileSync("git", ["clone", "-q", repo, work]);
      change(work);
      for (const args of [["add", "-A"], ["commit", "-qm", "By hand"], ["push", "-q", "origin", "HEAD:main"]]) execFileSync("git", ["-C", work, ...args]);
    },
  };
}
const rootOf = (got: object) => { assert.ok("root" in got); return new Universe(String(got.root)); };

test("the source of a world goes to a private library, and comes back whole on another computer", async () => {
  const { u, repo, into, p, computer, files, publishBot, send, source } = start();
  await publishBot();
  assert.equal(await source(), undefined);
  const plan = await send();
  assert.deepEqual([plan.folder, plan.kind, plan.isOther, plan.drafts, plan.notes, plan.files], ["Saltmere", "added", false, true, true, worldFiles(u).length]);
  assert.deepEqual(files().filter((f) => f.startsWith("Saltmere/source/")).map((f) => f.slice("Saltmere/source/".length)).sort(), worldFiles(u));
  const there = await source();
  assert.deepEqual([there!.state, there!.root, there!.files], ["same", u.root, worldFiles(u).length]);

  const other = computer(), away = (await other.libraryState(repo, [])).state;
  assert.equal(away.sources[0]!.root, undefined);
  assert.equal(away.isBehind, false);
  assert.equal(away.moves.length, 0);
  const copy = rootOf(await other.getWorld(repo, into, "Saltmere/source"));
  assert.deepEqual(contentOf(copy), contentOf(u));
  assert.ok(existsSync(join(copy.root, "card-images/locations/harbor.png")));
  assert.equal((await source(other, copy))!.state, "same");

  // The other computer goes on from there, and the first one is then asked before it replaces that.
  setCardImage(copy, "locations/harbor.md", { data: null });
  assert.equal((await source(other, copy))!.state, "behind");
  const next = await send(other, copy);
  assert.deepEqual([next.isOther, next.isUsual, next.changes], [false, true, [{ path: "card-images/locations/harbor.png", kind: "removed" }]]);
  assert.equal((await source())!.state, "other");
  assert.equal((await p.sourcePlan(repo, { id: shareId(u), universe: u })).isOther, true);
});

test("a public library only gets the drafts and the private notes when asked", async () => {
  const { files, send, source, u } = start("public");
  const plan = await send(), secret = () => files().filter((f) => /_drafts|\/notes\//.test(f));
  assert.deepEqual([plan.drafts, plan.notes, plan.draftCount, plan.notesCount, secret()], [false, false, 1, 1, []]);
  assert.equal((await source())!.state, "same");
  await send(undefined, u, { drafts: true });
  assert.deepEqual(secret(), ["Saltmere/source/card-images/_drafts/idea.png", "Saltmere/source/world/_drafts/idea.md"]);
  assert.equal((await source())!.state, "same"); // the choice is remembered
});

test("a source follows the name of its world, needs no bot, and leaves the files of others", async () => {
  const { repo, p, git, files, publishBot, send, source, byHand, rename } = start();
  await send();
  assert.deepEqual(readListedPages(git("show", "main:library.json")).map(({ name, path, source: has }) => [name, path, has]), [["Saltmere", "Saltmere", true]]);
  assert.match(git("show", "main:Saltmere/README.md"), /^# Saltmere\n\nThe whole world is in the folder \*\*source\*\*/);
  await publishBot();
  assert.ok(files().includes("Saltmere/bots/Odile Marsh.png")); // in the same folder
  byHand((work) => writeFileSync(join(work, "Saltmere/source/todo.txt"), "mine"));
  assert.equal((await source())!.state, "same");
  rename("Greywater");
  const plan = await send();
  assert.deepEqual([plan.folder, plan.was, plan.changes], ["Greywater", "Saltmere", [{ path: "world.yaml", kind: "changed" }]]);
  assert.ok(files().includes("Greywater/source/todo.txt") && files().includes("Greywater/bots/Odile Marsh.png") && !files().some((f) => f.startsWith("Saltmere/")));

  const { id } = (await source())!;
  await assert.rejects(p.removeSource(repo, "Greywater", "0"), /changed on git/);
  await p.removeSource(repo, "Greywater", id);
  assert.deepEqual(files(), ["Greywater/README.md", "Greywater/bots/Odile Marsh.png", "Greywater/source/todo.txt", "README.md", "library.json"]);
  assert.equal(await source(), undefined);
});

test("a change of the world after the plan is not sent", async () => {
  const { u, repo, p, world, files } = start(), plan = await p.sourcePlan(repo, world);
  setCardImage(u, "locations/harbor.md", { data: null });
  await assert.rejects(p.publishSource(repo, world, {}, plan.id), /changed in the meantime/);
  assert.throws(files); // nothing was sent
});

test("Publish to a private repo of its own takes the images of the cards, and brings them back", async () => {
  const { u, repo, into, p, computer } = start();
  p.setOwnRepo(u.root, repo);
  const publish = async (from: Publisher, of: Universe) => { const plan = await from.plan(of, ""); await from.publish(of, "", {}, plan.id); return plan; };
  await publish(p, u);
  const other = computer(), copy = rootOf(await other.getWorld(repo, into));
  assert.deepEqual(contentOf(copy), contentOf(u));
  // It is known where it comes from: the changes go both ways.
  setCardImage(copy, "locations/harbor.md", { data: null });
  setCardImage(copy, "characters/bram-tillery.md", { data: PIXEL });
  assert.deepEqual((await publish(other, copy)).outgoing.map((c) => [c.path, c.kind]), [["card-images/characters/bram-tillery.png", "added"], ["card-images/locations/harbor.png", "removed"]]);
  assert.equal((await publish(p, u)).incoming.length, 2);
  assert.deepEqual(contentOf(copy), contentOf(u));
});

test("the source in a public library comes from its archive, and only that folder is kept", async () => {
  const { u, repo, into, send, publishBot } = start();
  await publishBot();
  await send();
  const archive = execFileSync("git", ["-C", repo, "archive", "--format=tar.gz", "--prefix=x/", "main"], { maxBuffer: 1e8 });
  const server = createServer((req, res) => { if (req.url === "/a/cut/tar.gz/HEAD") res.end(archive.subarray(0, archive.length >> 1)); else res.end(archive); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    const all = await downloadWorld("https://github.com/a/b", { into, base });
    assert.deepEqual("worlds" in all && [all.worlds, all.images!.map(([path]) => path)], [[{ folder: "Saltmere/source", name: "Saltmere" }], ["Saltmere/bots/Odile Marsh.png"]]);
    assert.deepEqual(contentOf(rootOf(await downloadWorld("https://github.com/a/b", { folder: "Saltmere/source", into, base }))), contentOf(u));
    await assert.rejects(downloadWorld("https://github.com/a/cut", { folder: "Saltmere/source", into, base }), /damaged/);
  } finally { server.close(); }
});

test("the state of each world on git, with one look at each repo", async () => {
  const { u, repo, into, p, computer } = start(), alone = start(), lost = start(), all = [u, alone.u, lost.u];
  assert.deepEqual(await p.worldsState(all, ""), { worlds: {}, repos: [], errors: [] }); // git is an extra
  const publish = async (from: Publisher, of: Universe) => { const plan = await from.plan(of, repo); await from.publish(of, repo, {}, plan.id); };
  const state = async () => { const { worlds, repos, errors } = await p.worldsState(all, repo); return [all.map((w) => worlds[w.root]?.state), repos.length, errors.length]; };
  p.setOwnRepo(lost.u.root, join(dir, "nowhere.git"));
  assert.deepEqual(await state(), [["new", "new", undefined], 1, 1]);
  await publish(p, u);
  assert.deepEqual(await state(), [["same", "new", undefined], 1, 1]);
  setCardImage(u, "locations/harbor.md", { data: null });
  assert.deepEqual((await state())[0], ["behind", "new", undefined]);
  await publish(p, u);
  const other = computer(), copy = rootOf(await other.getWorld(repo, into, undefined, repo));
  setCardImage(copy, "characters/bram-tillery.md", { data: PIXEL });
  await publish(other, copy);
  assert.deepEqual((await state())[0], ["ahead", "new", undefined]);
  setCardImage(u, "characters/odile-marsh.md", { data: null });
  assert.deepEqual((await state())[0], ["both", "new", undefined]);
  await publish(p, u);
  assert.deepEqual((await state())[0], ["same", "new", undefined]);
});

test("My worlds knows the sources in the library, without a repo for the worlds", async () => {
  const { u, repo, p, world, send } = start(), other = start().world;
  const state = async (...worlds: { id: string; universe: Universe }[]) => (await p.sourcesState(repo, worlds)).sources.map((s) => [s.root, s.state]);
  assert.deepEqual(await state(world, other), []);
  await send();
  assert.deepEqual(await state(world, other), [[u.root, "same"]]);
  setCardImage(u, "characters/bram-tillery.md", { data: PIXEL });
  assert.deepEqual(await state(world, other), [[u.root, "behind"]]);
  await send();
  assert.deepEqual(await state(world, other), [[u.root, "same"]]);
  assert.deepEqual(await state(other), []); // the source of a world that is not here
});

test("a bot takes the source of its world along, in one change of the repo", async () => {
  const { u, repo, p, git, world, bot, source } = start(), count = () => Number(git("rev-list", "--count", "main"));
  const local = (file: LibraryFile) => [{ path: file.name, id: contentId(file.image), key: `${world.id}/${ODILE}` }];
  const send = async (isIncluded: boolean) => {
    const file = bot(), along = isIncluded ? { world } : undefined, plan = await p.libraryPlan(repo, file, local(file), undefined, along);
    await p.publishImage(repo, file, local(file), plan.id, along);
    return plan;
  };
  const first = await send(true);
  assert.deepEqual([first.kind, first.source?.kind, count()], ["added", "added", 1]);
  assert.equal((await source())?.state, "same");
  assert.match(git("log", "-1", "--format=%s"), /, with the source of its world$/m);
  assert.deepEqual([(await send(true)).source?.kind, count()], ["same", 1]); // nothing to send
  // Only the source changes: the bot stays as it is.
  setCardImage(u, "characters/bram-tillery.md", { data: PIXEL });
  assert.equal((await source())?.state, "behind");
  assert.deepEqual([(await send(false)).kind, count()], ["same", 1]);
  const next = await send(true);
  assert.deepEqual([next.kind, next.source?.kind, next.source?.changes.map((c) => c.path), count()], ["same", "changed", ["card-images/characters/bram-tillery.png"], 2]);
  assert.equal((await source())?.state, "same");
  // What was shown is what goes out.
  const file = bot(), plan = await p.libraryPlan(repo, file, local(file), undefined, { world });
  setCardImage(u, "characters/bram-tillery.md", { data: null });
  await assert.rejects(p.publishImage(repo, file, local(file), plan.id, { world }), /its world or the repo changed in the meantime/);
  assert.equal(count(), 2);
});
