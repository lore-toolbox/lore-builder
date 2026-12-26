import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createBot, listBots, saveBot, setBotImage } from "../core/bots.js";
import { readCharacter } from "../core/character-file.js";
import { downloadWorld } from "../core/download.js";
import { Library } from "../core/library.js";
import { libraryFile } from "../core/names.js";
import { type LibraryFile, Publisher } from "../core/publish.js";
import { exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", ODILE = "odile-marsh.yaml", PATH = "Saltmere - Odile Marsh.png";
const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-library-"));
Object.assign(process.env, { GIT_AUTHOR_NAME: "Demo", GIT_AUTHOR_EMAIL: "demo@example.invalid", GIT_COMMITTER_NAME: "Demo", GIT_COMMITTER_EMAIL: "demo@example.invalid" });
after(() => rmSync(dir, { recursive: true, force: true }));
let made = 0;
const repo = join(dir, "library.git");
execFileSync("git", ["init", "-q", "--bare", "-b", "main", repo]);
const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
const filesIn = () => git("ls-tree", "-r", "--name-only", "main").split("\n");
const computer = () => new Publisher(join(dir, `home-${++made}`), async () => "private");
function newWorld() {
  const u = new Universe(join(dir, `world-${++made}`));
  cpSync(DEMO, u.root, { recursive: true });
  setBotImage(u, ODILE, PIXEL);
  return u;
}
const imageOf = (u: Universe, bot = ODILE): LibraryFile => ({ bot, name: libraryFile(u.name, String(listBots(u).bots.find((b) => b.file === bot)!.name)), image: Buffer.from(exportBot(u, bot, true).png!.data, "base64") });
async function publish(p: Publisher, u: Universe, bot = ODILE) {
  const plan = await p.libraryPlan(u, repo, imageOf(u, bot));
  await p.publishImage(u, repo, imageOf(u, bot), plan.id);
  return plan;
}

test("a bot goes to the library, then its new versions take its place", async () => {
  const u = newWorld(), p = computer();
  const plan = await p.libraryPlan(u, repo, imageOf(u));
  assert.deepEqual([plan.path, plan.kind, plan.visibility], [PATH, "added", "private"]);
  assert.throws(() => filesIn()); // a plan sends nothing
  await publish(p, u);
  assert.deepEqual(filesIn(), [PATH]);
  assert.equal((await p.libraryPlan(u, repo, imageOf(u))).kind, "same");

  writeFileSync(u.file("locations/harbor.md"), u.read("locations/harbor.md") + "\nIt smells of tar.\n");
  await assert.rejects(p.publishImage(u, repo, imageOf(u), plan.id), /changed in the meantime/);
  assert.equal((await publish(p, u)).kind, "changed");
  // From another computer, the same bot of the same world is recognized.
  assert.equal((await computer().libraryPlan(u, repo, imageOf(u))).kind, "same");

  // Another name: the former file goes away.
  const [bot] = listBots(u).bots;
  saveBot(u, ODILE, bot!.hash, { name: "Odile" });
  assert.equal((await publish(p, u)).was, PATH);
  assert.deepEqual(filesIn(), ["Saltmere - Odile.png"]);
  saveBot(u, ODILE, listBots(u).bots[0]!.hash, { name: "Odile Marsh" });
  await publish(p, u);
});

test("another world with the same names never takes the place of the first", async () => {
  const other = newWorld(), p = computer(), before = git("rev-parse", `main:${PATH}`);
  assert.equal((await publish(p, other)).path, "Saltmere - Odile Marsh 2.png");
  assert.equal(git("rev-parse", `main:${PATH}`), before);
  const wren = createBot(other, "Wren / Ashby");
  setBotImage(other, wren, PIXEL);
  assert.equal((await publish(p, other, wren)).path, "Saltmere - Wren Ashby.png");
});

test("a library is read with git, and opened from a link, without the other files", async () => {
  const work = join(dir, "work");
  execFileSync("git", ["clone", "-q", repo, work]);
  writeFileSync(join(work, "plain.png"), Buffer.from(PIXEL, "base64"));
  writeFileSync(join(work, "broken.png"), "x");
  writeFileSync(join(work, "README.md"), "Mine");
  execFileSync("git", ["-C", work, "add", "."]);
  execFileSync("git", ["-C", work, "commit", "-q", "-m", "More"]);
  execFileSync("git", ["-C", work, "push", "-q", "origin", "main"]);

  const library = new Library(), view = library.open(await computer().libraryImages(repo));
  assert.deepEqual(view.images.map((i) => i.path), ["Saltmere - Odile Marsh 2.png", PATH, "Saltmere - Wren Ashby.png"]);
  assert.deepEqual(view.images[1], { path: PATH, name: "Odile Marsh", creator: "", world: "Saltmere", cards: 13, hasTree: true });
  assert.equal(readCharacter(library.image(view.id, PATH)!).world!.name, "Saltmere");
  assert.deepEqual([library.image("x", PATH), library.image(view.id, "README.md"), library.image("", PATH)], [undefined, undefined, undefined]);

  const archive = execFileSync("git", ["-C", repo, "archive", "--format=tar.gz", "--prefix=library-1/", "main"], { maxBuffer: 1e8 });
  const server = createServer((_, res) => res.end(archive));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const got = await downloadWorld("https://github.com/a/library", undefined, join(dir, "got"), `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    assert.ok("worlds" in got);
    assert.deepEqual([got.worlds, got.images!.map(([p]) => p)], [[], view.images.map((i) => i.path)]);
    assert.ok(got.images![1]![1].equals(library.image(view.id, PATH)!));
  } finally { server.close(); }
});

test("an empty library says so", async () => {
  const empty = join(dir, "empty.git");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", empty]);
  const images = await computer().libraryImages(empty);
  assert.throws(() => new Library().open(images), /no image with a character/);
  await assert.rejects(computer().libraryImages(""), /Choose a git repo/);
  assert.ok(!readFileSync(join(DEMO, "world.yaml"), "utf8").includes("share_id"));
});
