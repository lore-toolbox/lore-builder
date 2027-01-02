import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import { networkInterfaces } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { type BotExportOptions, type BotSaved, type CardView, type Got, type Home, type LibraryGit, type LibraryPage, type OtherLibrary, type Preview, type PreviewRequest, type State, type ToolSettings, type NewVersion, UpdateView, WORLD_HEADER, type WorldsPage } from "./api.js";
import { aiContext, AiStore, listModels, shortenPrompt, suggestText, testAi } from "./core/ai.js";
import { imageFromLink } from "./core/image-link.js";
import { StyleList } from "./core/image-styles.js";
import { botAiContext, suggestBotText } from "./core/bot-ai.js";
import { backUp, listBackups, restoreBackup } from "./core/backup.js";
import { botFiles, createBot, imagePath, listBots, ownCardOf, removeBot, restoreBot, saveBot, setBotImage } from "./core/bots.js";
import { cardImagePath, cardImages, cardImagesOf, imageVersion, lostCardImages, setCardImage } from "./core/card-images.js";
import { type Card, LoreError, parseCard, sameValue, tokens } from "./core/card.js";
import { DELETED_FOLDER, deleteWorld, eraseWorld, listDeleted, renewDemo, restoreWorld } from "./core/deleted.js";
import { listWorlds, pagePictureOf, worldFolders } from "./core/my-worlds.js";
import { addMissingLists, addSection, applyEdit, ConflictError, createCard, createMissingCard, createWorldCard, moveCard, removeCard, removeSection, saveCard, sections } from "./core/edit.js";
import { type Config, DEFAULTS, deviceFilter, parseConfig, saveConfig } from "./core/config.js";
import { build, ordered, render, sentenceFor } from "./core/export.js";
import { SETTINGS } from "./core/bot-fields.js";
import { botForJanitor, filesForJanitor } from "./core/janitor-bot.js";
import { janitorScript, scriptNeeds } from "./core/janitor-script.js";
import { buildSillyTavern, exportBot } from "./core/sillytavern.js";
import { downloadWorld, NotPublicError } from "./core/download.js";
import { GitError } from "./core/git.js";
import { DemoSource } from "./core/demo.js";
import { LibraryList, OFFICIAL, RemoteLibraries } from "./core/libraries.js";
import { libraryForm, MAX_SHARED, shareOf } from "./core/share.js";
import { Library } from "./core/library.js";
import { LibraryFolder, type Origin } from "./core/library-folder.js";
import { SOURCE } from "./core/library-source.js";
import { checkRepo, samePlace } from "./core/repo-address.js";
import { type LibraryFile, Publisher, type SourceOptions, type WithSource, type WorldsOnGit } from "./core/publish.js";
import { cardFromBot } from "./core/bot-cards.js";
import { addWorldInfo, readWorldInfo, viewWorldInfo, worldFromWorldInfo } from "./core/world-info.js";
import { addCharacter, knownCopies, readCharacter, viewOf, worldFromCharacter } from "./core/character-file.js";
import { acceptGone, idProblems } from "./core/ids.js";
import { goBackTo, historyOf } from "./core/history.js";
import { hideCheck, sortChecks } from "./core/hidden-checks.js";
import { checkUp, conflictsNow, findConflicts, hideFinding, planConflicts, settleConflict } from "./core/checkup.js";
import { keepShareId, type NewShareId, shareId } from "./core/shared-world.js";
import { duplicateWorld } from "./core/duplicate.js";
import { acceptProposal, exportLearning, forgetStory, LearnStore, lookAtChat, proposals, readPart, refuseProposal, resetLearning } from "./core/learn.js";
import { lookAtTry, tryBot } from "./core/try-bot.js";
import { addPicture, pageFile, picturePath, readPage, removePicture, savePage } from "./core/page.js";
import { importJson } from "./core/import.js";
import { indexOfLevel, levelsOf } from "./core/levels.js";
import { lint } from "./core/lint.js";
import { addMarkdownNotes, lookAtNotes } from "./core/markdown-notes.js";
import { linksOf } from "./core/links.js";
import { lostLinks } from "./core/follow-links.js";
import { lostNotes, readNotes, readSecretLinks, versionOf } from "./core/notes.js";
import { replay } from "./core/replay.js";
import { timeIn } from "./core/story-time.js";
import { atLevel, atTime, simulate } from "./core/sim.js";
import { emptyTrash, listTrash, restoreCard } from "./core/trash.js";
import { isInside } from "./core/tree.js";
import { hash, Universe } from "./core/universe.js";
import { Updates } from "./core/updates.js";
import { upgrade } from "./core/upgrade.js";
import { defaultFolder, apartFolder } from "./core/settings-folder.js";
import { createWorld, listFolder, demoNamed, DEMOS, exampleChat, LEVELS_DEMO, openDemo, openLevelsDemo, openWorld, RecentWorlds, saveImageStyle, saveSettings } from "./core/worlds.js";

const LIB = fileURLToPath(new URL(".", import.meta.url));
const WEB = join(LIB, "..", "web");
const STATIC: Record<string, [file: string, type: string]> = {
  "/": [join(WEB, "index.html"), "text/html"],
  "/style.css": [join(WEB, "style.css"), "text/css"],
  "/icon.svg": [join(WEB, "icon.svg"), "image/svg+xml"],
  "/app.js": [join(LIB, "web", "app.js"), "text/javascript"],
  // imported by app.js
  "/core/diff.js": [join(LIB, "core", "diff.js"), "text/javascript"],
  "/core/sections.js": [join(LIB, "core", "sections.js"), "text/javascript"],
  "/core/tree.js": [join(LIB, "core", "tree.js"), "text/javascript"],
  "/core/bot-fields.js": [join(LIB, "core", "bot-fields.js"), "text/javascript"],
  "/core/accents.js": [join(LIB, "core", "accents.js"), "text/javascript"],
  "/core/story-time.js": [join(LIB, "core", "story-time.js"), "text/javascript"],
  "/core/levels.js": [join(LIB, "core", "levels.js"), "text/javascript"],
  "/core/chance.js": [join(LIB, "core", "chance.js"), "text/javascript"],
  "/core/bot-language.js": [join(LIB, "core", "bot-language.js"), "text/javascript"],
  "/core/bot-tags.js": [join(LIB, "core", "bot-tags.js"), "text/javascript"],
  "/core/map-layout.js": [join(LIB, "core", "map-layout.js"), "text/javascript"],
  "/core/links.js": [join(LIB, "core", "links.js"), "text/javascript"],
  "/core/mentions.js": [join(LIB, "core", "mentions.js"), "text/javascript"],
  "/core/image-prompt.js": [join(LIB, "core", "image-prompt.js"), "text/javascript"],
  "/core/languages.js": [join(LIB, "core", "languages.js"), "text/javascript"],
  "/core/names.js": [join(LIB, "core", "names.js"), "text/javascript"],
  "/core/page-format.js": [join(LIB, "core", "page-format.js"), "text/javascript"],
  "/core/zip.js": [join(LIB, "core", "zip.js"), "text/javascript"],
  "/core/charx.js": [join(LIB, "core", "charx.js"), "text/javascript"],
  "/core/chat.js": [join(LIB, "core", "chat.js"), "text/javascript"],
  "/core/world-info-format.js": [join(LIB, "core", "world-info-format.js"), "text/javascript"],
};
const { version } = JSON.parse(readFileSync(join(LIB, "..", "package.json"), "utf8")) as { version: string };
/** Changes with any file of the program. Read once: the files can change while it runs. */
const BUILD = (() => {
  const files = [LIB, WEB].flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.(js|html|css|svg)$/.test(f) && !/^test\b/.test(f)).sort().map((f) => join(dir, f)));
  return hash(files.map((f) => hash(readFileSync(f, "utf8"))).join());
})();
const MAX_BODY = 20_000_000;
const POLL_MS = 1000;

function state(universe: Universe): Omit<State, "ai" | "git" | "debug" | "experiments" | "hasExampleChat" | "deleted" | "deletedImages"> {
  const cards: CardView[] = [], invalid: State["invalid"] = [], images = cardImages(universe);
  for (const path of universe.paths()) {
    const text = universe.read(path);
    try {
      const c = parseCard(path, text), image = images.get(path);
      cards.push({ path, hash: versionOf(universe, path, text), name: c.name, meta: c.meta, body: c.body, notes: readNotes(universe, path), secretLinks: readSecretLinks(universe, path), folderTags: c.folderTags, ...(image !== undefined && { image: imageVersion(universe, image) }) });
    } catch (e) {
      if (!(e instanceof LoreError)) throw e;
      invalid.push({ path, message: e.message });
    }
  }
  const { bots, invalid: invalidBots } = listBots(universe);
  const { name, maxTokens, ownMaxTokens, genericKeys, language, imageStyle } = universe.config(), pagePicture = pagePictureOf(universe);
  return { name, ...(pagePicture !== undefined && { pagePicture }), root: universe.root, maxTokens, ...(ownMaxTokens !== undefined && { ownMaxTokens }), defaultMaxTokens: Universe.defaultMaxTokens, genericKeys: [...genericKeys], ...(language && { language }), ...(imageStyle && { imageStyle }), cards, invalid, sections: sections(universe), trash: listTrash(universe), bots, invalidBots };
}

/** Checks and simulation, as if the open card's draft were saved. */
function preview(universe: Universe, learnt: LearnStore, { text, path, edit, level }: PreviewRequest): Preview {
  const { cards, invalid } = universe.load();
  const i = cards.findIndex((c) => c.rel === path);
  let open: Card | undefined = cards[i];
  if (open && edit) cards[i] = open = applyEdit(open, edit);
  const { changed, gone } = idProblems(cards, universe.knownIds(), invalid.map((p) => p.path));
  const entries = ordered(cards), { bots } = listBots(universe), at = level && bots.find((b) => b.file === level.bot);
  const isLost = (c: Card) => { const levels = levelsOf(bots.find((b) => b.file === c.level!.bot)?.fields ?? {}); return !levels || indexOfLevel(levels, c.level!.from) < 0; };
  const checks = sortChecks(universe, [
    ...invalid.map((p) => ({ level: "error" as const, ...p })),
    ...changed, ...gone, ...lint(cards, universe.config()), ...lostNotes(universe), ...lostCardImages(universe), ...lostLinks(universe),
    ...entries.filter((c) => c.level && isLost(c)).map((c) => ({ level: "warning" as const, path: c.rel, message: `it waits for the level "${c.level!.from}", which is no longer there: it never triggers` })),
  ], cards);
  return {
    entries: entries.length,
    tokens: entries.reduce((sum, c) => sum + tokens(render(c, cards)), 0),
    hiddenChecks: checks.hidden,
    problems: checks.shown.sort((a, b) => Number(b.level === "error") - Number(a.level === "error")),
    conflicts: conflictsNow(universe, learnt),
    ...(text.trim() ? simulate(text, cards, at && level ? atTime(atLevel(at, level.index), timeIn([text])) : undefined) : { hits: [], total: 0 }),
    ...(open && { open: { links: linksOf(open.meta).map((l) => { const said = sentenceFor(open, l, cards); return "sentence" in said ? said : { silent: said.silent }; }), rendered: render(open, cards), tokens: tokens(render(open, cards)) } }),
  };
}

/** Changes whenever a file the page depends on is added, removed or modified. */
function signature(universe: Universe): string {
  const files = [...universe.paths().flatMap((p) => [universe.file(p), universe.notesOf(p)]), universe.notes, universe.settings, universe.ids, universe.out, universe.trash, universe.world,
    ...botFiles(universe).flatMap((f) => [join(universe.bots, f), imagePath(universe, f)]), universe.bots, join(universe.root, "page"), join(universe.root, "page", "page.yaml")];
  const images = [...cardImages(universe).values()].map((f) => join(cardImagesOf(universe), f));
  return [...files, ...images].map((f) => {
    const s = statSync(f, { throwIfNoEntry: false });
    return s ? `${f}:${s.mtimeMs}:${s.size}` : f;
  }).join("\n");
}

async function readJson(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new LoreError("request too large");
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new LoreError("invalid JSON"); }
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

/** The world a request is about is no longer there. */
class NoWorldError extends LoreError {}

function worldOf(encoded: unknown): Universe {
  let root = "";
  try { root = decodeURIComponent(String(encoded ?? "")); } catch { /* handled below */ }
  const universe = new Universe(root);
  if (!root || !universe.exists()) throw new NoWorldError(`No world in ${root || "this request"}`);
  return universe;
}

/** The image of a bot as the library gets it: with the world inside but not its own card, and without what is not ready, unless asked. */
function libraryFileOf(universe: Universe, file: string, withOff: boolean, given?: NewShareId): LibraryFile {
  const { json, png, errors } = exportBot(universe, file, true, false, ownCardOf(universe, file), withOff, given);
  if (!json || !png) throw new LoreError(`Correct this first: ${errors.map((e) => `${e.path}: ${e.message}`).join(", ")}`);
  return { bot: file, name: png.fileName, image: Buffer.from(png.data, "base64") };
}

const characterOf = ({ data, image }: { data?: unknown; image?: unknown }) => readCharacter(Buffer.from(typeof data === "string" ? data : "", "base64"), typeof image === "string" && image ? Buffer.from(image, "base64") : undefined);

/** Refuses a request, with a message a person can read in the browser. */
function refuse(req: IncomingMessage, res: ServerResponse, message: string) {
  if (req.url?.startsWith("/api/")) return send(res, 403, { error: message });
  res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(`Lore Builder\n\n${message}\n`);
}

/** Where the settings of the tool are. */
export interface Files { configFile: string; ai?: AiStore; publisher?: Publisher; folder?: LibraryFolder; libraries?: LibraryList; remote?: RemoteLibraries; demo?: DemoSource; learnt?: LearnStore; updates?: Updates; /** Shows the debugging tools, whatever the settings say. */ dev?: boolean; /** Shows the experimental features, whatever the settings say. */ experimental?: boolean; /** Ends the program, when another copy takes its place. */ quit?: () => void }

export function createLoreServer(recent = new RecentWorlds(), startConfig: Config = DEFAULTS, { configFile, ai = new AiStore(), publisher = new Publisher(), folder = new LibraryFolder(), libraries = new LibraryList(), remote = new RemoteLibraries(), demo = new DemoSource(remote, OFFICIAL.link), learnt = new LearnStore(), updates = new Updates(), dev = false, experimental = false, quit }: Files = { configFile: "config.yaml" }) {
  const config = { ...startConfig };
  Universe.defaultMaxTokens = config.max_tokens;
  const useSigner = () => { publisher.signer = { name: config.git_name, email: config.git_email }; };
  useSigner();
  const isAllowed = deviceFilter(config), refused = new Set<string>();
  const listeners = new Map<ServerResponse, { universe: Universe; last: string }>();
  const timer = setInterval(() => {
    for (const [res, watched] of listeners) {
      let now: string;
      try { now = signature(watched.universe); } catch { continue; } // a file vanished while listing: next tick
      if (now === watched.last) continue;
      watched.last = now;
      res.write("data: change\n\n");
    }
  }, POLL_MS);

  const library = new Library(), onGit = new Library();
  const gitOf = ({ root }: Universe): State["git"] => { const ownRepo = publisher.ownRepo(root); return { repo: ownRepo || config.git_repo, ownRepo, library: config.library_repo }; };
  const isExperimental = () => experimental || config.experimental;
  const home = (): Home => ({ app: "lore-builder", version, build: BUILD, recent: recent.list(), worlds: worldFolders(recent).length, deleted: listDeleted(recent), deletedImages: folder.trash(), defaultFolder: defaultFolder(), images: folder.count(), demos: [...DEMOS, ...(existsSync(LEVELS_DEMO.root) ? [LEVELS_DEMO] : [])].map(({ id, name, about }) => ({ id, name, about })), separator: sep, ...(apartFolder() && { apart: apartFolder() }) });

  const styles = new StyleList();
  const settings = async (): Promise<ToolSettings> => {
    const network: ToolSettings["network"] = { file: resolve(configFile), needsRestart: false, addresses: ownAddresses(), refused: [...refused] };
    try {
      network.saved = existsSync(configFile) ? parseConfig(readFileSync(configFile, "utf8")).config : config;
      network.needsRestart = !sameValue(network.saved, config);
    } catch (e) { network.error = (e as Error).message; }
    return { ai: ai.view(), imageStyles: styles.list(), cards: { maxTokens: config.max_tokens }, debug: { isOn: config.debug, isForced: dev }, experimental: { isOn: config.experimental, isForced: experimental }, updates: { isOn: config.check_updates }, git: { repo: config.git_repo, library: config.library_repo, signer: publisher.signer, fallback: await publisher.gitSigner() }, network };
  };
  /** Only from this computer: another device must not read or change the settings of the tool, nor choose where the key goes. */
  const ownActions: Record<string, (b: any, signal: AbortSignal) => unknown> = {
    "/api/tool/settings": settings,
    "/api/quit": () => { if (!quit) throw new LoreError("This copy cannot be stopped from here."); quit(); return {}; },
    "/api/tool/ai": (b) => { ai.save(b); return settings(); },
    "/api/tool/ai/test": async (b) => { await testAi(ai.with(b)); return {}; },
    "/api/tool/ai/models": (b) => listModels(ai.with(b)),
    "/api/tool/folder": ({ of }) => {
      if (of === "library") mkdirSync(folder.root, { recursive: true });
      openInBrowser(of === "library" ? folder.root : dirname(resolve(of === "ai" ? ai.view().file : configFile)));
      return {};
    },
    // The limit applies at once, unlike the network.
    "/api/tool/cards": ({ maxTokens }) => {
      Universe.defaultMaxTokens = config.max_tokens = saveConfig(configFile, { max_tokens: maxTokens }).max_tokens;
      return settings();
    },
    "/api/tool/updates": ({ isOn }) => { config.check_updates = saveConfig(configFile, { check_updates: isOn }).check_updates; return settings(); },
    "/api/tool/updates/today": async (): Promise<NewVersion> => ({ found: config.check_updates ? await updates.today(version) : undefined }),
    "/api/tool/updates/close": ({ latest }) => { updates.close(latest); return {}; },
    "/api/tool/debug": ({ isOn }) => { config.debug = saveConfig(configFile, { debug: isOn }).debug; return settings(); },
    "/api/tool/experimental": ({ isOn }) => { config.experimental = saveConfig(configFile, { experimental: isOn }).experimental; return settings(); },
    // What is not given stays as it is.
    "/api/tool/git": ({ repo, library, name, email }) => {
      const { git_repo, library_repo, git_name, git_email } = saveConfig(configFile, { git_repo: repo, library_repo: library, git_name: name, git_email: email });
      Object.assign(config, { git_repo, library_repo, git_name, git_email });
      useSigner();
      return settings();
    },
    "/api/tool/network": ({ listen, address, port, whitelist, hosts }) => { saveConfig(configFile, { listen, address, port, whitelist, hosts }); return settings(); },
  };

  const knownLibrary = (link: unknown) => {
    const known = libraries.list().find((l) => l.link === link);
    if (!known) throw new LoreError("This library is no longer in the list.");
    return known;
  };
  /** What is at an address: the list of a library if it has one, or else the whole repo. */
  const lookAt = async (link: unknown, isWhole = false): Promise<Got> => {
    const listed = isWhole ? undefined : await remote.view(link);
    if (listed) return { worlds: (listed.pages ?? []).flatMap(({ name, source }) => (source !== undefined ? [{ name, folder: source }] : [])), library: listed };
    const got = await downloadWorld(link, { base: remote.sites.archives });
    return "root" in got ? fresh(got.root) : { worlds: got.worlds, ...(got.images && { library: library.open(got.images) }) };
  };
  /** The id of a world in its images. A world that has none yet only gets one to publish. */
  const idOf = (u: Universe, canMake = false) => shareId(u) || folder.shareIds()[u.root] || (canMake ? folder.shareIdFor(u.root) : "");
  /** The source of the world that an image was made from, if it goes along. */
  const sourceFor = (file: unknown, options: unknown): WithSource | undefined => {
    if (!options) return undefined;
    const root = folder.list().images.find((i) => i.path === file)?.bot?.root;
    if (root === undefined) throw new LoreError("The world of this image is not on this computer.");
    const universe = worldOf(encodeURIComponent(root));
    return { world: { id: idOf(universe, true), universe }, options: options as SourceOptions };
  };
  /** The repo of the library can be private: it is read with the sign-in of git. */
  const libraryActions: Record<string, (b: any, signal: AbortSignal) => unknown> = {
    "/api/library/git": async (_, signal): Promise<LibraryGit> => {
      const worlds = worldFolders(recent).map((root) => new Universe(root)).map((universe) => ({ id: idOf(universe), universe }));
      const { state, others, ids, dates } = await publisher.libraryState(config.library_repo, folder.list().identified, signal, worlds), view = onGit.open(others, true);
      gitDates = dates;
      return { ...state, others: { id: view.id, images: view.images.map((i) => ({ ...i, id: ids[i.path]!, ...(dates[i.path] !== undefined && { publishedAt: dates[i.path]! }) })) } };
    },
    "/api/worlds/git": async (_, signal): Promise<WorldsOnGit> => {
      const worlds = worldFolders(recent).map((root) => new Universe(root)), identified = worlds.map((universe) => ({ id: idOf(universe), universe })).filter((w) => w.id);
      const inLibrary = !config.library_repo ? undefined : publisher.sourcesState(config.library_repo, identified, signal).catch((e: unknown) => { if (!(e instanceof LoreError)) throw e; return e.message; });
      const [own, library] = await Promise.all([publisher.worldsState(worlds, config.git_repo, signal), inLibrary]);
      return typeof library === "string" ? { ...own, errors: [...own.errors, library] } : { ...own, ...(library && { library }) };
    },
    "/api/library/plan": async ({ file, source }, signal) => {
      const image = folder.read(file);
      return { ...await publisher.libraryPlan(config.library_repo, { name: String(file), image }, folder.list().identified, signal, sourceFor(file, source)), inside: viewOf(readCharacter(image)) };
    },
    // Only looked at here. The author sends the form on GitHub.
    "/api/library/share": ({ file }) => ({ ...shareOf(folder.read(file), OFFICIAL.link), limit: MAX_SHARED }),
    "/api/library/publish": ({ file, id, source }) => {
      const along = sourceFor(file, source);
      if (along) keepShareId(along.world.universe, along.world.id); // another computer then knows whose source it is
      return publisher.publishImage(config.library_repo, { name: String(file), image: folder.read(file) }, folder.list().identified, String(id), along);
    },
    "/api/library/page/plan": ({ root }, signal) => { const universe = worldOf(encodeURIComponent(String(root))); return publisher.pagePlan(config.library_repo, { id: idOf(universe, true), universe }, signal); },
    "/api/library/page/publish": async ({ root, id }) => {
      const universe = worldOf(encodeURIComponent(String(root))), world = { id: idOf(universe, true), universe };
      keepShareId(universe, world.id); // another computer then knows whose page it is
      await publisher.publishPage(config.library_repo, world, String(id));
      return {};
    },
    "/api/library/page/take-off": async ({ folder: of, id }) => { await publisher.removePage(config.library_repo, String(of), String(id)); return {}; },
    "/api/library/source/plan": ({ root, options }, signal) => { const universe = worldOf(encodeURIComponent(String(root))); return publisher.sourcePlan(config.library_repo, { id: idOf(universe, true), universe }, options ?? {}, signal); },
    "/api/library/source/publish": async ({ root, options, id }) => {
      const universe = worldOf(encodeURIComponent(String(root))), world = { id: idOf(universe, true), universe };
      keepShareId(universe, world.id);
      await publisher.publishSource(config.library_repo, world, options ?? {}, String(id));
      return {};
    },
    "/api/library/source/take-off": async ({ folder: of, id }) => { await publisher.removeSource(config.library_repo, String(of), String(id)); return {}; },
    "/api/library/source/get": async ({ folder: of }): Promise<Got> => arrived(await publisher.getWorld(config.library_repo, defaultFolder(), `${of}/${SOURCE}`)),
    /** A repo that is not public, or not on GitHub. */
    "/api/world/get": async ({ link, folder: of }): Promise<Got> => {
      const address = checkRepo(link), known = [config.git_repo, config.library_repo].find((r) => r && samePlace(r) === samePlace(address)); // it has the sign-in that works
      return arrived(await publisher.getWorld(known || address, defaultFolder(), typeof of === "string" ? of : undefined, config.git_repo));
    },
    "/api/library/arrange": async ({ id }) => { await publisher.arrangeLibrary(config.library_repo, String(id)); return {}; },
    "/api/library/refresh": async () => { await publisher.refreshLibrary(config.library_repo); return {}; },
    "/api/library/take-off": async ({ path, id }) => { await publisher.removeImage(config.library_repo, String(path), String(id)); return {}; },
  };

  /** The list is a setting of the tool. Another device can look at the libraries that are in it. */
  const listActions: Record<string, (b: any) => unknown> = {
    // Read first: the address of something else does not stay in the list.
    "/api/libraries/add": async ({ link, name }) => {
      const got = await remote.view(link) ?? await downloadWorld(link, { onlyImages: true, base: remote.sites.archives });
      if (!("images" in got) || !got.images?.length) throw new LoreError("There is no image with a character in this repo.");
      return libraries.add(link, name);
    },
    "/api/libraries/remove": ({ link }) => { libraries.remove(link); return {}; },
  };

  /** On a world, but also only from this computer: they use its sign-in, and what is published cannot be taken back. */
  const ownWorldActions: Record<string, (universe: Universe, b: any, signal: AbortSignal) => unknown> = {
    "/api/publish/plan": (u, b, signal) => publisher.plan(u, config.git_repo, b, signal),
    "/api/publish": (u, b) => publisher.publish(u, config.git_repo, b.options ?? {}, b.id, b.note),
    "/api/publish/repo": (u, b) => { publisher.setOwnRepo(u.root, b.repo); return {}; },
  };
  let gitDates: Record<string, number> = {};
  /** A new world has nothing to do with the one that was in its folder before. */
  const fresh = (root: string) => { publisher.forget(root); return arrived({ root }); };
  /** It comes from a repo, and the publisher knows from which one. */
  const arrived = (got: Got): Got => { if ("root" in got) { folder.forget(got.root); learnt.forget(got.root); } return got; };
  const shareAs = (u: Universe, write = true): NewShareId | undefined => (shareId(u) ? undefined : { id: folder.shareIdFor(u.root), write });
  /** The library follows a bot that is saved. The bot itself is saved in any case, so an error is only told. */
  const keepInLibrary = (u: Universe, bot: string, isFirst = false): BotSaved["library"] => {
    try {
      const withOff = folder.savedAs(u, bot)?.withOff === true;
      return { kind: folder.saveBot(u, libraryFileOf(u, bot, withOff, shareAs(u, !isFirst)), { isAuto: true, withOff }).kind };
    } catch (e) { return { problem: (e as Error).message }; }
  };
  /** The state of each world when its images were last made. */
  const madeFrom = new Map<string, string>();
  /**
   * When the library opens. The cards of a world are inside its images: they are made again for the worlds that changed.
   * A bot made before there was a library, and not saved since, gets its first image. Nothing changes in the worlds.
   */
  const refreshLibrary = () => {
    try { folder.renameFormer(); } catch { /* a file that is in use keeps its name until the next time */ }
    const roots = new Set([...recent.list().map((w) => w.root), ...Object.keys(folder.savedBots())]);
    for (const root of roots) {
      try {
        const u = new Universe(root), saved = folder.savedBots()[root] ?? {};
        if (!u.exists()) continue;
        const now = `${signature(u)}\n${JSON.stringify(saved)}`;
        if (madeFrom.get(root) === now) continue;
        for (const { file } of listBots(u).bots) {
          const isFirst = !folder.savedAs(u, file);
          if (isFirst || saved[file]) keepInLibrary(u, file, isFirst);
        }
        madeFrom.set(root, `${signature(u)}\n${JSON.stringify(folder.savedBots()[root] ?? {})}`);
      } catch { /* a world that cannot be read keeps its images */ }
    }
  };

  /** The bots without an image in the library, in the worlds that are still there. */
  const missingBots = (): LibraryPage["missing"] => [...new Set([...recent.list().map((w) => w.root), ...Object.keys(folder.savedBots())])].flatMap((root) => {
    try {
      const u = new Universe(root);
      if (!u.exists()) return [];
      const { bots } = listBots(u), missing = folder.missing(u, bots.map((b) => b.file));
      return bots.filter((b) => missing.includes(b.file)).map((b) => ({ root, world: u.name, bot: b.file, name: b.name }));
    } catch { return []; /* a world that cannot be read */ }
  });
  const exportOptions = (u: Universe, file: unknown): BotExportOptions => {
    const bot = listBots(u).bots.find((b) => b.file === file);
    if (!bot) throw new LoreError("This bot is no longer there, or cannot be read.");
    const cards = u.loadAll(), own = cards.find((c) => c.rel === ownCardOf(u, bot.file)), isOff = (c: Card) => !c.enabled || cards.some((p) => !p.enabled && isInside(c.rel, p.rel));
    return { name: bot.name, world: u.name, hasImage: bot.image !== undefined, ...(own && { ownCard: { path: own.rel, name: own.name } }),
      off: cards.filter((c) => c.isDraft || isOff(c)).length, isWithOff: folder.savedAs(u, bot.file)?.withOff === true,
      janitor: { cards: cards.filter((c) => c.isEntry).length, hasScript: !janitorScript(u, bot.file).isEmpty }, settings: String(bot.fields[SETTINGS] ?? "").trim() };
  };

  /** Actions that need no open world. */
  const actions: Record<string, (b: any) => unknown> = {
    /** Someone clicked: GitHub is asked now. */
    "/api/updates": async (): Promise<UpdateView> => ({ version, found: await updates.look(version), isAutomatic: config.check_updates, isGit: existsSync(join(LIB, "..", ".git")) }),
    // These two are no place for a world, nor worlds.
    "/api/image/styles": () => styles.list(),
    "/api/image/styles/save": (b) => styles.save(b.name, b.style, b.was),
    "/api/image/styles/remove": (b) => styles.remove(b.style),
    "/api/image/link": async (b) => { const { type, image } = await imageFromLink(b.link); return { type, data: image.toString("base64") }; },
    "/api/folder": (b) => listFolder(b.path, (path) => path === resolve(folder.root) || basename(path) === DELETED_FOLDER),
    "/api/world/create": (b) => fresh(createWorld(b.name, b.folder).root),
    "/api/world/demo": async (b) => {
      if (b.id === LEVELS_DEMO.id) return openLevelsDemo(undefined, b.renew === true ? (...all) => renewDemo(recent, ...all) : undefined);
      const { root, name } = demoNamed(b.id), isFirst = root === DEMOS[0]!.root; // only this one can be newer in the library
      if (b.renew === true) return renewDemo(recent, undefined, isFirst ? demo.root : root, name);
      if (isFirst) await demo.update();
      return openDemo(undefined, isFirst ? demo.root : root, name);
    },
    "/api/world/open": (b) => openWorld(b.path, b.newName),
    "/api/world/download": async (b) => {
      if (typeof b.folder !== "string") return lookAt(b.link, b.isWhole === true);
      const got = await downloadWorld(b.link, { folder: b.folder, base: remote.sites.archives });
      if (!("root" in got)) throw new LoreError("This world is no longer in the repo.");
      return fresh(got.root);
    },
    "/api/libraries/open": async (b): Promise<OtherLibrary> => {
      const { link, isOfficial } = knownLibrary(b.link), others = isOfficial ? remote.community(link) : undefined, view = await remote.view(link) ?? await (async () => {
        const got = await downloadWorld(link, { onlyImages: true, base: remote.sites.archives });
        return library.open("images" in got && got.images || []);
      })();
      const here = folder.matchLibrary(link, view.images);
      return { ...view, images: view.images.map((i, n) => ({ ...i, ...(here[n] && { here: here[n] }) })), ...(others && { community: await others }) };
    },
    // Only looked at, like a bot to share. The library stays in the repo of its author.
    "/api/libraries/propose": async ({ link, name }) => {
      const view = await remote.view(link);
      if (!view) throw new LoreError("There is no list of images at this address. Publish a bot there with Lore Builder first, in a public repo.");
      return { ...libraryForm(link, name, OFFICIAL.link), images: view.images.map((i) => i.name) };
    },
    "/api/libraries/download": async ({ link, id, path }) => {
      const known = knownLibrary(link);
      let image = library.image(String(id), String(path)) ?? await remote.image(String(id), String(path));
      if (!image) { // the page was opened before the tool started again
        const view = await remote.view(known.link);
        image = view && await remote.image(view.id, String(path));
      }
      if (!image) throw new LoreError("The library changed in the meantime. Open it again.");
      return folder.addFromLibrary({ link: known.link, path: String(path) }, image);
    },
    // Only for the images that come from a library of the list, and that has a list of its own.
    "/api/libraries/updates": async (): Promise<Record<string, Origin & { id: string }>> => {
      const { images } = folder.list(), links = libraries.list().map((l) => l.link).filter((link) => images.some((i) => i.origin?.link === link));
      const found = await Promise.all(links.map(async (link) => {
        const view = await remote.view(link).catch(() => undefined), here = view ? folder.matchLibrary(link, view.images) : [];
        return here.flatMap((h, n) => (h?.isOld ? [[h.file, { link, path: view!.images[n]!.path, id: view!.id }] as const] : []));
      }));
      return Object.fromEntries(found.flat());
    },
    // A PNG or a JSON with a character, in base64.
    "/api/character/look": (b) => {
      const character = characterOf(b);
      return { ...viewOf(character), copies: knownCopies(character, recent.list().map((w) => w.root), defaultFolder(), folder.shareIds()) };
    },
    "/api/character/world": (b) => fresh(worldFromCharacter(characterOf(b), defaultFolder(), b.flat === true)),
    "/api/character/janitor": (b) => filesForJanitor(characterOf(b)),
    // A World Info file of SillyTavern, already read as JSON.
    "/api/world-info/world": (b) => fresh(worldFromWorldInfo(readWorldInfo(b.data, String(b.name ?? "")), defaultFolder())),
    "/api/world-info/look": (b) => viewWorldInfo(readWorldInfo(b.data, String(b.name ?? "")), typeof b.root === "string" && b.root ? worldOf(encodeURIComponent(b.root)) : undefined),
    "/api/library/add": (b) => folder.add(b.name, Buffer.from(typeof b.data === "string" ? b.data : "", "base64")),
    // From the repo, as the page shows it.
    "/api/library/copy": ({ id, path }) => {
      const image = onGit.image(String(id), String(path));
      if (!image) throw new LoreError("The library changed in the meantime. Open it again.");
      return folder.addFromGit(String(path), image, gitDates[String(path)]);
    },
    "/api/library/remove": (b) => { folder.remove(b.file); return {}; },
    "/api/library/restore": (b) => folder.restore(b.item),
    "/api/library/empty-trash": () => { folder.emptyTrash(); return {}; },
    "/api/world/erase": (b) => {
      for (const deleted of Array.isArray(b.folders) ? b.folders : []) {
        const from = recent.deleted().find((d) => d.folder === deleted)?.from;
        eraseWorld(deleted, recent);
        if (from && !new Universe(from).exists()) learnt.forget(from); // it quotes the chats of that world
      }
      return {};
    },
    "/api/world/restore": (b) => ({ root: restoreWorld(b.folder, recent) }),
  };
  const worldActions: Record<string, (universe: Universe, b: any, signal: AbortSignal) => unknown> = {
    "/api/ai/bot/context": (u, b) => botAiContext(u, b),
    "/api/ai/bot/suggest": (u, b, signal) => suggestBotText(u, ai.read(), b, signal),
    "/api/ai/image-prompt": async (_, b, signal) => ({ prompt: await shortenPrompt(ai.read(), b.prompt, signal) }),
    "/api/ai/context": (u, b) => aiContext(u, b),
    "/api/ai/suggest": (u, b, signal) => suggestText(u, ai.read(), b, signal),
    "/api/learn/look": (u, b) => lookAtChat(u, learnt, ai.read(), b),
    "/api/learn/read": (u, b, signal) => readPart(u, learnt, ai.read(), b, signal),
    "/api/learn/proposals": (u) => proposals(u, learnt),
    "/api/learn/accept": (u, b) => {
      const { path, bot } = acceptProposal(u, learnt, b), library = bot && keepInLibrary(u, bot);
      return { path, bot, ...(library && { library }), ...proposals(u, learnt) };
    },
    "/api/learn/export": (u) => ({ tool: "lore-builder", version, build: BUILD, ...exportLearning(u, learnt) }),
    "/api/learn/reset": (u) => { resetLearning(u, learnt); return proposals(u, learnt); },
    "/api/learn/forget": (u, b) => { forgetStory(u, learnt, String(b.key)); return proposals(u, learnt); },
    "/api/learn/refuse": (u, b) => { refuseProposal(u, learnt, String(b.id), b.undo === true); return proposals(u, learnt); },
    "/api/checkup": (u) => checkUp(u, learnt),
    "/api/checks/hide": (u, b) => { hideCheck(u, b.mark ?? {}, b.show === true); return {}; },
    "/api/checkup/hide": (u, b) => { hideFinding(u, b.kind === "cards" ? "cards" : "names", String(b.name ?? ""), b.show === true); return checkUp(u, learnt); },
    "/api/checkup/plan": (u) => planConflicts(u, learnt, ai.read()),
    "/api/checkup/conflicts": (u, b, signal) => findConflicts(u, learnt, ai.read(), Number(b.request), signal),
    "/api/checkup/settle": (u, b) => { settleConflict(u, learnt, String(b.id)); return checkUp(u, learnt); },
    "/api/try/look": (u, b) => lookAtTry(u, ai.read(), b),
    "/api/try/send": (u, b, signal) => tryBot(u, ai.read(), b, signal),
    "/api/replay": (u, b) => replay(u, b),
    "/api/chat/example": (u) => {
      const chat = exampleChat(u);
      if (!chat) throw new LoreError("This world has no example chat.");
      return { name: chat.name, text: readFileSync(chat.path, "utf8") };
    },
    "/api/preview": (u, b) => preview(u, learnt, b),
    "/api/save": (u, b) => saveCard(u, b.path, b.hash, b.edit),
    "/api/move": (u, b) => moveCard(u, b.path, b.hash, b.to),
    "/api/remove": (u, b) => removeCard(u, b.path, b.hash, b.insideTo),
    "/api/restore": (u, b) => ({ path: restoreCard(u, b.file, b.withInside === true) }),
    "/api/card/image": (u, b) => { setCardImage(u, String(b.path), { data: b.data, bot: b.bot }); return {}; },
    "/api/gone/accept": (u, b) => { acceptGone(u, b.id); return {}; },
    "/api/history": (u, b) => historyOf(u, b.kind === "bots" ? "bots" : "world", String(b.path)),
    "/api/history/restore": (u, b): { library?: BotSaved["library"] } => {
      const isBot = b.kind === "bots", path = String(b.path);
      goBackTo(u, isBot ? "bots" : "world", path, String(b.id), b.hash);
      return isBot ? { library: keepInLibrary(u, path) } : {};
    },
    "/api/empty-trash": (u) => { emptyTrash(u); return {}; },
    "/api/section/add": (u, b) => { addSection(u, b.dir); return {}; },
    "/api/section/remove": (u, b) => { removeSection(u, b.dir); return {}; },
    "/api/create": (u, { name, to, type }) => ({ path: createCard(u, { name, to, type }) }),
    "/api/create/world": (u, b) => ({ path: createWorldCard(u, b.name) }),
    "/api/create/missing": (u, b) => ({ path: createMissingCard(u, b.path) }),
    "/api/build": (u, b) => ({ ...build(u, b.acceptIds === true), needs: scriptNeeds(u) }),
    "/api/build/script": (u, b) => janitorScript(u, typeof b.bot === "string" ? b.bot : undefined),
    "/api/build/sillytavern": (u, b) => buildSillyTavern(u, b.chain === true),
    "/api/import": (u, b) => importJson(u, b.data, { acceptIds: b.acceptIds === true, keep: b.keep, skipTrashed: b.skipTrashed === true }),
    "/api/bot/create": (u, b) => { const file = createBot(u, b.name, b.card); folder.forget(u.root, file); return { file }; },
    "/api/bot/card": (u, b) => ({ path: cardFromBot(u, b.file, typeof b.trashed === "string" ? b.trashed : undefined) }),
    "/api/bot/save": (u, b): BotSaved => ({ hash: saveBot(u, b.file, b.hash, b.fields), library: keepInLibrary(u, b.file) }),
    "/api/bot/image": (u, b): Omit<BotSaved, "hash"> => { setBotImage(u, b.file, b.png); return { library: keepInLibrary(u, b.file) }; },
    "/api/bot/remove": (u, b) => { removeBot(u, b.file, b.hash); return {}; },
    "/api/bot/restore": (u, b) => ({ file: restoreBot(u, b.file) }),
    "/api/bot/export/options": (u, b) => exportOptions(u, b.file),
    "/api/bot/export": (u, b) => exportBot(u, b.file, b.withLorebook === true, b.chain === true, typeof b.ownCard === "string" ? b.ownCard : undefined, b.withOff === true, shareAs(u)),
    "/api/bot/janitor": (u, b) => botForJanitor(u, String(b.file)),
    "/api/library/save": (u, b) => folder.saveBot(u, libraryFileOf(u, b.file, b.withOff === true, shareAs(u)), { withOff: b.withOff === true }),
    "/api/character/add": (u, b) => { const added = addCharacter(u, characterOf(b), { lore: b.lore === true, flat: b.flat === true }); folder.forget(u.root, added.file); return added; },
    "/api/world-info/add": (u, b) => ({ cards: addWorldInfo(u, readWorldInfo(b.data), b.skipTwins === true) }),
    "/api/notes/look": (u, b) => lookAtNotes(u, b),
    "/api/notes/add": (u, b) => addMarkdownNotes(u, b),
    "/api/page": (u) => readPage(u),
    "/api/page/save": (u, b) => savePage(u, b.hash, b.choices),
    "/api/page/picture/add": (u, b) => ({ file: addPicture(u, b.name, b.jpeg) }),
    "/api/page/picture/remove": (u, b) => { removePicture(u, b.file); return {}; },
    "/api/page/file": (u) => ({ html: pageFile(u) }),
    "/api/backup": (u) => ({ folder: backUp(u) }),
    "/api/backups": (u) => listBackups(u),
    "/api/backup/restore": (u, b) => ({ folder: restoreBackup(u, b.name) }),
    "/api/world/duplicate": (u, b) => fresh(duplicateWorld(u, b.name, b.folder).root),
    "/api/world/delete": (u, b) => deleteWorld(u, b.name, recent),
    "/api/image/style": (u, b) => { saveImageStyle(u, b.style); return {}; },
    "/api/settings": (u, b) => { saveSettings(u, b); return {}; },
  };

  /** The actions that run now: stopping in the middle of one could leave it half done. */
  let working = 0;
  async function handle(req: IncomingMessage, res: ServerResponse) {
    const { remoteAddress, localAddress } = req.socket;
    if (!isAllowed(remoteAddress, localAddress)) {
      const ip = (remoteAddress ?? "").replace(/^::ffff:/, "");
      if (!refused.has(ip) && refused.size < 100) {
        refused.add(ip);
        console.log(`Refused a device: ${ip} (to allow it, open Settings, then Network, and start again)`);
      }
      return refuse(req, res, `This device is not allowed. Its address is ${ip}\nTo allow it, on the computer that runs Lore Builder, open Settings, then Network. Add this address, and start Lore Builder again.`);
    }
    // Other websites open in the same browser must not reach the cards (DNS rebinding, cross-site requests).
    // Rebinding needs a name, so an IP address is safe.
    const host = (req.headers.host ?? "").toLowerCase(), name = host.replace(/:\d+$/, "");
    if (name !== "localhost" && !isIP(name.replace(/^\[(.*)\]$/, "$1")) && !config.hosts.includes(name)) {
      return refuse(req, res, "This name is not allowed. To open Lore Builder under it, add it in Settings, Network, Advanced, on the computer that runs it, and start it again.");
    }
    const { origin } = req.headers;
    // A tunnel answers in https and passes the request on in http.
    if (origin && origin !== `http://${host}` && !(config.hosts.includes(name) && origin === `https://${host}`)) return refuse(req, res, "forbidden");
    const { pathname: path, searchParams } = new URL(req.url ?? "/", "http://localhost");
    // Through a tunnel or a proxy, every visitor looks like this computer.
    const isHere = !config.hosts.includes(name) && !req.headers["x-forwarded-for"] && !req.headers.forwarded && !req.headers["cf-connecting-ip"]
      && deviceFilter(DEFAULTS)(remoteAddress, localAddress);
    if (req.method === "POST" && [actions, worldActions, ownActions, libraryActions, listActions, ownWorldActions].some((all) => Object.hasOwn(all, path))) {
      if (!req.headers["content-type"]?.startsWith("application/json")) return send(res, 415, { error: "JSON expected" });
      const own = { ...ownActions, ...libraryActions, ...listActions }, isOwn = Object.hasOwn(own, path), isOwnWorld = Object.hasOwn(ownWorldActions, path);
      if (isOwnWorld && !isHere) return send(res, 403, { error: "A world can only be published from the computer that runs Lore Builder." });
      if (Object.hasOwn(libraryActions, path) && !isHere) return send(res, 403, { error: "The library can only be published from the computer that runs Lore Builder." });
      if (isOwn && !isHere) return send(res, 403, { error: "The settings can only be changed on the computer that runs Lore Builder." });
      if (path === "/api/quit" && working > 0) return send(res, 409, { error: "Lore Builder is still working on something." });
      const body = await readJson(req), closed = new AbortController();
      res.on("close", () => closed.abort());
      working++;
      try { return send(res, 200, await (isOwn ? own[path]!(body, closed.signal) : Object.hasOwn(actions, path) ? actions[path]!(body)
        : (isOwnWorld ? ownWorldActions : worldActions)[path]!(worldOf(req.headers[WORLD_HEADER]), body, closed.signal))); }
      finally { working--; }
    }
    if (req.method !== "GET") return send(res, 404, { error: "not found" });
    if (path === "/api/home") return send(res, 200, home());
    if (path === "/api/worlds") return send(res, 200, { worlds: listWorlds(recent), deleted: listDeleted(recent), folder: defaultFolder(), withRepo: worldFolders(recent).filter((root) => publisher.ownRepo(root) || config.git_repo), hasLibrary: config.library_repo !== "", withBots: [...new Set(folder.list().images.flatMap((i) => (i.isOurs && i.bot ? [i.bot.root] : [])))], isHere } satisfies WorldsPage);
    if (path === "/api/library") {
      refreshLibrary();
      const { images, others } = folder.list();
      const view: LibraryPage = { folder: folder.root, images, others, missing: missingBots(), trashed: folder.trash().length, repo: config.library_repo, libraries: libraries.list(), isHere };
      return send(res, 200, view);
    }
    if (path === "/api/state") {
      const universe = worldOf(req.headers[WORLD_HEADER]);
      let backup: string | undefined;
      if (searchParams.has("opening")) {
        backup = upgrade(universe);
        addMissingLists(universe);
        recent.add(universe.root);
      }
      const result: State = { ...state(universe), deleted: listDeleted(recent), deletedImages: folder.trash(), ai: { ready: ai.view().ready, canSetUp: isHere }, git: gitOf(universe), debug: dev || config.debug, experiments: isExperimental(), ...(apartFolder() && { apart: apartFolder() }), hasExampleChat: exampleChat(universe) !== undefined };
      return send(res, 200, backup ? { ...result, backup } : result);
    }
    if (path === "/api/library/small") {
      const small = await remote.small(searchParams.get("id"), searchParams.get("path"));
      if (!small) return send(res, 404, { error: "not found" });
      res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=604800", "X-Content-Type-Options": "nosniff" });
      return void res.end(small);
    }
    if (path === "/api/library/image") {
      const id = searchParams.get("id"), at = searchParams.get("path"), image = library.image(id, at) ?? onGit.image(id, at) ?? await remote.image(id, at);
      if (!image) return send(res, 404, { error: "This library is no longer open. Open it again." });
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
      return void res.end(image);
    }
    if (path === "/api/library/file") { // its address has the id of its content, so it never changes
      const image = folder.read(searchParams.get("file"));
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
      return void res.end(image);
    }
    if (path === "/api/bot/image") { // shown by an <img>, which cannot send a header
      const image = imagePath(worldOf(encodeURIComponent(searchParams.get("world") ?? "")), searchParams.get("file") ?? "");
      if (!existsSync(image)) return send(res, 404, { error: "not found" });
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
      return void res.end(readFileSync(image));
    }
    if (path === "/api/card/image") { // its address has its version
      const universe = worldOf(encodeURIComponent(searchParams.get("world") ?? "")), card = searchParams.get("path") ?? "", image = universe.paths().includes(card) ? cardImagePath(universe, card) : undefined;
      if (image === undefined) return send(res, 404, { error: "not found" });
      const type = image.slice(image.lastIndexOf(".") + 1).toLowerCase();
      res.writeHead(200, { "Content-Type": `image/${type === "jpg" ? "jpeg" : type}`, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" });
      return void res.end(readFileSync(image));
    }
    if (path === "/api/page/picture") {
      const file = searchParams.get("file") ?? "", picture = picturePath(worldOf(encodeURIComponent(searchParams.get("world") ?? "")), file);
      if (!existsSync(picture)) return send(res, 404, { error: "not found" });
      res.writeHead(200, { "Content-Type": /\.png$/i.test(file) ? "image/png" : "image/jpeg", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
      return void res.end(readFileSync(picture));
    }
    if (path === "/api/events") {
      const universe = worldOf(encodeURIComponent(searchParams.get("world") ?? ""));
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      res.write("data: change\n\n");
      listeners.set(res, { universe, last: signature(universe) });
      req.on("close", () => listeners.delete(res));
      return;
    }
    const page = Object.hasOwn(STATIC, path) ? STATIC[path] : undefined;
    if (!page || !existsSync(page[0])) return send(res, 404, { error: "not found" });
    res.writeHead(200, {
      "Content-Type": `${page[1]}; charset=utf-8`, "Cache-Control": "no-cache",
      "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
    });
    const content = readFileSync(page[0]);
    // Written by the server, so that a screenshot shows it even if the page itself is broken.
    res.end(path === "/" ? content.toString().replace("{{version}}", version) : content);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e: Error) => {
      const status = e instanceof ConflictError ? 409 : e instanceof NoWorldError ? 404 : e instanceof LoreError ? 400 : 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) send(res, status, { error: e.message, ...(e instanceof GitError && e.reason && { reason: e.reason }), ...(e instanceof NotPublicError && { reason: "git" }) });
    });
  });
  server.on("close", () => clearInterval(timer));
  return server;
}

function openInBrowser(url: string) {
  const [command, ...args] = process.platform === "win32" ? ["explorer.exe", url]
    : process.platform === "darwin" ? ["open", url] : ["xdg-open", url];
  // On failure the address is still printed in the window.
  spawn(command!, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

/** The copy of Lore Builder that already runs on the port, if it is one. */
async function otherCopy(address: string, port: number): Promise<Partial<Home> | undefined> {
  try {
    const res = await fetch(`http://${address}:${port}/api/home`, { signal: AbortSignal.timeout(1000) });
    const other = (await res.json()) as Partial<Home>;
    return other.app === "lore-builder" ? other : undefined;
  } catch { return undefined; }
}

/** Asks another copy to stop, and waits until it has. The versions before 0.5 cannot be asked, and one that is busy refuses. */
async function stopCopy(address: string, port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://${address}:${port}/api/quit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(2000) });
    if (!res.ok) return false;
    for (let i = 0; i < 30; i++) {
      await new Promise((done) => setTimeout(done, 100));
      if (!await otherCopy(address, port)) return true;
    }
  } catch { /* it stays */ }
  return false;
}

const PORTS_TO_TRY = 10;

/** The addresses of this computer on its networks, without those of virtual machines and containers. */
const ownAddresses = () => Object.entries(networkInterfaces())
  .filter(([name]) => !/^(docker|br-|veth|virbr|vEthernet)/.test(name))
  .flatMap(([, list]) => list ?? []).filter((a) => !a.internal && a.family === "IPv4").map((a) => a.address);

const inUrl = (ip: string) => isIP(ip) === 6 ? `[${ip}]` : ip;

/** Starts the editor on `universe`, or else on the last world used, or else on the start screen. */
export function start(universe: Universe | undefined, config: Config, port: number, openBrowser: boolean, files: Files, lastPort = port + PORTS_TO_TRY) {
  const recent = new RecentWorlds(), server = createLoreServer(recent, config, { ...files, quit: () => {
    console.log("Another copy of Lore Builder was started, and takes over. This one stops.");
    setTimeout(() => process.exit(0), 100); // once it has answered
  } });
  const root = universe?.root ?? recent.list()[0]?.root;
  const address = config.listen ? config.address : "127.0.0.1", everywhere = address === "0.0.0.0" || address === "::";
  // Listening on one network only, the editor does not answer on localhost.
  const here = everywhere || address === "127.0.0.1" ? "localhost" : inUrl(address);
  const announce = (p: number) => {
    console.log(`\n  Lore Builder ${version}\n  Address: http://${here}:${p}\n${root ? `  World:   ${root}\n` : ""}${apartFolder() ? `  Folder:  ${apartFolder()}, apart from your usual worlds and settings\n` : ""}  Settings: ${resolve(files.configFile)}\n`);
    if (openBrowser) openInBrowser(`http://${here}:${p}/${root ? `?world=${encodeURIComponent(root)}` : ""}`);
  };
  const announceNetwork = (p: number) => {
    const urls = (everywhere ? ownAddresses() : [inUrl(address)]).map((ip) => `http://${ip}:${p}`);
    console.log(`On another device, open ${urls.join(" or ") || "the address of this computer"}`);
    console.log(config.whitelist.length ? `Allowed devices: ${config.whitelist.join(", ")}\n`
      : "No device is allowed yet, so every other one is refused. It will show its address, to add in Settings, then Network.\n");
  };
  server.on("error", async (e: NodeJS.ErrnoException) => {
    server.emit("close"); // stops watching the files
    if (e.code === "EADDRNOTAVAIL") { console.error(`${address} is not an address of this computer: change address in ${files.configFile}.`); process.exit(1); }
    if (e.code !== "EADDRINUSE") { console.error(e.message); process.exit(1); }
    const other = await otherCopy(here, port);
    // A copy with other worlds and settings is left alone. One from before --folder has the usual ones.
    const isOther = other?.defaultFolder !== undefined && other.defaultFolder !== defaultFolder();
    if (!isOther && other?.version === version && other.build === BUILD) {
      announce(port);
      console.log("It was already running. If you changed its settings, stop it in its own window, then start it again.");
    } else if (other && !isOther && await stopCopy(here, port)) {
      console.log(`Another copy of Lore Builder (${other.version}) was running. It was stopped, and this one takes its place. Reload the pages that are still open.`);
      start(universe, config, port, openBrowser, files, lastPort);
    } else if (port < lastPort) {
      if (isOther) console.log(`\nLore Builder already runs at http://${here}:${port}, with the worlds of ${other.defaultFolder}. This one uses the next address:`);
      else if (other) console.log(`\nAnother copy of Lore Builder (${other.version}) still runs at http://${here}:${port}. It is not this one: close its window, or press Ctrl+C there.\nThis one uses the next address:`);
      start(universe, config, port + 1, openBrowser, files, lastPort);
    } else { console.error(`Ports up to ${port} are already in use, try another one: port in ${files.configFile}.`); process.exit(1); }
  });
  server.listen(port, address, () => {
    const { port: actual } = server.address() as { port: number };
    announce(actual);
    if (config.listen) announceNetwork(actual);
    console.log("Keep this window open while you work. To stop, close it or press Ctrl+C.");
  });
}
