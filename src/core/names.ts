/** The world's name as a folder name accepted by Windows, macOS and Linux. Also used by the page. */
export function folderName(name: string): string {
  const clean = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "");
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? `${clean}_` : clean;
}

/** The file of a bot, in the library or downloaded: the same bot can be in several worlds. */
export const botFile = (bot: string, world: string) => `${folderName(folderName(bot).slice(0, 80)) || "bot"} - ${folderName(folderName(world).slice(0, 80)) || "world"}`;

/**
 * The files downloaded for a world. Each says where it goes: SillyTavern imports a JanitorAI file without any error,
 * then shows an empty world.
 */
export const sillyTavernFile = (world: string) => `${folderName(world) || "world"} - SillyTavern.json`;
export const proposalsFile = (world: string, date: string) => `${folderName(folderName(world).slice(0, 80)) || "world"} - proposals - ${date}.json`;
export const janitorFile = (world: string) => `${folderName(world) || "world"} - JanitorAI.json`;
/** The page that presents a world, in one file. */
export const pageFileName = (world: string) => `${folderName(folderName(world).slice(0, 80)) || "world"}.html`;
