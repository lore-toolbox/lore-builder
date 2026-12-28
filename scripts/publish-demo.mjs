/**
 * Puts the bots of the demo world in the official library, as images like any others: node scripts/publish-demo.mjs <repo> [--yes]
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
import { DEMO } from "../lib/core/worlds.js";

/** The same for each version, so that it is seen as a new version of the same bot. */
const ID = "saltmere-demo-world";
/** Version 0.6 takes a newer demo from one image, with its bot only: so just this one has the number. */
const MAIN = "odile-marsh.yaml";
const [repo, yes] = process.argv.slice(2);
if (!repo) { console.error("Usage: node scripts/publish-demo.mjs <repo> [--yes]"); process.exit(1); }
const work = mkdtempSync(join(tmpdir(), "lore-demo-"));
try {
  const world = new Universe(join(work, "world")), folder = new LibraryFolder(join(work, "library"), work), publisher = new Publisher(work);
  for (const part of ["world", "bots", "world.yaml"]) cpSync(join(DEMO, part), join(world.root, part), { recursive: true });
  const settings = readFileSync(world.settings, "utf8");
  for (const { file: bot } of listBots(world).bots) {
    writeFileSync(world.settings, bot === MAIN ? settings : settings.replace(/^#.*\ndemo_version:.*\n?/m, ""));
    const { fileName: name, data } = exportBot(world, bot, true, false, ownCardOf(world, bot), false, { id: ID, write: false }).png;
    const { file } = folder.saveBot(world, { bot, name, image: Buffer.from(data, "base64") }), image = { name: file, image: folder.read(file) }, local = folder.list().identified;
    // What is there was published from another copy of this folder, so it is found by its key.
    const plan = await publisher.libraryPlan(repo, image, local);
    console.log(`${plan.path}: ${plan.kind}${plan.was ? `, was ${plan.was}` : ""}, ${plan.size} bytes, ${plan.visibility}, signed ${plan.signer?.name}`);
    if (yes === "--yes" && (plan.kind !== "same" || plan.was)) { await publisher.publishImage(repo, image, local, plan.id); console.log("Published."); }
  }
} finally { rmSync(work, { recursive: true, force: true }); }
