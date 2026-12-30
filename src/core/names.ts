/** The world's name as a folder name accepted by Windows, macOS and Linux. Also used by the page. */
export function folderName(name: string): string {
  const clean = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "");
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? `${clean}_` : clean;
}

/** The same, not too long. */
export const shortName = (name: string) => folderName(folderName(name).slice(0, 80));
/** The file of a bot, in the library or downloaded. The world comes first, so that its bots are together. */
export const botFile = (bot: string, world: string) => [shortName(world), shortName(bot) || "bot"].filter(Boolean).join(" - ");
/** Whether a file still has the name that version 0.5 gave: the bot, then the world, and maybe a number. */
export function isFormerBotFile(title: string, bot: string, world: string): boolean {
  const plain = (s: string) => s.normalize("NFC").toLowerCase(), former = `${shortName(bot) || "bot"} - ${shortName(world) || "world"}`;
  return former !== botFile(bot, world) && plain(title.replace(/ \d+$/, "")) === plain(former);
}

/**
 * The files downloaded for a world. Each says where it goes: SillyTavern imports a JanitorAI file without any error,
 * then shows an empty world.
 */
export const sillyTavernFile = (world: string) => `${folderName(world) || "world"} - SillyTavern.json`;
export const proposalsFile = (world: string, date: string) => `${folderName(folderName(world).slice(0, 80)) || "world"} - proposals - ${date}.json`;
/** Without the lorebook, so not the same name as the image that has it. */
export const janitorBotFile = (world: string, bot: string) => `${botFile(bot, world)} - JanitorAI.png`;
export const janitorFile = (world: string) => `${folderName(world) || "world"} - JanitorAI.json`;
/** The script that goes with it, for a bot, or for all those without levels. */
export const janitorScriptFile = (world: string, bot?: string) => `${[shortName(world) || "world", bot && (shortName(bot) || "bot"), "JanitorAI script"].filter(Boolean).join(" - ")}.js`;
/** The page that presents a world, in one file. */
export const pageFileName = (world: string) => `${folderName(folderName(world).slice(0, 80)) || "world"}.html`;
