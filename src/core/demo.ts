/** The demo world: the one that comes with the tool, or a newer one that the official library has. */
import { existsSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { readCharacter, worldFromCharacter } from "./character-file.js";
import { demoVersion } from "./demo-version.js";
import type { RemoteLibraries } from "./libraries.js";
import { settingsFolder } from "./settings-folder.js";
import { Universe, writeAtomic } from "./universe.js";
import { DEMO } from "./worlds.js";

const versionOf = (root: string) => { try { return demoVersion(readFileSync(new Universe(root).settings, "utf8")); } catch { return 0; } };

export class DemoSource {
  constructor(private readonly libraries: RemoteLibraries, private readonly link: string, private readonly kept = join(settingsFolder(), "demo"), private readonly packaged = DEMO, private readonly patience = 6000) {}

  /** The newest one on this computer. */
  get root(): string { return new Universe(this.kept).exists() && versionOf(this.kept) > versionOf(this.packaged) ? this.kept : this.packaged; }

  /** Looks for a newer one. Without an answer soon, or without a connection, what is here is used. */
  async update(): Promise<void> {
    if (!this.link) return;
    let timer: NodeJS.Timeout | undefined;
    const isLate = new Promise<void>((done) => { timer = setTimeout(done, this.patience); });
    await Promise.race([this.fetch().catch(() => { /* the next time, maybe */ }), isLate]);
    clearTimeout(timer);
  }

  private async fetch() {
    const found = await this.libraries.newerDemo(this.link, versionOf(this.root));
    if (!found) return;
    const work = `${this.kept}.partial`;
    rmSync(work, { recursive: true, force: true });
    const made = new Universe(worldFromCharacter(readCharacter(found.image), work));
    // Each copy of the demo is a world of its own, so the id of the published one stays out.
    writeAtomic(made.settings, readFileSync(made.settings, "utf8").replace(/^(# Recognizes this world.*\n)?share_id:.*\n?/m, ""));
    if (versionOf(made.root) !== found.version || !made.loadAll().length) throw new Error("not the demo");
    rmSync(this.kept, { recursive: true, force: true });
    renameSync(made.root, this.kept);
    if (existsSync(work) && !readdirSync(work).length) rmSync(work, { recursive: true });
  }
}
