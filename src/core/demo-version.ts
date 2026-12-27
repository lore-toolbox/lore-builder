/** The number that the demo world has in its world.yaml, higher for each new version of it. */
import { parse } from "yaml";

/** 0 for any other world. */
export function demoVersion(settings: string | undefined): number {
  try { const version = parse(settings ?? "", { maxAliasCount: 10 })?.demo_version; return Number.isSafeInteger(version) && version > 0 ? version : 0; }
  catch { return 0; }
}
