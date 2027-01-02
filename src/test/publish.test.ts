import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { downloadWorld, parseLink } from "../core/download.js";
import { setBotImage } from "../core/bots.js";
import { readNotes, saveNotes } from "../core/notes.js";
import { addPicture, readPage, savePage } from "../core/page.js";
import { Publisher, type PublishOptions, type Visibility, visibilityOf } from "../core/publish.js";
import { checkRepo, webAddress } from "../core/repo-address.js";
import { Universe } from "../core/universe.js";
import { writeWorld } from "../core/worlds.js";
import { isWorldFile } from "../core/world-files.js";

const DEMO = fileURLToPath(new URL("../../demo", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "lore-publish-"));
Object.assign(process.env, { GIT_AUTHOR_NAME: "Demo", GIT_AUTHOR_EMAIL: "demo@example.invalid", GIT_COMMITTER_NAME: "Demo", GIT_COMMITTER_EMAIL: "demo@example.invalid" });
after(() => rmSync(dir, { recursive: true, force: true }));

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]).toString("base64");
const run = (repo: string, ...args: string[]) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" });
let made = 0;
function newRepo() {
  const repo = join(dir, `repo-${++made}.git`);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", repo]);
  return repo;
}
function newWorld() {
  const root = join(dir, `world-${++made}`);
  cpSync(DEMO, root, { recursive: true, filter: (f) => ![join(DEMO, "page"), join(DEMO, "card-images")].includes(f) });
  for (const [path, text] of [["world/_drafts/secret.md", "---\nname: Secret\n---\nHidden."], [".trash/x/old.md", "old"], [".backup/a/world.yaml", "name: a"], ["dist/sync.json", "{}"]] as const) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return new Universe(root);
}
const computer = (visibility: Visibility = "private") => new Publisher(join(dir, `home-${++made}`), async () => visibility);
const filesIn = (repo: string) => run(repo, "ls-tree", "-r", "--name-only", "main").trim().split("\n");
async function publish(p: Publisher, u: Universe, repo: string, options: PublishOptions = {}) {
  const plan = await p.plan(u, repo, options);
  return { plan, ...await p.publish(u, repo, options, plan.id) };
}
/** The world of a repo, copied to another folder. */
async function copyOf(repo: string, folder: string) {
  const files = run(repo, "ls-tree", "-r", "--name-only", "main", `${folder}/`).trim().split("\n");
  return writeWorld("Twin", files.map((f) => [f.slice(folder.length + 1), execFileSync("git", ["-C", repo, "show", `main:${f}`])] as const), join(dir, `twin-${++made}`));
}
const BRAM = "characters/bram-tillery.md", ODILE = "characters/odile-marsh.md", FOLDER = "Saltmere";
const edit = (u: Universe, path: string, from: string, to: string) => {
  const text = u.read(path);
  assert.ok(text.includes(from), from);
  writeFileSync(u.file(path), text.replace(from, to));
};

test("worlds go to their folders in one repo, and only their own files", async () => {
  const repo = newRepo(), u = newWorld(), p = computer("public"), other = newWorld();
  const first = await p.plan(u, repo);
  assert.deepEqual([first.folder, first.isNew, first.replaces, first.bots, first.drafts, first.draftCount], [FOLDER, true, false, true, false, 1]);
  assert.throws(() => filesIn(repo)); // a plan sends nothing
  await publish(p, u, repo);
  const files = filesIn(repo);
  assert.ok(files.includes(`${FOLDER}/world.yaml`) && files.includes(`${FOLDER}/bots/odile-marsh.yaml`) && files.includes(`${FOLDER}/world/${BRAM}`));
  assert.deepEqual(files.filter((f) => /secret|old|dist|backup|trash/.test(f)), []);
  assert.ok(!existsSync(join(u.root, ".git")));
  assert.deepEqual((await p.plan(u, repo)).outgoing, []);

  // Another world with the same name does not take its place without a warning.
  assert.equal((await p.plan(other, repo)).replaces, false); // the same files
  edit(other, BRAM, "Bram", "Bramwell");
  assert.equal((await p.plan(other, repo)).replaces, true);
  await publish(p, other, repo, { folder: "Copy" });
  assert.ok(filesIn(repo).includes("Copy/world.yaml") && filesIn(repo).includes(`${FOLDER}/world.yaml`));
  await assert.rejects(p.plan(newWorld(), repo, { folder: "../x" }), /simple name/);

  // Without the bots, they leave the repo, and stay here.
  await publish(p, u, repo, { bots: false });
  assert.ok(!filesIn(repo).some((f) => f.startsWith(`${FOLDER}/bots/`)) && existsSync(join(u.bots, "odile-marsh.yaml")));
  assert.equal((await p.plan(u, repo)).bots, false);
});

test("a world with its own repo is at its root, next to what the repo already has", async () => {
  const repo = newRepo(), u = newWorld(), p = computer(), seed = join(dir, "seed");
  execFileSync("git", ["clone", "-q", repo, seed], { stdio: "ignore" });
  writeFileSync(join(seed, "README.md"), "Hello");
  run(seed, "add", "."); run(seed, "commit", "-qm", "readme"); run(seed, "push", "-q", "origin", "HEAD:main");
  p.setOwnRepo(u.root, ` ${repo} `);
  const { plan } = await publish(p, u, "");
  assert.deepEqual([plan.folder, plan.drafts], ["", true]);
  assert.ok(["README.md", "world.yaml", `world/${BRAM}`, "world/_drafts/secret.md"].every((f) => filesIn(repo).includes(f)));
  p.setOwnRepo(u.root, "");
  await assert.rejects(p.plan(u, ""), /Choose a git repo/);
});

test("changes of both sides are put together, or nothing moves", async () => {
  const repo = newRepo(), a = newWorld(), pa = computer(), pb = computer();
  await publish(pa, a, repo);
  const b = new Universe(join(dir, "second"));
  cpSync(a.root, b.root, { recursive: true });
  await publish(pb, b, repo);

  edit(b, BRAM, "name: Bram Tillery", "name: Bram Till");
  rmSync(b.file(ODILE));
  await publish(pb, b, repo);
  edit(a, BRAM, u8(a), `${u8(a)} He whistles.`);
  const got = await publish(pa, a, repo);
  assert.deepEqual([got.sent, got.received], [1, 2]);
  assert.ok(a.read(BRAM).includes("Bram Till\n") && a.read(BRAM).includes("He whistles.") && !existsSync(a.file(ODILE)));
  assert.ok(got.backup && existsSync(join(got.backup, "world", ODILE)));

  await publish(pb, b, repo);
  edit(a, BRAM, "He whistles.", "He sings."); edit(b, BRAM, "He whistles.", "He hums.");
  await publish(pb, b, repo);
  const before = a.read(BRAM), head = run(repo, "rev-parse", "main"), plan = await pa.plan(a, repo);
  assert.deepEqual([plan.conflicts, plan.outgoing, plan.incoming], [[`world/${BRAM}`], [], []]);
  await assert.rejects(pa.publish(a, repo, {}, plan.id), /both sides/);
  assert.deepEqual([a.read(BRAM), run(repo, "rev-parse", "main")], [before, head]);
  await publish(pa, a, repo, { keepMine: true });
  assert.match(run(repo, "show", `main:${FOLDER}/world/${BRAM}`), /He sings/);
});
/** The last line of the card, which the test makes longer. */
const u8 = (u: Universe) => u.read(BRAM).trimEnd().split("\n").at(-1)!;

test("what was not shown is not sent", async () => {
  const repo = newRepo(), u = newWorld(), p = computer(), plan = await p.plan(u, repo);
  edit(u, BRAM, "Bram", "Bramwell");
  await assert.rejects(p.publish(u, repo, {}, plan.id), /changed in the meantime/);
  assert.throws(() => filesIn(repo));
  await assert.rejects(p.plan(u, join(dir, "nowhere.git")), /not found/);
});

test("a refused email never reaches the repo, even once another one is chosen", { skip: process.platform === "win32" }, async () => {
  const repo = newRepo(), u = newWorld(), p = computer(), hook = join(repo, "hooks", "pre-receive");
  mkdirSync(join(hook, ".."), { recursive: true });
  // As GitHub does with an address that is private there.
  writeFileSync(hook, `#!/bin/sh
while read old new ref; do
  if git log --format='%ae %ce' $new | grep -q demo@; then echo "GH007: Your push would publish a private email address." >&2; exit 1; fi
done
`);
  chmodSync(hook, 0o755);
  const first = await p.plan(u, repo);
  assert.deepEqual(first.signer, { name: "Demo", email: "demo@example.invalid" });
  await assert.rejects(p.publish(u, repo, {}, first.id), (e: { reason?: string; message: string }) => e.reason === "email" && /keep private/.test(e.message));
  assert.throws(() => filesIn(repo));

  p.signer = { name: "", email: "hidden@example.invalid" };
  await assert.rejects(p.publish(u, repo, {}, first.id), /changed in the meantime/); // it was shown with the other email
  const { plan } = await publish(p, u, repo);
  assert.deepEqual(plan.signer, { name: "Demo", email: "hidden@example.invalid" });
  assert.equal(run(repo, "log", "--format=%an %ae %cn %ce", "main"), "Demo hidden@example.invalid Demo hidden@example.invalid\n");
});

test("without a name in git, one is chosen in the tool", async () => {
  const repo = newRepo(), u = newWorld(), p = computer(), empty = join(dir, "no-config"), before = { ...process.env };
  writeFileSync(empty, "");
  for (const key of ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"]) delete process.env[key];
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: empty, GIT_CONFIG_NOSYSTEM: "1" });
  try {
    const plan = await p.plan(u, repo);
    assert.equal(plan.signer, undefined);
    assert.ok(plan.outgoing.length);
    await assert.rejects(p.publish(u, repo, {}, plan.id), /name and email/);
    assert.deepEqual(await p.gitSigner(), { name: "", email: "" });
    p.signer = { name: "Odile", email: "odile@example.invalid" };
    await publish(p, u, repo);
    assert.equal(run(repo, "log", "--format=%an %ae", "main"), "Odile odile@example.invalid\n");
    writeFileSync(empty, "[user]\n\tname = Bram\n\temail = bram@example.invalid\n");
    assert.deepEqual(await p.gitSigner(), { name: "Bram", email: "bram@example.invalid" });
  } finally {
    delete process.env.GIT_CONFIG_GLOBAL; delete process.env.GIT_CONFIG_NOSYSTEM;
    Object.assign(process.env, before);
  }
});

test("addresses of repos", async () => {
  for (const [given, wanted] of [
    ["", ""], [null, ""], ["https://github.com/a/b/", "https://github.com/a/b"], ["github.com/a/b/tree/main/x", "https://github.com/a/b"], ["git@github.com:a/b.git", "git@github.com:a/b.git"],
    ["ssh://git@git.example.com:2222/a/b.git", "ssh://git@git.example.com:2222/a/b.git"], ["http://localhost:3000/a/b", "http://localhost:3000/a/b"],
  ]) assert.equal(checkRepo(given), wanted);
  for (const wrong of ["ext::sh -c x", "--upload-pack=x", "-x@host:y", "ssh://-oProxyCommand=x/y", "a@-host:y", "https://a:b@example.com/x", "https://tok@github.com/a/b", "https://github.com", "my repo", "a/b", "fd::17"]) {
    assert.throws(() => checkRepo(wrong), wrong);
  }
  assert.deepEqual(["git@github.com:a/b.git", "ssh://git@gitlab.com:22/a/b", "me@example.com:b", dir].map(webAddress), ["https://github.com/a/b.git", "https://gitlab.com/a/b", undefined, undefined]);
  assert.equal(await visibilityOf(dir), "unknown");
  assert.deepEqual(["world.yaml", "world/a/b.md", "bots/a.png"].filter(isWorldFile).length, 3);
  assert.deepEqual(["world/../x.md", "world/.git/x.md", "bots/a/b.yaml", "dist/x", "world/con.md", "world/a:b.md", "world//a.md", "world/a\\b.md", "/world.yaml"].filter(isWorldFile), []);
});

test("a world comes from the archive of a public repo", async () => {
  const repo = newRepo(), u = newWorld(), p = computer(), long = `items/${"long-".repeat(30)}é.md`;
  mkdirSync(u.file("items"), { recursive: true });
  writeFileSync(u.file(long), "---\nname: Long\n---\nText");
  await publish(p, u, repo, { drafts: false });
  const archive = (name = "x") => execFileSync("git", ["-C", repo, "archive", "--format=tar.gz", `--prefix=${name}/`, "main"], { maxBuffer: 1e8 });
  const server = createServer((req, res) => { if (req.url === "/a/b/tar.gz/HEAD") res.end(archive()); else { res.statusCode = 404; res.end(); } });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`, into = join(dir, "got");
  try {
    assert.deepEqual(await downloadWorld("https://github.com/a/b", { into, base }), { root: join(into, FOLDER) });
    const got = new Universe(join(into, FOLDER));
    assert.deepEqual(got.paths(), u.paths().filter((x) => !x.startsWith("_drafts/")));
    assert.equal(got.read(long), u.read(long));
    assert.deepEqual(readdirSync(got.root).sort(), ["bots", "notes", "world", "world.yaml"]);
    assert.equal((await downloadWorld("github.com/a/b", { into, base }) as { root: string }).root, join(into, `${FOLDER} 2`));

    await publish(computer(), newWorld(), repo, { folder: "Other" });
    assert.deepEqual(await downloadWorld("https://github.com/a/b", { into, base }), { worlds: [{ folder: "Other", name: FOLDER }, { folder: FOLDER, name: FOLDER }] });
    assert.ok("root" in await downloadWorld("https://github.com/a/b", { folder: "Other", into, base }));
    await assert.rejects(downloadWorld("https://github.com/a/c", { into, base }), /no public repo/);
  } finally { server.close(); }
  assert.deepEqual(parseLink("https://github.com/a/b.git"), { owner: "a", repo: "b", ref: "HEAD", folder: "" });
  assert.deepEqual(parseLink("https://github.com/a/b/tree/main/My%20world?x=1"), { owner: "a", repo: "b", ref: "main", folder: "My world" });
  assert.throws(() => parseLink("https://example.com/a/b"), /GitHub/);
});

test("the page of the world is its README on git, and one that someone wrote stays", async () => {
  const repo = newRepo(), u = newWorld(), p = computer(), readme = () => run(repo, "show", `main:${FOLDER}/README.md`), choose = (choices: object, of = u) => savePage(of, readPage(of).hash, choices);
  setBotImage(u, "odile-marsh.yaml", PIXEL);
  const items = [{ bot: "odile-marsh.yaml", picture: true }], page = { picture: addPicture(u, "map", JPEG), items, readme: true };
  choose(page);
  assert.equal((await publish(p, u, repo, { bots: false })).plan.readme, "ours");
  assert.deepEqual(filesIn(repo).filter((f) => !f.includes("/world") && !f.includes("/notes/")), [`${FOLDER}/README.md`, `${FOLDER}/page/map.jpg`, `${FOLDER}/page/page.yaml`, `${FOLDER}/page/readme/odile-marsh.png`]);
  assert.match(readme(), /^# Saltmere\n\n!\[Map of Saltmere\]\(page\/map\.jpg\)/);
  assert.ok(!existsSync(join(u.root, "README.md")));
  assert.deepEqual((await p.plan(u, repo)).outgoing, []);

  // It follows the page, also from another computer.
  const q = computer(), twin = new Universe((await copyOf(repo, FOLDER)));
  assert.ok(existsSync(join(twin.root, "page", "map.jpg")));
  choose({ ...page, title: "The island" }, twin);
  assert.equal((await publish(q, twin, repo)).plan.readme, "incomplete"); // its bot is not there
  assert.match(readme(), /^# Saltmere/);
  const back = await publish(p, u, repo);
  assert.deepEqual([back.plan.incoming.map((c) => c.path), back.plan.outgoing], [["page/page.yaml"], []]);
  await publish(p, u, repo);
  assert.match(readme(), /^# The island/);

  // Changed on git by its author, it is theirs.
  const work = join(dir, `readme-${++made}`), push = (text: string) => { writeFileSync(join(work, FOLDER, "README.md"), text); for (const args of [["add", "."], ["commit", "-qm", "Mine"], ["push", "-q", "origin", "main"]]) run(work, ...args); };
  execFileSync("git", ["clone", "-q", repo, work]);
  push(readme().replace("The island", "My island"));
  choose({ ...page, title: "Another" });
  assert.equal((await publish(p, u, repo)).plan.readme, "theirs");
  assert.match(readme(), /^# My island/);
  choose({ ...page, readme: false });
  await publish(p, u, repo);
  assert.match(readme(), /^# My island/);
  // Ours leaves with the choice.
  run(work, "pull", "-q");
  run(work, "rm", "-q", `${FOLDER}/README.md`);
  run(work, "commit", "-qm", "Gone");
  run(work, "push", "-q", "origin", "main");
  choose(page);
  await publish(p, u, repo);
  assert.match(readme(), /^# Saltmere/);
  choose({ ...page, readme: false });
  await publish(p, u, repo);
  assert.deepEqual(filesIn(repo).filter((f) => /readme/i.test(f)), []);
});

test("private notes go to a private repo, and to a public one only when asked", async () => {
  const u = newWorld(), hidden = newRepo(), open = newRepo(), notes = `${FOLDER}/notes/${ODILE}`, draft = `${FOLDER}/notes/_drafts/secret.md`;
  saveNotes(u, ODILE, "She lit the wrong lamp.");
  saveNotes(u, "_drafts/secret.md", "Not yet.");
  const mine = computer("private"), shown = computer("public"), unknown = computer("unknown");
  assert.deepEqual([(await publish(mine, u, hidden)).plan.notesCount, filesIn(hidden).includes(notes), filesIn(hidden).includes(draft)], [2, true, true]);
  assert.deepEqual([(await publish(shown, u, open)).plan.notes, filesIn(open).filter((f) => f.includes("/notes/"))], [false, []]);
  assert.equal((await unknown.plan(u, newRepo())).notes, false);
  // Notes of a draft that stays here stay here too.
  await publish(shown, u, open, { notes: true });
  assert.deepEqual(filesIn(open).filter((f) => f.includes("/notes/")), [notes]);
  // They come back on another computer, where both sides are put together.
  const twin = new Universe(await copyOf(hidden, FOLDER)), other = computer("private");
  assert.equal(readNotes(twin, ODILE), "She lit the wrong lamp.");
  await publish(other, twin, hidden, { folder: FOLDER });
  saveNotes(twin, ODILE, "She lit the wrong lamp.\n\nTwice.");
  await publish(other, twin, hidden);
  await publish(mine, u, hidden);
  assert.equal(readNotes(u, ODILE), "She lit the wrong lamp.\n\nTwice.");
  // A repo without them does not take away those that are here.
  await publish(shown, u, open, { notes: false });
  assert.deepEqual([filesIn(open).some((f) => f.includes("/notes/")), readNotes(u, ODILE) !== ""], [false, true]);
});
