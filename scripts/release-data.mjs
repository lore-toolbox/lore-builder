/**
 * Tells the guide what the latest release has, for its download page: gh api repos/<repo>/releases/latest | node scripts/release-data.mjs > docs/_data/release.json
 * Stops with an error if a zip is missing, so that the site stays as it was.
 */
import { readFileSync } from "node:fs";

const { tag_name, published_at, assets } = JSON.parse(readFileSync(0, "utf8"));
const zips = ["windows", "mac-apple-silicon", "mac-intel", "linux"].map((system) => {
  const zip = assets.find(({ name }) => name.endsWith(`-${system}.zip`));
  if (!zip) throw new Error(`${tag_name} has no zip for ${system}`);
  return [system, { url: zip.browser_download_url, mb: Math.round(zip.size / 1e6) }];
});
console.log(JSON.stringify({ version: tag_name.replace(/^v/, ""), date: published_at, ...Object.fromEntries(zips) }));
