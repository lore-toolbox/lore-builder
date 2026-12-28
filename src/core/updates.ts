/** Whether a newer version of the tool exists. It asks GitHub for the number of the latest one, and says nothing about the user, not even the version here. */
import { LoreError } from "./card.js";

export const LATEST = "https://api.github.com/repos/vmorsiani/lore-builder/releases/latest";
const PAGE = "https://github.com/vmorsiani/lore-builder/releases/tag/", DAY = 24 * 60 * 60 * 1000;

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

export class Updates {
  private last?: { at: number; found: Found };
  constructor(private readonly address = LATEST, private readonly now = Date.now) {}

  async look(version: string): Promise<Found> {
    let res: Response, tag: unknown;
    try { res = await fetch(this.address, { headers: { "User-Agent": "lore-builder", Accept: "application/json" }, signal: AbortSignal.timeout(15_000) }); }
    catch { throw new LoreError("GitHub cannot be reached. Check your connection."); }
    if (!res.ok) throw new LoreError(res.status === 403 || res.status === 429 ? "GitHub asks to wait a little. Try again later." : `GitHub answered with error ${res.status}. Try again later.`);
    try { tag = ((await res.json()) as { tag_name?: unknown }).tag_name; } catch { /* handled below */ }
    if (typeof tag !== "string" || !partsOf(tag)) throw new LoreError("GitHub gave an answer that Lore Builder does not understand. Try again later.");
    const found = { latest: tag.replace(/^v/, ""), isNew: isNewer(tag, version), web: PAGE + tag };
    this.last = { at: this.now(), found };
    return found;
  }

  /** The same, but asks at most once a day while the program runs. */
  async today(version: string): Promise<Found> {
    return this.last && this.now() - this.last.at < DAY ? this.last.found : this.look(version);
  }
}
