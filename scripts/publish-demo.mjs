/**
 * Puts the demo worlds in the official library: their bots, as images like any others, their pages, and their sources with the images of the cards: node scripts/publish-demo.mjs <repo> [--yes]
 * People then get it without a new version of the tool. First give demo/world.yaml a higher demo_version.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LibraryFolder } from "../lib/core/library-folder.js";
import { Publisher } from "../lib/core/publish.js";
import { exportBot } from "../lib/core/sillytavern.js";
import { listBots, ownCardOf } from "../lib/core/bots.js";
import { Universe } from "../lib/core/universe.js";
import { demoNamed } from "../lib/core/worlds.js";

/** The ids are the same for each version, so that it is seen as a new version of the same bot, or page. */
const WORLDS = [{ demo: "saltmere", id: "saltmere-demo-world" }, { demo: "brackenhold", id: "brackenhold-demo-world" }];
/** Version 0.6 takes a newer demo from one image, with its bot only: so just this one has the number. */
const MAIN = "odile-marsh.yaml";
const [repo, yes] = process.argv.slice(2);
if (!repo) { console.error("Usage: node scripts/publish-demo.mjs <repo> [--yes]"); process.exit(1); }
// A repo of an earlier version first gets one folder for each world. Without --yes, a plan can only tell that.
const first = new Publisher(mkdtempSync(join(tmpdir(), "lore-demo-"))), { moves, movesId } = (await first.libraryState(repo, [])).state;
for (const { from, to } of moves) console.log(`Moves: ${from} -> ${to}`);
if (moves.length) {
  if (yes !== "--yes") process.exit(0);
  await first.arrangeLibrary(repo, movesId);
  console.log("Moved.");
}
for (const { demo, id } of WORLDS) {
  const work = mkdtempSync(join(tmpdir(), "lore-demo-")), { root } = demoNamed(demo);
  try {
    const world = new Universe(join(work, "world")), folder = new LibraryFolder(join(work, "library"), work), publisher = new Publisher(work);
    for (const part of ["world", "bots", "page", "card-images", "world.yaml"]) cpSync(join(root, part), join(world.root, part), { recursive: true });
    const settings = readFileSync(world.settings, "utf8");
    for (const { file: bot } of listBots(world).bots) {
      writeFileSync(world.settings, bot === MAIN ? settings : settings.replace(/^#.*\ndemo_version:.*\n?/m, ""));
      const { fileName: name, data } = exportBot(world, bot, true, false, ownCardOf(world, bot), false, { id, write: false }).png;
      const { file } = folder.saveBot(world, { bot, name, image: Buffer.from(data, "base64") }), image = { name: file, image: folder.read(file) }, local = folder.list().identified;
      // What is there was published from another copy of this folder, so it is found by its key.
      const plan = await publisher.libraryPlan(repo, image, local);
      console.log(`${plan.path}: ${plan.kind}${plan.was ? `, was ${plan.was}` : ""}, ${plan.size} bytes, ${plan.visibility}, signed ${plan.signer?.name}`);
      if (yes === "--yes" && (plan.kind !== "same" || plan.was)) { await publisher.publishImage(repo, image, local, plan.id); console.log("Published."); }
    }
    const page = { id, universe: world }, plan = await publisher.pagePlan(repo, page);
    console.log(`Page of ${world.name}: ${plan.kind}, ${plan.changes.map((c) => c.path).join(", ") || "no change"}`);
    if (yes === "--yes" && (plan.kind !== "same" || plan.was)) { await publisher.publishPage(repo, page, plan.id); console.log("Published."); }
    // Who gets it from there has a world like any other, and not a demo.
    writeFileSync(world.settings, settings.replace(/^(#.*\n)?demo(_version|_name)?:.*\n?/gm, ""));
    const source = await publisher.sourcePlan(repo, page);
    console.log(`Source of ${world.name}: ${source.kind}, ${source.files} files, ${source.size} bytes, ${source.notesCount} private notes left out, ${source.draftCount} drafts left out`);
    if (yes === "--yes" && source.kind !== "same") { await publisher.publishSource(repo, page, {}, source.id); console.log("Published."); }
  } finally { rmSync(work, { recursive: true, force: true }); }
}
