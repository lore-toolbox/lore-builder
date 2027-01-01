/**
 * Reads a bot that someone proposed for the official library, without importing it, and adds it once it was accepted:
 *   node scripts/review-share.mjs <number of the issue, or PNG file>
 *   node scripts/review-share.mjs <the same> --add <repo>          shows where it would go
 *   node scripts/review-share.mjs <the same> --add <repo> --yes    publishes it
 * The texts of a stranger are only shown, never run.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCharacter } from "../lib/core/character-file.js";
import { LibraryFolder } from "../lib/core/library-folder.js";
import { Publisher } from "../lib/core/publish.js";
import { MAX_SHARED, reviewOf, reviewText } from "../lib/core/share.js";

const ISSUES = "https://api.github.com/repos/lore-toolbox/lore-library/issues", ATTACHED = /https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f-]{36}/g;
const [what, add, repo, yes] = process.argv.slice(2);
if (!what || (add !== undefined && (add !== "--add" || !repo))) { console.error("Usage: node scripts/review-share.mjs <issue number or PNG file> [--add <repo> [--yes]]"); process.exit(1); }

async function attachedTo(number) {
  const res = await fetch(`${ISSUES}/${number}`);
  if (!res.ok) throw new Error(`GitHub did not give this issue (${res.status}).`);
  const links = [...new Set((await res.json()).body?.match(ATTACHED) ?? [])];
  if (links.length !== 1) throw new Error(links.length ? "This issue has several images. Download the right one, and give its file." : "This issue has no image.");
  const image = await fetch(links[0]), data = Buffer.from(await image.arrayBuffer());
  if (!image.ok || data.length > MAX_SHARED) throw new Error("The image could not be downloaded, or it is too large.");
  return data;
}

const image = /^\d+$/.test(what) ? await attachedTo(what) : readFileSync(what), character = readCharacter(image), work = mkdtempSync(join(tmpdir(), "lore-review-"));
if (!add) {
  writeFileSync(join(work, "picture.png"), image);
  console.log(`The picture: ${join(work, "picture.png")}\n\n${reviewText(reviewOf(character))}`);
} else {
  try {
    const folder = new LibraryFolder(join(work, "library"), work), publisher = new Publisher(work), { file } = folder.add(`${character.fields.name}.png`, image), sent = { name: file, image };
    const local = folder.list().identified, plan = await publisher.libraryPlan(repo, sent, local);
    console.log(`${plan.path}: ${plan.kind}${plan.was ? `, was ${plan.was}` : ""}, ${plan.size} bytes, ${plan.visibility}, signed ${plan.signer?.name}`);
    if (yes === "--yes" && (plan.kind !== "same" || plan.was)) { await publisher.publishImage(repo, sent, local, plan.id); console.log("Published."); }
  } finally { rmSync(work, { recursive: true, force: true }); }
}
