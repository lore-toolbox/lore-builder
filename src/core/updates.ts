/** Whether a newer version of the tool exists. It asks GitHub for the number of the latest one, and says nothing about the user, not even the version here. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { LoreError } from "./card.js";
import { settingsFolder } from "./settings-folder.js";

export const LATEST = "https://api.github.com/repos/lore-toolbox/lore-builder/releases/latest";
const PAGE = "https://github.com/lore-toolbox/lore-builder/releases/tag/", DAY = 24 * 60 * 60 * 1000;

export interface Found {
  /** Without the v. */
  latest: string;
  isNew: boolean;
  /** The page that says what changed, with the files. */
  web: string;
}

const partsOf = (version: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number);
export function isNewer(version: string, than: string): boolean {
  const a = partsOf(version), b = partsOf(than), at = a && b ? a.findIndex((n, i) => n !== b[i]) : -1;
  return at >= 0 && a![at]! > b![at]!;
}

/** What is kept from one start to the next. `at`: when GitHub last answered. `closed`: the version whose message was closed. */
interface Kept { at?: number; latest?: string; closed?: string }

const foundOf = (latest: string, version: string): Found => ({ latest, isNew: isNewer(latest, version), web: `${PAGE}v${latest}` });

export class Updates {
  constructor(private readonly address = LATEST, private readonly file = join(settingsFolder(), "updates.json"), private readonly now = Date.now) {}

  private read(): Kept {
    let data: any;
    try { data = JSON.parse(readFileSync(this.file, "utf8")); } catch { /* missing or damaged: nothing is known */ }
    const version = (v: unknown) => (typeof v === "string" && partsOf(v) ? v : undefined);
    return { at: typeof data?.at === "number" ? data.at : undefined, latest: version(data?.latest), closed: version(data?.closed) };
  }

  private keep(change: Kept) {
    try { mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 }); writeFileSync(this.file, JSON.stringify({ ...this.read(), ...change }) + "\n"); }
    catch { /* a folder one cannot write to: GitHub is asked again at the next start */ }
  }

  async look(version: string): Promise<Found> {
    let res: Response, tag: unknown;
    try { res = await fetch(this.address, { headers: { "User-Agent": "lore-builder", Accept: "application/json" }, signal: AbortSignal.timeout(15_000) }); }
    catch { throw new LoreError("GitHub cannot be reached. Check your connection."); }
    // Also when the answer is of no use: it does not get better by asking at every start.
    this.keep({ at: this.now() });
    if (!res.ok) throw new LoreError(res.status === 403 || res.status === 429 ? "GitHub asks to wait a little. Try again later." : `GitHub answered with error ${res.status}. Try again later.`);
    try { tag = ((await res.json()) as { tag_name?: unknown }).tag_name; } catch { /* handled below */ }
    if (typeof tag !== "string" || !partsOf(tag)) throw new LoreError("GitHub gave an answer that Lore Builder does not understand. Try again later.");
    const latest = tag.replace(/^v/, "");
    this.keep({ latest });
    return foundOf(latest, version);
  }

  /** The same, but asks at most once a day, even if the program is started again. */
  async today(version: string): Promise<(Found & { isClosed: boolean }) | undefined> {
    const { at, latest, closed } = this.read(), age = at === undefined ? DAY : this.now() - at;
    // A date in the future comes from a clock that was wrong.
    const found = age >= 0 && age < DAY ? latest && foundOf(latest, version) : await this.look(version);
    return found ? { ...found, isClosed: found.latest === closed } : undefined;
  }

  /** The message about this version does not come back. */
  close(version: unknown) {
    if (typeof version === "string" && partsOf(version)) this.keep({ closed: version });
  }
}
