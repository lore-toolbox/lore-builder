/**
 * Puts the demo world in the official library, as an image like any other: node scripts/publish-demo.mjs <repo> [--yes]
 * People then get it without a new version of the tool. First give demo/world.yaml a higher demo_version.
 */
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LibraryFolder } from "../lib/core/library-folder.js";
import { Publisher } from "../lib/core/publish.js";
import { exportBot } from "../lib/core/sillytavern.js";
import { listBots, ownCardOf } from "../lib/core/bots.js";
import { Universe } from "../lib/core/universe.js";
import { DEMO } from "../lib/core/worlds.js";

/** The same for each version, so that it is seen as a new version of the same bot. */
const ID = "saltmere-demo-world";
const [repo, yes] = process.argv.slice(2);
if (!repo) { console.error("Usage: node scripts/publish-demo.mjs <repo> [--yes]"); process.exit(1); }
const work = mkdtempSync(join(tmpdir(), "lore-demo-"));
try {
  const world = new Universe(join(work, "world")), folder = new LibraryFolder(join(work, "library"), work), publisher = new Publisher(work);
  for (const part of ["world", "bots", "world.yaml"]) cpSync(join(DEMO, part), join(world.root, part), { recursive: true });
  for (const { file: bot } of listBots(world).bots) {
    const { fileName: name, data } = exportBot(world, bot, true, false, ownCardOf(world, bot), false, { id: ID, write: false }).png;
    const { file } = folder.saveBot(world, { bot, name, image: Buffer.from(data, "base64") }), image = { name: file, image: folder.read(file) }, local = folder.list().identified;
    // What is there was published from another copy of this folder, so it is found by its key.
    const plan = await publisher.libraryPlan(repo, image, local);
    console.log(`${plan.path}: ${plan.kind}${plan.was ? `, was ${plan.was}` : ""}, ${plan.size} bytes, ${plan.visibility}, signed ${plan.signer?.name}`);
    if (yes === "--yes" && (plan.kind !== "same" || plan.was)) { await publisher.publishImage(repo, image, local, plan.id); console.log("Published."); }
  }
} finally { rmSync(work, { recursive: true, force: true }); }
