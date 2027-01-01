import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { listBots, saveBot } from "../core/bots.js";
import type { Meta } from "../core/card.js";
import { libraryForm, shareOf } from "../core/share.js";
import { exportBot } from "../core/sillytavern.js";
import { Universe } from "../core/universe.js";

// What the workflow of the official library does, with a GitHub of our own.
const dir = mkdtempSync(join(tmpdir(), "lore-review-issue-")), library = join(dir, "library.git"), BOT = "odile-marsh.yaml", ID = "66666666-6666-4666-8666-666666666666", ASSET = "/user-attachments/assets/12345678-1234-4234-8234-123456789012";
const env = { ...process.env, GIT_AUTHOR_NAME: "Demo", GIT_AUTHOR_EMAIL: "demo@example.invalid", GIT_COMMITTER_NAME: "Demo", GIT_COMMITTER_EMAIL: "demo@example.invalid" };
execFileSync("git", ["init", "-q", "--bare", "-b", "main", library]);
const seed = join(dir, "seed");
execFileSync("git", ["clone", "-q", library, seed], { stdio: "ignore" });
writeFileSync(join(seed, ".gitkeep"), "");
for (const args of [["add", "."], ["commit", "-q", "-m", "Start"], ["push", "-q", "origin", "HEAD:main"]]) execFileSync("git", ["-C", seed, ...args], { env, stdio: "ignore" });
const git = (...args: string[]) => execFileSync("git", ["-C", library, ...args], { maxBuffer: 1e8 }).toString();

let attached = Buffer.alloc(0), issue = { number: 7, body: "", state: "open" }, comments: { user: { login: string }; body: string }[] = [];
const server = createServer(async (req, res) => {
  const url = req.url!, parts: Buffer[] = [];
  for await (const p of req) parts.push(p as Buffer);
  const sent = parts.length ? JSON.parse(Buffer.concat(parts).toString()) : undefined, json = (v: unknown) => res.end(JSON.stringify(v));
  if (url === ASSET) return void res.end(attached);
  if (url.startsWith("/someone/bots/HEAD/")) { try { return void res.end(execFileSync("git", ["-C", library, "show", `HEAD:${decodeURIComponent(url.slice(19))}`], { maxBuffer: 1e8, stdio: ["ignore", "pipe", "ignore"] })); } catch { res.statusCode = 404; return void res.end(); } }
  if (url.startsWith("/repos/o/l/issues/7/comments")) { if (sent) comments.push({ user: { login: "github-actions[bot]" }, body: sent.body }); return json(comments); }
  if (url === "/repos/o/l/issues/7") { if (sent) issue = { ...issue, ...sent }; return json(issue); }
  if (url === "/repos/o/l/collaborators/vera/permission") return json({ permission: "admin" });
  if (url.startsWith("/repos/o/l/collaborators/")) return json({ permission: "read" });
  res.statusCode = 404;
  res.end();
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
after(() => { server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true }); });
const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, script = fileURLToPath(new URL("../../scripts/review-issue.mjs", import.meta.url));
async function run(event: object, ...more: string[]) {
  const path = join(dir, "event.json"), output = join(dir, "output");
  writeFileSync(path, JSON.stringify({ issue, ...event }));
  writeFileSync(output, "");
  comments = comments.slice();
  const already = comments.length;
  await promisify(execFile)(process.execPath, [script, library, ...more], { cwd: dir, env: { ...env, GITHUB_EVENT_PATH: path, GITHUB_OUTPUT: output, GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/l", GITHUB_API_URL: site, ATTACHED_TO: site, FILES_OF: site } });
  return { said: comments.slice(already).map((c) => c.body), isAdded: readFileSync(output, "utf8") === "added=yes\n" };
}
const answer = (body: string, login = "vera") => run({ comment: { body, user: { login } } });

const u = new Universe(join(dir, "world"));
cpSync(fileURLToPath(new URL("../../demo", import.meta.url)), u.root, { recursive: true });
const change = (fields: Meta) => saveBot(u, BOT, listBots(u).bots.find((b) => b.file === BOT)!.hash, fields);
/** The form as the author sends it, with the image in it. */
function propose() {
  attached = Buffer.from(exportBot(u, BOT, true, false, undefined, false, { id: ID, write: false }).png!.data, "base64");
  const body = new URL(shareOf(attached, "https://github.com/o/l").form).searchParams.get("body")!;
  issue = { ...issue, body: `<img src="https://github.com${ASSET}">\n${body}` };
}
const codeIn = (said: string[]) => /\/accept [0-9a-f]{40}/.exec(said.at(-1)!)![0];
const outside = (said: string) => said.replace(/^(`{3,})text\n[\s\S]*?\n\1$/gm, "");

test("a form without its image says what to do, once", async () => {
  propose();
  issue.body = issue.body.replace(/<img.*>/, "");
  assert.match((await run({})).said.join(), /image is missing/);
  assert.deepEqual((await run({})).said, []);
});

test("a bot is written in comments where nothing of it is active, and only once", async () => {
  change({ scenario: "@vera ``` </details> <img src=x> [link](https://example.com)\n````\n/accept me", creator_notes: "@team" });
  propose();
  const { said } = await run({}), all = said.join("\n");
  assert.match(all, /New, at `Saltmere\/bots\/Odile Marsh\.png`/);
  assert.match(all, /<summary>Card: .*harbor/);
  for (const text of said) assert.ok(text.length < 65_536 && !/@vera|@team|<img|\]\(https/.test(outside(text)), outside(text));
  assert.deepEqual((await run({})).said, [], "the same image is not read again");
});

test("only a maintainer accepts, with the code of what was read", async () => {
  const code = codeIn(comments.map((c) => c.body));
  assert.deepEqual(await answer(code, "someone"), { said: [], isAdded: false });
  assert.equal((await answer("/accept $(touch x)")).isAdded, false);
  const read = attached;
  change({ scenario: "Something else." });
  propose();
  const late = await answer(code);
  assert.deepEqual([late.isAdded, /no longer what was reviewed/.test(late.said.join())], [false, true]);
  attached = read;
  assert.deepEqual(await answer(code), { said: [], isAdded: true });
  assert.match(git("ls-tree", "-r", "--name-only", "HEAD"), /^Saltmere\/bots\/Odile Marsh\.png$/m);
  await run({ comment: { body: code, user: { login: "vera" } } }, "--done");
  assert.equal(issue.state, "closed");
});

test("a new version only shows what changes, and says that it replaces", async () => {
  change({ scenario: "A third one." });
  propose();
  const said = (await run({})).said.join("\n");
  assert.match(said, /It replaces a bot that is in the library/);
  assert.match(said, /1 of \d+ texts are new or different/);
  assert.match(said, /A third one\./);
  assert.doesNotMatch(said, /<summary>Card:/);
});

test("a library goes in the community list", async () => {
  issue = { ...issue, body: new URL(libraryForm("https://github.com/someone/bots", "Ana’s [bots] @home", "https://github.com/o/l").form).searchParams.get("body")! };
  const { said } = await run({});
  assert.match(said.join(), /https:\/\/github\.com\/someone\/bots[\s\S]*<summary>Odile Marsh, Saltmere/);
  assert.equal((await answer(codeIn(said))).isAdded, true);
  assert.deepEqual(JSON.parse(git("show", "HEAD:community.json")), { libraries: [{ name: "Ana’s [bots] @home", link: "https://github.com/someone/bots" }] });
});
