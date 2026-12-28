import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { setBotImage } from "../core/bots.js";
import { readIndex, readListedPages } from "../core/library-index.js";
import { pageFolder, readPageList } from "../core/library-pages.js";
import { addPicture, readPage, savePage } from "../core/page.js";
import type { PageChoices } from "../core/page-format.js";
import { characterIn } from "../core/png.js";
import { type LibraryFile, Publisher } from "../core/publish.js";
import { libraryReadmes } from "../core/readme.js";
import { exportBot } from "../core/sillytavern.js";
import { shareId } from "../core/shared-world.js";
import { Universe } from "../core/universe.js";

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64");
const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-pages-")), ODILE = "odile-marsh.yaml";
Object.assign(process.env, { GIT_AUTHOR_NAME: "Demo", GIT_AUTHOR_EMAIL: "demo@example.invalid", GIT_COMMITTER_NAME: "Demo", GIT_COMMITTER_EMAIL: "demo@example.invalid" });
after(() => rmSync(dir, { recursive: true, force: true }));
let made = 0;

/** A world, a repo for the library, and a computer. */
function start() {
  const n = ++made, u = new Universe(join(dir, `world-${n}`)), repo = join(dir, `library-${n}.git`), work = join(dir, `work-${n}`), p = new Publisher(join(dir, `home-${n}`), async () => "private");
  cpSync(DEMO, u.root, { recursive: true, filter: (f) => f !== join(DEMO, "page") && !/(bram-tillery|ines-corran)\.(yaml|png)$/.test(f) });
  setBotImage(u, ODILE, PIXEL);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", repo]);
  const git = (...args: string[]) => execFileSync("git", ["-C", repo, "-c", "core.quotePath=false", ...args], { encoding: "utf8" });
  const bot = (): LibraryFile => { const { fileName, data } = exportBot(u, ODILE, true).png!; return { bot: ODILE, name: fileName, image: Buffer.from(data, "base64") }; };
  bot(); // gives the world its id
  const world = { id: shareId(u), universe: u }, state = async () => (await p.libraryState(repo, [], undefined, [world])).state;
  return {
    u, repo, p, world, state, bot, git,
    read: (path: string) => git("show", `main:${path}`), files: () => git("ls-tree", "-r", "--name-only", "main").trim().split("\n").filter((f) => !f.startsWith("thumbnails/")),
    choose: (change: Partial<PageChoices>) => { const { choices, hash } = readPage(u); savePage(u, hash, { ...choices, ...change }); },
    publish: async () => { const plan = await p.pagePlan(repo, world); await p.publishPage(repo, world, plan.id); return plan; },
    publishBot: async () => { const file = bot(), plan = await p.libraryPlan(repo, file, []); await p.publishImage(repo, file, [], plan.id); },
    page: async () => (await state()).pages[0]!,
    rename: (name: string) => writeFileSync(u.settings, readFileSync(u.settings, "utf8").replace(/^name:.*$/m, `name: ${name}`)),
    /** Someone changes files in the repo by hand. */
    byHand: (change: (work: string) => void) => {
      rmSync(work, { recursive: true, force: true });
      execFileSync("git", ["clone", "-q", repo, work]);
      change(work);
      for (const args of [["add", "-A"], ["commit", "-qm", "By hand"], ["push", "-q", "origin", "HEAD:main"]]) execFileSync("git", ["-C", work, ...args]);
    },
  };
}

test("the page of a world goes to its own folder, and the gallery leads there", async () => {
  const { u, repo, p, world, read, files, choose, publish, publishBot, state, page } = start();
  await assert.rejects(p.pagePlan(repo, world), /Nothing is on the page yet/);
  await publishBot();
  assert.ok(!read("library.json").includes("worlds"));
  choose({ intro: "A harbor in the fog.", picture: addPicture(u, "map", JPEG), items: [{ bot: ODILE, picture: true }] });
  const plan = await p.pagePlan(repo, world);
  assert.deepEqual([plan.folder, plan.kind, plan.readme, plan.gallery, plan.images, plan.visibility], ["Saltmere", "added", "ours", "ours", 1, "private"]);
  assert.deepEqual(plan.changes.map((c) => c.path), ["README.md", "map.jpg", "odile-marsh.png", "page.json"]);
  assert.ok(!files().some((f) => f.startsWith("Saltmere/"))); // a plan sends nothing
  await p.publishPage(repo, world, plan.id);
  assert.deepEqual(files(), ["README.md", "Saltmere - Odile Marsh/README.md", "Saltmere - Odile Marsh/Saltmere - Odile Marsh.png", "Saltmere/README.md", "Saltmere/map.jpg", "Saltmere/odile-marsh.png", "Saltmere/page.json", "library.json"]);
  assert.match(read("Saltmere/README.md"), /^# Saltmere\n\nA harbor in the fog\.\n\n!\[Map of Saltmere\]\(map\.jpg\)[\s\S]*!\[Odile Marsh\]\(odile-marsh\.png\)/);
  assert.match(read("README.md"), /\n## \[Saltmere\]\(Saltmere\)\n\n<table>/);
  assert.deepEqual(readListedPages(read("library.json")), [{ world: world.id, name: "Saltmere", path: "Saltmere" }]);
  assert.equal(readIndex(read("library.json"))!.length, 1);
  const { pages, isBehind } = await state();
  assert.deepEqual([pages.map(({ id: _, ...rest }) => rest), isBehind], [[{ folder: "Saltmere", name: "Saltmere", root: u.root, isSame: true }], false]);
  assert.equal((await p.pagePlan(repo, world)).kind, "same");

  // A change of the page shows, and an update only removes what is of the page.
  choose({ picture: true });
  assert.equal((await page()).isSame, false);
  await assert.rejects(p.publishPage(repo, world, plan.id), /changed in the meantime/);
  assert.deepEqual((await publish()).changes, [{ path: "README.md", kind: "changed" }, { path: "map.jpg", kind: "removed" }, { path: "page.json", kind: "changed" }]);
  // On another computer without this world.
  assert.equal((await p.libraryState(repo, [])).state.pages[0]!.root, undefined);
});

test("what someone wrote in the folder of a page stays, and follows a new name", async () => {
  const { u, repo, p, files, read, choose, publish, byHand, page, rename } = start();
  choose({ intro: "One.", picture: addPicture(u, "map", JPEG) });
  await publish(); // a library can start with a page
  assert.match(read("README.md"), /## \[Saltmere\]\(Saltmere\)/);
  byHand((work) => { writeFileSync(join(work, "Saltmere/map.jpg"), "mine"); writeFileSync(join(work, "Saltmere/notes.txt"), "mine"); });
  assert.equal((await page()).isSame, false);
  await publish();
  assert.deepEqual([read("Saltmere/map.jpg"), files().includes("Saltmere/map-2.jpg")], ["mine", true]);
  assert.match(read("Saltmere/README.md"), /map-2\.jpg/);
  assert.equal((await page()).isSame, true);

  rename("North Shore");
  const plan = await publish();
  assert.deepEqual([plan.folder, plan.was, plan.kind], ["North Shore", "Saltmere", "changed"]);
  assert.deepEqual(files(), ["North Shore/README.md", "North Shore/map-2.jpg", "North Shore/map.jpg", "North Shore/notes.txt", "North Shore/page.json", "README.md", "library.json"]);
  assert.match(read("README.md"), /## \[North Shore\]\(North%20Shore\)/);

  byHand((work) => writeFileSync(join(work, "North Shore/README.md"), "Mine"));
  choose({ intro: "Two." });
  assert.equal((await publish()).readme, "theirs");
  assert.equal(read("North Shore/README.md"), "Mine");
  const { id, folder } = await page();
  await assert.rejects(p.removePage(repo, folder, "0".repeat(40)), /changed on git/);
  await p.removePage(repo, folder, id);
  assert.deepEqual(files(), ["North Shore/README.md", "North Shore/map.jpg", "North Shore/notes.txt"]);
  await p.removePage(repo, folder, id); // already done
});

test("a page and the image of a bot never share a folder", async () => {
  const { choose, publish, publishBot, byHand, files, rename, bot, p, repo } = start();
  choose({ intro: "One." });
  byHand((work) => { execFileSync("git", ["-C", work, "checkout", "-qB", "main"]); mkdirSync(join(work, "saltmere")); writeFileSync(join(work, "saltmere/mine.txt"), "mine"); });
  assert.equal((await publish()).folder, "Saltmere 2");
  // A bot without a world can have the name of one.
  const file = { name: "Saltmere 2.png", image: bot().image }, plan = await p.libraryPlan(repo, file, []);
  assert.equal(plan.path, "Saltmere 2 2/Saltmere 2 2.png");
  assert.deepEqual([pageFolder("A/B?", undefined, []), pageFolder("", undefined, ["world/x"]), pageFolder("B", "Sea/A", ["Sea/A/x", "B/x"]), pageFolder("A", "A 2", ["A 2/x"]), pageFolder("A", undefined, ["A/A.png"])], ["A B", "world 2", "Sea/B", "A", "A 2"]);
  await publishBot();
  rename("Ashford");
  await publish();
  assert.ok(files().includes("Ashford/README.md") && files().includes("Saltmere - Odile Marsh/README.md"));
});

test("two worlds of the same name keep their own title, and a picture never brings a bot along", async () => {
  const image = (path: string, world: string) => ({ path, name: path, creator: "", world, cards: 1, hasTree: true, scenario: "" });
  const text = libraryReadmes([image("a", "Saltmere"), image("b", "Saltmere"), image("c", "")], () => undefined, undefined, [{ name: "Saltmere", folder: "Saltmere", images: new Set(["b"]) }, { name: "Ash [1]", folder: "Ash [1]", images: new Set() }]).get("README.md")!;
  assert.deepEqual(text.match(/^## .*$/gm), ["## [Ash \\[1\\]](Ash%20%5B1%5D)", "## Saltmere", "## [Saltmere](Saltmere)", "## Without a world"]);

  const { u, choose, publish, git, p, repo, bot } = start();
  choose({ items: [{ bot: ODILE, picture: true }] });
  writeFileSync(join(u.root, "bots/odile-marsh.png"), bot().image); // put there by hand, with the bot inside
  await publish();
  const sent = execFileSync("git", ["-C", repo, "show", "main:Saltmere/odile-marsh.png"]);
  assert.equal(characterIn(sent), undefined);
  assert.deepEqual((await p.libraryState(repo, [])).others, []);
  assert.ok(!git("ls-tree", "-r", "--name-only", "main").includes("thumbnails/"));
  assert.ok(existsSync(join(u.root, "page/page.yaml")));
});

test("the list of a page is only read in the right form", () => {
  const good = { format: "lore-builder-page", version: 1, world: "12345678-abcd", name: "Saltmere", files: { "map.jpg": "1", "../x": "2", odd: 3 } };
  assert.deepEqual(readPageList("S", JSON.stringify(good)), { folder: "S", world: "12345678-abcd", name: "Saltmere", files: { "map.jpg": "1" } });
  for (const wrong of ["", "null", "[]", JSON.stringify({ ...good, version: 2 }), JSON.stringify({ ...good, world: "../x" }), JSON.stringify({ ...good, name: 1 })]) assert.equal(readPageList("S", wrong), undefined);
  assert.deepEqual(readListedPages(JSON.stringify({ worlds: [{ id: "12345678", name: "A", path: "../x" }, { id: "12345678", name: " ", path: "A" }, 3] })), []);
});
