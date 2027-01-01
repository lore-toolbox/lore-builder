/**
 * For the workflow of the official library, see official-library/share.yml: node review-issue.mjs <bare copy of the library> [--done]
 * An issue: writes what is inside in comments. A comment "/accept <code>": puts it in the copy, which the workflow then sends.
 * Everything in an issue comes from a stranger: it is only read here, never run, and only shown in blocks where nothing is active.
 * The code is the one of the content that was reviewed, so something else cannot take its place in between.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { LoreError } from "../lib/core/card.js";
import { readCharacter } from "../lib/core/character-file.js";
import { COMMUNITY, GITHUB, readCommunity, RemoteLibraries, withCommunity } from "../lib/core/libraries.js";
import { LibraryFolder } from "../lib/core/library-folder.js";
import { Publisher } from "../lib/core/publish.js";
import { BOT_MARK, LIBRARY_MARK, MAX_SHARED, reviewComments, reviewOf, reviewText } from "../lib/core/share.js";

const { GITHUB_EVENT_PATH, GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_OUTPUT, GITHUB_API_URL = "https://api.github.com", ATTACHED_TO = "https://github.com", FILES_OF = GITHUB.files } = process.env;
const BOT = "github-actions[bot]", MAX_REVIEWS = 10, MAX_READ = 30;
const library = resolve(process.argv[2]), isDone = process.argv[3] === "--done", event = JSON.parse(readFileSync(GITHUB_EVENT_PATH, "utf8")), { number } = event.issue;
if (!Number.isInteger(number)) throw new Error("No issue");

async function github(path, body, method = body ? "POST" : "GET") {
  const res = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, { method, headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "lore-builder" }, ...(body && { body: JSON.stringify(body) }) });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} to ${method} ${path}`);
  return res.json();
}
const say = (body) => github(`/issues/${number}/comments`, { body });
const git = (...args) => execFileSync("git", ["-C", library, ...args], { maxBuffer: 1e8, stdio: ["ignore", "pipe", "pipe"] });
const atHead = (path) => { try { return git("show", `HEAD:${path}`); } catch { return undefined; } };
/** Long enough that nobody can make two contents with the same one. */
const codeOf = (content) => createHash("sha256").update(content).digest("hex").slice(0, 40);

/** A bot, or the address of a library. A LoreError says what the author has to change. */
async function proposalIn(body) {
  if (body.includes(LIBRARY_MARK)) {
    const link = /^- Library: (https:\/\/github\.com\/\S+)\s*$/m.exec(body)?.[1], name = /^- Name: (.+?)\s*$/m.exec(body)?.[1].replace(/\\(.)/g, "$1").replace(/​/g, "");
    const [known] = readCommunity(JSON.stringify({ libraries: [{ link, name }] }));
    if (!known) throw new LoreError("The address of the library cannot be read.");
    return { ...known, code: codeOf(`${known.link}\n${known.name}`) };
  }
  const ids = [...new Set([...body.matchAll(/https:\/\/github\.com(\/user-attachments\/assets\/[0-9a-f-]{36})(?![0-9a-f-])/g)].map(([, path]) => path))];
  if (ids.length !== 1) throw new LoreError(ids.length ? "There are several images. Please edit the text above, and only leave the one of the bot." : "The image is missing. Please edit the text above, drop the PNG at its top, and wait until it becomes a link.");
  const res = await fetch(`${ATTACHED_TO}${ids[0]}`), parts = [];
  if (!res.ok) throw new Error(`The image answered ${res.status}`);
  let size = 0;
  for await (const part of res.body) { if ((size += part.length) > MAX_SHARED) throw new LoreError("This image is too large."); parts.push(part); }
  const image = Buffer.concat(parts);
  return { image, character: readCharacter(image), code: codeOf(image) };
}

/** Where a bot goes in the library, and how to put it there. */
async function withPlan({ image, character }, run) {
  const work = mkdtempSync(join(tmpdir(), "lore-review-"));
  try {
    const folder = new LibraryFolder(join(work, "library"), work), publisher = new Publisher(work), { file } = folder.add(`${character.fields.name}.png`, image), sent = { name: file, image }, local = folder.list().identified;
    const plan = await publisher.libraryPlan(library, sent, local);
    return await run(plan, () => publisher.publishImage(library, sent, local, plan.id));
  } finally { rmSync(work, { recursive: true, force: true }); }
}

const acceptWith = (code) => `To add it to the library, a maintainer answers with this line:\n\n\`\`\`\n/accept ${code}\n\`\`\``;
async function commentsOn(found) {
  if (found.link) {
    const remote = new RemoteLibraries({ ...GITHUB, files: FILES_OF }), view = await remote.view(found.link);
    if (!view) throw new LoreError("There is no list of images at this address. Publish a bot there with Lore Builder first, in a public repo.");
    const parts = [], points = [], all = view.images;
    for (const { name, world, path } of all.slice(0, MAX_READ)) {
      try {
        const review = reviewOf(readCharacter(await remote.image(view.id, path)));
        parts.push([`${name}, ${world || "no world"}`, [...review.facts, "", ...review.points.map((p) => `- ${p}`)].join("\n")]);
        if (review.points.length) points.push(`${name}: ${review.points.length} points, see below`);
      } catch (e) { if (!(e instanceof LoreError)) throw e; points.push(`${name}: ${e.message}`); }
    }
    if (all.length > MAX_READ) points.push(`Only the first ${MAX_READ} bots were read, of ${all.length}`);
    const review = { title: found.name, facts: [`Bots: ${all.length}`], points, parts };
    return { review, comments: reviewComments(review, { intro: [found.link, "A library stays in the repo of its author, who can change it at any time."], last: acceptWith(found.code) }) };
  }
  const review = reviewOf(found.character);
  return withPlan(found, ({ path, kind, was }) => {
    const old = kind === "added" ? undefined : atHead(was ?? path), before = old && reviewOf(readCharacter(old)), where = `\`${path.replace(/[`\n]/g, " ")}\``;
    const intro = kind === "same" ? [`This is already in the library, at ${where}.`] : before ? [`**It replaces a bot that is in the library**, at ${where}. Check that it comes from the same author.`]
      : [`New, at ${where}.`, ...(atHead(path.split("/")[0]) ? ["The library already has this world. Check that it comes from the same author."] : [])];
    return { review, comments: reviewComments(review, { intro, last: kind === "same" ? "" : acceptWith(found.code), ...(before && { before }) }) };
  });
}

async function review() {
  const { body } = event.issue, before = await github(`/issues/${number}/comments?per_page=100`), mine = before.filter((c) => c.user?.login === BOT).map((c) => c.body);
  let found, result;
  try { found = await proposalIn(body); if (!mine.some((m) => m.includes(found.code))) result = await commentsOn(found); }
  catch (e) {
    if (!(e instanceof LoreError)) throw e;
    if (mine.at(-1) !== e.message) await say(e.message);
    return;
  }
  if (!result || mine.filter((m) => m.includes("/accept ")).length >= MAX_REVIEWS) return console.log("Nothing new to read.");
  writeFileSync("review.txt", reviewText(result.review));
  for (const comment of result.comments) await say(comment);
}

/** Only someone who can write in the library. */
async function isMaintainer(login) {
  if (!/^[\w-]+(\[bot\])?$/.test(login)) return false;
  const { permission } = await github(`/collaborators/${login}/permission`);
  return permission === "admin" || permission === "write";
}
async function accept() {
  const code = /^\/accept ([0-9a-f]{40})\s*$/.exec(event.comment.body)?.[1];
  if (!await isMaintainer(event.comment.user.login)) return console.log("Not a maintainer.");
  if (!code) return say("This code cannot be read. Copy the whole line of the review.");
  const { body } = await github(`/issues/${number}`);
  let found;
  try { found = await proposalIn(body ?? ""); } catch (e) { if (!(e instanceof LoreError)) throw e; return say(e.message); }
  if (found.code !== code) return say("This is no longer what was reviewed: it changed since. Nothing was added. Read the new review first.");
  if (found.link) {
    const work = mkdtempSync(join(tmpdir(), "lore-community-")), at = (...args) => execFileSync("git", ["-C", work, ...args], { stdio: ["ignore", "ignore", "pipe"] });
    try {
      execFileSync("git", ["clone", "-q", library, work], { stdio: "ignore" });
      writeFileSync(join(work, COMMUNITY), withCommunity(atHead(COMMUNITY)?.toString("utf8") ?? "{}", found.link, found.name));
      at("add", COMMUNITY);
      at("commit", "-q", "--allow-empty", "-m", `Add a library to the community list (#${number})`);
      at("push", "-q", "origin", "HEAD");
    } finally { rmSync(work, { recursive: true, force: true }); }
  } else await withPlan(found, ({ kind, was }, publish) => (kind !== "same" || was ? publish() : undefined));
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, "added=yes\n");
}

if (isDone) {
  await say("Accepted, and added to the library. Thank you for sharing it!");
  await github(`/issues/${number}`, { state: "closed", state_reason: "completed" }, "PATCH");
} else await (event.comment ? accept() : review());
