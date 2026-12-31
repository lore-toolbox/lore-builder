/**
 * Publishes a world to a git repo, with the git of this computer. The world stays where it is, without a .git folder:
 * the tool has its own copy of the repo, and only reads and writes there the files of the world.
 * A repo can hold several worlds, one per folder, or only one, at its root.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { backUp } from "./backup.js";
import { compare, LoreError, parseCard, sameValue } from "./card.js";
import { linksOf } from "./links.js";
import { DRAFTS, topOf } from "./tree.js";
import { git, type GitOptions } from "./git.js";
import { contentId, describe, type Identified, type Images, imagesIn, type LibraryImage, matchImages, MAX_IMAGE } from "./library.js";
import { dateText, formatIndex, INDEX, type IndexEntry, isThumbnail, readIndex, thumbnailPath } from "./library-index.js";
import { isShelf, type Move, nameHere, ownFolder, PICTURES, type RepoFiles, Shelves, titleOf, worldIn } from "./library-layout.js";
import { formatPageList, type ListedPage, PAGE_LIST, type PageInRepo, plain, readPageList } from "./library-pages.js";
import { folderName, shortName } from "./names.js";
import { libraryPageOf, missingOnPage, README_PICTURES, readmeOf } from "./page.js";
import { galleryReadme, isOurReadme, pageWithBots, README, sealed, type ShownBot, type ShownWorld, worldReadme } from "./readme.js";
import { checkRepo, webAddress } from "./repo-address.js";
import { settingsFolder } from "./settings-folder.js";
import { thumbnailOf } from "./thumbnail.js";
import { type Universe, writeAtomic } from "./universe.js";
import { isBotFile, isDraftFile, isDraftImage, isDraftNotes, isNotesFile, isWorldFile, onDisk, worldFiles } from "./world-files.js";

export type Visibility = "public" | "private" | "unknown";

/** What is remembered about a world in a repo. */
interface Published {
  /** Its folder in the repo. Empty: at the root. */
  folder: string;
  /** The state of the repo that this world had last. */
  commit: string;
  bots: boolean; drafts: boolean; /** Missing: before version 0.7. */ notes?: boolean; visibility: Visibility;
}
interface Known { /** Its own repo, instead of the one of the settings. */ repo?: string; published?: Record<string, Published>; }

/** What the page chooses. Without a choice, the last one, or a careful one. */
export interface PublishOptions { folder?: string; bots?: boolean; drafts?: boolean; notes?: boolean; /** For the files that changed on both sides: take those of this computer. */ keepMine?: boolean }
/** Who signs the changes. An empty field has the value of git. */
export interface Signer { name: string; email: string }
export interface Change { path: string; kind: "added" | "changed" | "removed" }
export interface PublishPlan {
  repo: string;
  /** Where to see it on the web, if known. */
  web?: string;
  folder: string;
  /** Whether the folder can still be chosen: the world was never published to this repo. */
  isNew: boolean;
  visibility: Visibility;
  /** The name and email that go with the changes. Undefined if git does not know them and none was chosen. */
  signer?: Signer;
  bots: boolean; drafts: boolean; /** The private notes of the cards. */ notes: boolean;
  /** How many this world has. */
  botCount: number; draftCount: number; notesCount: number;
  /** The cards that go there with a link to a draft that does not. */
  toDrafts: string[];
  /** What the repo gets, and what this computer gets from it. */
  outgoing: Change[]; incoming: Change[];
  /** The files that changed on both sides, in a way that cannot be put together. */
  conflicts: string[];
  /** The README made from the page of the world. `theirs`: there is one that someone wrote, which stays. `incomplete`: something on the page is not here, so it stays too. Missing if there is none. */
  readme?: "ours" | "theirs" | "incomplete";
  /** Whether the folder has another world, or this one published from elsewhere: it would be replaced. */
  replaces: boolean;
  /** Identifies this plan, so that only what was shown is sent. */
  id: string;
}
export interface PublishResult { sent: number; received: number; /** The copy made before changing the world. */ backup?: string; web?: string }

/** What goes to the repo of the library: one image, with its world inside. */
export interface LibraryPlan {
  repo: string; web?: string; visibility: Visibility; signer?: Signer;
  path: string;
  /** `same`: the repo already has it as it is. */
  kind: "added" | "changed" | "same";
  /** Its former path in the repo, which goes away. */
  was?: string;
  /** The former name of the folder of its world, which moves with everything in it. */
  folderWas?: string;
  size: number;
  /** The README of the repo, with a small picture of each image. `theirs`: someone wrote it, so it stays. */
  gallery: "ours" | "theirs";
  id: string;
}
/** The image of a bot, and the name it should have. */
export interface LibraryFile { bot: string; name: string; image: Buffer }
/** Where an image of this computer is in the repo, and the id of what is there. */
export interface OnGit { path: string; id: string; /** Whether there is nothing to update. */ isSame: boolean }
/** The repo of the library, next to the images of this computer. */
export interface LibraryState {
  repo: string; web?: string; visibility: Visibility; signer?: Signer;
  /** By file. Those that are not on git are missing. */
  images: Record<string, OnGit>;
  /** Whether what is made from the images, such as the list and the README files, does not match them. An earlier version of the tool can have published last. */
  isBehind: boolean;
  /** What is not in the folder of its world, and where it goes: an earlier version of the tool, or someone, put it there. Nothing else can be sent before. */
  moves: Move[]; /** Identifies these moves. */ movesId: string;
  /** The pages of worlds. `root` is missing if the world is not on this computer. */
  pages: { folder: string; name: string; /** The id of its list. */ id: string; root?: string; isSame?: boolean; /** Why it cannot be made now. */ problem?: string }[];
}

/** A world with the id that its images have. */
export interface IdentifiedWorld { id: string; universe: Universe }
/** What sending the page of a world to the repo of the library does. */
export interface PagePlan {
  repo: string; web?: string; visibility: Visibility; signer?: Signer;
  folder: string; kind: "added" | "changed" | "same";
  /** Its former folder, which goes away. */
  was?: string;
  /** By name in the folder. */
  changes: Change[];
  /** `theirs`: someone wrote it, so it stays. */
  readme: "ours" | "theirs"; gallery: LibraryPlan["gallery"];
  /** How many images of the repo hold this world, with its cards. */
  images: number;
  id: string;
}

/** The path of each file, from the folder of the world, with the id of its content in git. */
type Tree = Map<string, string>;

/** An image of the repo, with what it holds. */
type Found = Identified & { image: LibraryImage };
const MAX_README = 1_000_000, MAX_INDEX = 10_000_000;

const movesId = (tip: string, moves: Move[]) => createHash("sha256").update(JSON.stringify([tip, moves])).digest("hex").slice(0, 16);

/** What to change in a repo to go from some files to others. */
const differences = (from: RepoFiles, to: RepoFiles) => [...new Set([...from.keys(), ...to.keys()])]
  .filter((p) => from.get(p)?.id !== to.get(p)?.id).map((p) => [p, to.get(p)?.id] as const);

/** The repo must first get its new layout, which only happens when asked. */
export class LayoutError extends LoreError {}

const isText = (path: string) => /\.(md|yaml)$/.test(path);
const isReadmeFile = (path: string) => path === README || path.startsWith(README_PICTURES);

function changes(from: Tree, to: Tree): Change[] {
  return [...new Set([...from.keys(), ...to.keys()])].sort(compare).flatMap((path): Change[] => {
    const a = from.get(path), b = to.get(path);
    return a === b ? [] : [{ path, kind: a === undefined ? "added" : b === undefined ? "removed" : "changed" }];
  });
}

/** Whether anyone can read the repo: asks for it without signing in. */
export async function visibilityOf(repo: string): Promise<Visibility> {
  const web = webAddress(repo);
  if (!web) return "unknown";
  try {
    const res = await fetch(`${web.replace(/\/+$/, "")}/info/refs?service=git-upload-pack`, { signal: AbortSignal.timeout(10_000), headers: { "User-Agent": "git/lore-builder" } });
    await res.body?.cancel();
    if (res.ok && res.headers.get("content-type")?.includes("git-upload-pack")) return "public";
    return [401, 403, 404].includes(res.status) ? "private" : "unknown";
  } catch { return "unknown"; }
}

/** The repo of each world, and the copies of the repos, in the folder of the tool. Nothing of it is in the worlds, which are shared. */
export class Publisher {
  /** Chosen in the settings of the tool. */
  signer: Signer = { name: "", email: "" };
  /** The last thing asked of each repo. The next one waits for it: two at once would mix up the copy. */
  private readonly turns = new Map<string, Promise<unknown>>();
  constructor(private readonly home = settingsFolder(), private readonly look = visibilityOf) {}

  private get file() { return join(this.home, "git.json"); }
  private read(): Record<string, Known> {
    try {
      const worlds = JSON.parse(readFileSync(this.file, "utf8"))?.worlds;
      return worlds && typeof worlds === "object" ? worlds : {};
    } catch { return {}; } // missing or damaged: every world is as if never published
  }
  private change(root: string, next: (known: Known) => Known | undefined) {
    const worlds = this.read(), known = next(worlds[root] ?? {});
    if (known) worlds[root] = known;
    else delete worlds[root];
    writeAtomic(this.file, JSON.stringify({ worlds }, null, 2) + "\n");
  }

  ownRepo(root: string): string { return this.read()[root]?.repo ?? ""; }
  setOwnRepo(root: string, repo: unknown) {
    const checked = checkRepo(repo);
    if (checked === this.ownRepo(root)) return;
    this.change(root, ({ repo: _, ...known }) => ({ ...known, ...(checked && { repo: checked }) }));
  }
  /** For a new world, in a folder where there was another one. */
  forget(root: string) { if (this.read()[root]) this.change(root, () => undefined); }

  /** The name and email of git. A field that git does not know is empty. */
  async gitSigner(): Promise<Signer> {
    // Asked in a copy of a repo if there is one, because git can have rules for its folder.
    const repos = join(this.home, "repos"), copy = existsSync(repos) ? readdirSync(repos).find((d) => existsSync(join(repos, d, "HEAD"))) : undefined;
    const from = copy ? ["--git-dir", join(repos, copy), "config"] : ["config", "--global", "--includes"];
    const ask = async (key: string) => {
      try { return (await git([...from, "--get", key], { accept: (c) => c < 2 })).out.toString().trim(); }
      catch { return ""; } // git is missing: publishing says so
    };
    const [name, email] = await Promise.all([ask("user.name"), ask("user.email")]);
    return { name, email };
  }

  /** What publishing would do now. Changes nothing in the world nor in the repo. */
  plan(universe: Universe, defaultRepo: string, options: PublishOptions = {}, signal?: AbortSignal): Promise<PublishPlan> {
    return this.with(universe, defaultRepo, async (copy, world) => (await prepare(copy, world, options, signal)).plan);
  }

  /** Does what a plan said. Refuses if something changed since. */
  publish(universe: Universe, defaultRepo: string, options: PublishOptions, id: string, note = ""): Promise<PublishResult> {
    return this.with(universe, defaultRepo, async (copy, world) => {
      const { plan, merged, local, tip, branch, withReadme } = await prepare(copy, world, options);
      if (plan.id !== id) throw new LoreError("The world or the repo changed in the meantime. Look at what goes out again, then publish.");
      if (plan.outgoing.length && !plan.signer) throw new LoreError("Choose the name and email that sign the changes first.");
      if (plan.conflicts.length) throw new LoreError("Some files changed on both sides. Nothing was sent.");
      // On Windows and Mac, two names can be the same file.
      const taken = plan.incoming.find((c) => c.kind === "added" && existsSync(onDisk(universe, c.path)));
      if (taken) throw new LoreError(`The repo has a new file with the name of one that is here: ${taken.path}. Rename one of them.`);
      // A card must not be lost if something fails half way, so it is all read first.
      const incoming = await Promise.all(plan.incoming.map(async ({ path }) => ({ path, content: merged.has(path) ? await copy.blob(merged.get(path)!) : undefined })));
      let commit = tip;
      if (plan.outgoing.length) {
        const tree = await copy.write(tip, plan.folder, merged, withReadme);
        const message = String(note ?? "").trim() || `Update ${universe.name}`;
        // No branch keeps it before the repo has it: after a refusal, the next one is made anew from `tip`.
        commit = (await copy.git(["commit-tree", tree, ...(tip ? ["-p", tip] : []), "-F", "-"], { input: message + "\n" })).toString().trim();
        await copy.git(["push", "--quiet", copy.repo, `${commit}:refs/heads/${branch}`]);
      }
      let backup: string | undefined;
      if (incoming.length) {
        // Until it is noted below, the next time puts both sides together again: nothing is lost by stopping here.
        if (!sameValue([...await copy.hashes(universe, [...local.keys()])], [...local])) throw new LoreError("Your changes were sent, but the world changed in the meantime, so those of the repo were not brought here. Publish again to get them.");
        backup = backUp(universe);
        for (const { path, content } of incoming) {
          if (content) writeAtomic(onDisk(universe, path), content);
          else rmSync(onDisk(universe, path), { force: true });
        }
      }
      const { folder, bots, drafts, notes, visibility } = plan;
      if (commit) this.change(universe.root, (known) => ({ ...known, published: { ...known.published, [copy.repo]: { folder, commit, bots, drafts, notes, visibility } } }));
      return { sent: plan.outgoing.length, received: incoming.length, ...(backup && { backup }), ...(plan.web && { web: plan.web }) };
    });
  }

  /** What is in the repo of the library, compared with the images of this computer. `others` are only in the repo, with their ids. */
  libraryState(library: string, local: Identified[], signal?: AbortSignal, worlds: IdentifiedWorld[] = []): Promise<{ state: LibraryState; others: Images; ids: Record<string, string>; dates: Record<string, number> }> {
    return this.open(library, async (copy) => {
      const [{ tip }, visibility, signer] = await Promise.all([copy.fetch(signal), copy.look(copy.repo), signerOf(copy)]);
      const files = await copy.files(tip), remote = await this.identify(copy, files), matches = matchImages(local, remote), web = webAddress(copy.repo)?.replace(/\.git$/, "");
      const { last: dates } = await copy.dates(tip), { files: after, moves } = await this.tidy(copy, files, remote);
      await this.addAround(copy, after, await this.identify(copy, after), tip, remote);
      const pages: LibraryState["pages"] = [], found = await this.pagesIn(copy, after), former = await this.pagesIn(copy, files);
      for (const page of found.filter((p, i) => found.findIndex((q) => q.world === p.world) === i)) {
        const at = former.find((p) => p.world === page.world)!, known = { folder: at.folder, name: page.name, id: files.get(`${at.folder}/${PAGE_LIST}`)!.id }, here: LibraryState["pages"] = [];
        // A world can have a copy with the same id: the one that matches the page wins.
        for (const { universe } of worlds.filter((w) => w.id === page.world)) {
          try { here.push({ ...known, root: universe.root, isSame: differences(after, (await this.placePage(copy, after, { id: page.world, universe })).after).length === 0 }); }
          catch (e) { if (!(e instanceof LoreError)) throw e; here.push({ ...known, root: universe.root, problem: e.message }); }
        }
        pages.push(here.find((p) => p.isSame) ?? here[0] ?? known);
      }
      const matched = new Set([...matches.values()].map((m) => m.path)), idOf = new Map(local.map((l) => [l.path, l.id])), others: Images = [], ids: Record<string, string> = {};
      for (const { path, id } of remote) if (!matched.has(path)) { others.push([path, await copy.blob(id)]); ids[path] = id; }
      return {
        others: imagesIn(others), ids, dates,
        state: {
          repo: copy.repo, ...(web && { web }), visibility, ...(signer && { signer }),
          isBehind: !moves.length && differences(files, after).length > 0, pages, moves, movesId: movesId(tip, moves),
          images: Object.fromEntries([...matches].map(([file, { path, id }]) => [file, { path, id, isSame: idOf.get(file) === id }])),
        },
      };
    });
  }

  /** What sending an image to the repo of the library would do now. `local` are all those of this computer. Changes nothing in the repo. */
  libraryPlan(library: string, file: Omit<LibraryFile, "bot">, local: Identified[], signal?: AbortSignal): Promise<LibraryPlan> {
    return this.open(library, async (copy) => (await this.prepareImage(copy, file, local, signal)).plan);
  }

  /** Sends the image as a plan said. Refuses if something changed since. */
  publishImage(library: string, file: Omit<LibraryFile, "bot">, local: Identified[], id: string): Promise<{ web?: string }> {
    return this.open(library, async (copy) => {
      const { plan, files, tip, branch } = await this.prepareImage(copy, file, local);
      if (plan.id !== id) throw new LoreError("The image or the repo changed in the meantime. Look at what goes out again, then publish.");
      if (plan.kind !== "same" || plan.was) {
        await copy.send(tip, branch, files, `${plan.kind === "added" ? "Add" : "Update"} ${titleOf(plan.path)}`, plan.signer);
      }
      return plan.web ? { web: plan.web } : {};
    });
  }

  /** Takes an image off the repo, if it is still the one that was shown. It stays in the history. */
  removeImage(library: string, path: string, id: string): Promise<void> {
    return this.open(library, async (copy) => {
      const [{ tip, branch }, signer] = await Promise.all([copy.fetch(), signerOf(copy)]), files = await copy.files(tip), there = files.get(path);
      if (!there) return; // already done, maybe from another computer
      if (there.id !== id) throw new LoreError("This image changed on git in the meantime. Open the library again to see it.");
      const { files: after, images } = await this.inOrder(copy, files);
      after.delete(path);
      await this.addAround(copy, after, await this.identify(copy, after), tip, images);
      await copy.send(tip, branch, differences(files, after), `Remove ${titleOf(path)}`, signer);
    });
  }

  /** What sending the page of a world would do now. Changes nothing in the repo, nor in the world. */
  pagePlan(library: string, world: IdentifiedWorld, signal?: AbortSignal): Promise<PagePlan> {
    return this.open(library, async (copy) => (await this.preparePage(copy, world, signal)).plan);
  }

  /** Sends the page as a plan said. Refuses if something changed since. */
  publishPage(library: string, world: IdentifiedWorld, id: string): Promise<void> {
    return this.open(library, async (copy) => {
      const { plan, files, tip, branch } = await this.preparePage(copy, world);
      if (plan.id !== id) throw new LoreError("The page or the repo changed in the meantime. Look at what goes out again, then publish.");
      if (files.length) await copy.send(tip, branch, files, `${plan.kind === "added" ? "Add" : "Update"} the page of ${world.universe.name}`, plan.signer);
    });
  }

  /** Takes a page off the repo, if it is still the one that was shown. What someone added or changed in its folder stays. */
  removePage(library: string, folder: string, id: string): Promise<void> {
    return this.open(library, async (copy) => {
      const [{ tip, branch }, signer] = await Promise.all([copy.fetch(), signerOf(copy)]), files = await copy.files(tip), isThere = (await this.pagesIn(copy, files)).some((p) => p.folder === folder);
      if (!isThere) return; // already done, maybe from another computer
      const list = `${folder}/${PAGE_LIST}`;
      if (files.get(list)!.id !== id) throw new LoreError("This page changed on git in the meantime. Open the library again to see it.");
      const { files: after, images } = await this.inOrder(copy, files), page = (await this.pagesIn(copy, after)).find((p) => p.folder === folder)!;
      this.dropOurs(after, page);
      after.delete(list);
      if (await this.isOurs(copy, after, `${folder}/${README}`, "page")) after.delete(`${folder}/${README}`);
      await this.addAround(copy, after, await this.identify(copy, after), tip, images);
      await copy.send(tip, branch, differences(files, after), `Remove the page of ${page.name}`, signer);
    });
  }

  /** The pages of worlds in a repo. */
  private async pagesIn(copy: Copy, files: RepoFiles): Promise<PageInRepo[]> {
    const found: PageInRepo[] = [];
    for (const [path, { id, size }] of files) {
      if (!path.endsWith(`/${PAGE_LIST}`) || size > MAX_README) continue;
      const page = readPageList(path.slice(0, -PAGE_LIST.length - 1), (await copy.blob(id)).toString("utf8"));
      if (page) found.push(page);
    }
    return found.sort((a, b) => compare(a.folder, b.folder));
  }

  /** Removes the files of a page, but not those that someone changed since. */
  private dropOurs(files: RepoFiles, { folder, files: ours }: Pick<PageInRepo, "folder" | "files">) {
    for (const [name, id] of Object.entries(ours)) if (files.get(`${folder}/${name}`)?.id === id) files.delete(`${folder}/${name}`);
  }

  /** Whether a README was made here, and nobody changed it since. */
  private async isOurs(copy: Copy, files: RepoFiles, path: string, kind: "page" | "library") {
    const there = files.get(path);
    return there !== undefined && there.size < MAX_README && isOurReadme((await copy.blob(there.id)).toString("utf8"), kind);
  }

  /** The repo with each world in its folder, and what moves for that. The rest that is made from the images is not up to date yet. */
  private async tidy(copy: Copy, there: RepoFiles, images: Found[]): Promise<{ files: RepoFiles; moves: Move[] }> {
    const files: RepoFiles = new Map(there), moves: Move[] = [], ours = new Set<string>();
    for (const page of (await this.pagesIn(copy, files)).filter((p) => p.isFormer)) {
      // As version 0.7.0 made it: the pictures were next to the README.
      const start = `${page.folder}/`, listed: Record<string, string> = {}, moved: [from: string, to: string][] = [];
      for (const [name, id] of Object.entries(page.files)) {
        if (name.includes("/")) { listed[name] = id; continue; }
        const file = files.get(start + name);
        if (file?.id !== id) continue; // someone changed it: it is theirs now
        const dot = name.lastIndexOf("."), base = `${PICTURES}${/\.png$/i.test(name) ? "portrait-" : ""}${name.slice(0, dot)}`, end = name.slice(dot);
        let to = base + end;
        for (let n = 2; (files.get(start + to)?.id ?? id) !== id; n++) to = `${base}-${n}${end}`;
        files.delete(start + name);
        files.set(start + to, file);
        listed[to] = id;
        moved.push([name, to]);
        moves.push({ from: start + name, to: start + to });
      }
      if (moved.length && await this.isOurs(copy, files, start + README, "page")) {
        const text = (await copy.blob(files.get(start + README)!.id)).toString("utf8").replace(/\r\n?/g, "\n").replace(/\n<!-- Made by Lore Builder .+ -->\s*$/, "");
        const content = Buffer.from(sealed(moved.reduce((t, [name, to]) => t.replaceAll(`](${encodeURIComponent(name)})`, () => `](${to.split("/").map(encodeURIComponent).join("/")})`), text), "page"));
        files.set(start + README, { id: await copy.store(content), size: content.length });
      }
      await this.writePageList(copy, files, page.folder, { ...page, files: listed });
    }
    for (const { path } of images) { const own = ownFolder(path); if (own !== undefined && await this.isOurs(copy, files, `${own}/${README}`, "library")) ours.add(`${own}/${README}`); }
    moves.push(...new Shelves(files, images, await this.pagesIn(copy, files)).arrange((path) => ours.has(path)));
    return { files, moves };
  }

  private async writePageList(copy: Copy, files: RepoFiles, folder: string, { world, name, files: listed }: Pick<PageInRepo, "world" | "name" | "files">) {
    const list = Buffer.from(formatPageList({ world, name, files: Object.fromEntries(Object.entries(listed).sort(([a], [b]) => compare(a, b))) }));
    files.set(`${folder}/${PAGE_LIST}`, { id: await copy.store(list), size: list.length });
  }

  /** The repo, ready to be changed. Refuses if something has to move first. */
  private async inOrder(copy: Copy, there: RepoFiles) {
    const images = await this.identify(copy, there), { files, moves } = await this.tidy(copy, there, images);
    if (moves.length) throw new LayoutError("Some files of this repo are not in the folder of their world yet. Open My library…, and look at what moves first.");
    return { files, images };
  }

  /** Puts everything in the folder of its world, in one change: all of it is done, or nothing. Refuses if the repo changed since the moves were shown. */
  arrangeLibrary(library: string, id: string): Promise<void> {
    return this.open(library, async (copy) => {
      const [{ tip, branch }, signer] = await Promise.all([copy.fetch(), signerOf(copy)]), there = await copy.files(tip), images = await this.identify(copy, there), { files, moves } = await this.tidy(copy, there, images);
      if (!moves.length) return; // already done, maybe from another computer
      if (movesId(tip, moves) !== id) throw new LoreError("The repo changed in the meantime. Open the library again to see what moves.");
      await this.addAround(copy, files, await this.identify(copy, files), tip, images);
      await copy.send(tip, branch, differences(there, files), "Give each world its own folder", signer);
    });
  }

  /** The repo with the page of a world as it is now. What someone added in its folder stays, and follows it. */
  private async placePage(copy: Copy, there: RepoFiles, { id: world, universe }: IdentifiedWorld) {
    const after: RepoFiles = new Map(there), pages = await this.pagesIn(copy, after), page = pages.find((p) => p.world === world);
    const { folder, was } = new Shelves(after, await this.identify(copy, after), pages).settle(world, universe.name), start = `${folder}/`, listed: Record<string, string> = {};
    if (page) this.dropOurs(after, { folder, files: page.files });
    const taken = new Map([...after].filter(([p]) => p.startsWith(start)).map(([p, { id }]) => [plain(p.slice(start.length)), id])), files = libraryPageOf(universe, (name) => taken.get(plain(name)));
    const isTheirs = after.has(start + README) && !await this.isOurs(copy, after, start + README, "page") && !await this.isOurs(copy, after, start + README, "library");
    for (const [name, content] of files) {
      if (name === README && isTheirs) continue;
      const id = await copy.store(content);
      after.set(start + name, { id, size: content.length });
      if (name !== README) listed[name] = id;
    }
    await this.writePageList(copy, after, folder, { world, name: universe.name, files: listed });
    await this.addReadmes(copy, after, await this.identify(copy, after), folder);
    return { page, was, folder, after, isTheirs };
  }

  private async preparePage(copy: Copy, world: IdentifiedWorld, signal?: AbortSignal) {
    const [{ branch, tip }, visibility, signer] = await Promise.all([copy.fetch(signal), copy.look(copy.repo), signerOf(copy)]);
    const there = await copy.files(tip), { files: ready, images } = await this.inOrder(copy, there), { page, was, folder, after, isTheirs } = await this.placePage(copy, ready, world);
    // The bots of the world go along with its folder: the plan only tells what changes in it.
    const inside = (files: RepoFiles, of: string): Tree => new Map([...files].flatMap(([p, { id }]) => (p.startsWith(`${of}/`) ? [[p.slice(of.length + 1), id] as const] : [])));
    const changed = changes(inside(there, was ?? folder), inside(after, folder));
    const gallery = await this.addAround(copy, after, await this.identify(copy, after), tip, images), web = webAddress(copy.repo)?.replace(/\.git$/, "");
    const plan: Omit<PagePlan, "id"> = {
      repo: copy.repo, ...(web && { web }), visibility, ...(signer && { signer }), folder, kind: !page ? "added" : changed.length ? "changed" : "same", ...(was !== undefined && { was }),
      changes: changed, readme: isTheirs ? "theirs" : "ours", gallery, images: images.filter((i) => worldIn(i.key) === world.id).length,
    };
    const files = differences(there, after);
    return { plan: { ...plan, id: createHash("sha256").update(JSON.stringify([plan, tip, files.filter(([p]) => p.startsWith(`${folder}/`))])).digest("hex").slice(0, 16) }, files, tip, branch };
  }

  /** Makes the list, the small pictures and the README files match the images again. */
  refreshLibrary(library: string): Promise<void> {
    return this.open(library, async (copy) => {
      const [{ tip, branch }, signer] = await Promise.all([copy.fetch(), signerOf(copy)]), files = await copy.files(tip), { files: after, images } = await this.inOrder(copy, files);
      await this.addAround(copy, after, images, tip, images);
      const changed = differences(files, after);
      if (changed.length) await copy.send(tip, branch, changed, "Update the list of images", signer);
    });
  }

  /** What was found in the images of the repos, by id of their content: they are only read once. */
  private readonly known = new Map<string, ReturnType<typeof describe>>();
  /** The images of a repo that have a character. The pictures of a world that is published there with its files are not of the library. */
  private async identify(copy: Copy, files: RepoFiles): Promise<Found[]> {
    const found: Found[] = [], worlds = [...files.keys()].filter((p) => p.endsWith("/world.yaml")).map((p) => p.slice(0, -"world.yaml".length));
    for (const [path, { id, size }] of files) {
      if (!/\.png$/i.test(path) || size > MAX_IMAGE || worlds.some((w) => path.startsWith(w) && isWorldFile(path.slice(w.length)))) continue;
      if (!this.known.has(id)) this.known.set(id, describe(path, await copy.blob(id)));
      const known = this.known.get(id);
      if (known) found.push({ path, id, key: known.key, file: nameHere(path, known.image), image: { ...known.image, path } });
    }
    return found;
  }

  /** The images that cannot be made smaller. */
  private readonly notSmall = new Set<string>();
  /** Brings what is made from the images up to date with them. `before` are the images of `tip`, the state of the repo until now. */
  private async addAround(copy: Copy, files: RepoFiles, images: Found[], tip: string, before: Found[]): Promise<LibraryPlan["gallery"]> {
    const there = files.get(INDEX), small = new Map<string, string>(), shelves = this.shelvesIn(files, images, await this.pagesIn(copy, files));
    // A file that has this name for another reason stays, and people then get the whole repo.
    const listed = there && there.size < MAX_INDEX ? readIndex((await copy.blob(there.id)).toString("utf8")) : undefined;
    if (!there || listed) {
      const { first, last } = await copy.dates(tip), now = Date.now();
      // An image that is not in the list yet has the dates of its file. One that moved keeps its own.
      const datesOf = ({ path, id, key }: Found) => {
        const isKnown = !key.startsWith("~");
        const was = before.find((b) => b.path === path && b.id === id) ?? before.find((b) => b.id === id) ?? before.find((b) => isKnown && b.key === key) ?? before.find((b) => b.path === path);
        const entry = was && listed?.find((e) => e.path === was.path);
        return {
          added: entry?.added ?? dateText(was ? first[was.path] ?? now : now),
          updated: (entry?.id === id ? entry.updated : undefined) ?? dateText(was?.id === id ? last[was.path] ?? now : now),
        };
      };
      const entries: IndexEntry[] = [], wanted = new Set<string>();
      for (const found of images) {
        const { path, id, key, image } = found, thumbnail = thumbnailPath(id);
        if (!files.has(thumbnail) && !this.notSmall.has(id)) {
          const content = thumbnailOf(await copy.blob(id));
          if (content) files.set(thumbnail, { id: await copy.store(content), size: content.length });
          else this.notSmall.add(id);
        }
        if (files.has(thumbnail)) { small.set(path, thumbnail); wanted.add(thumbnail); }
        entries.push({ ...image, ...datesOf(found), path, id, key, size: files.get(path)!.size, ...(files.has(thumbnail) && { thumbnail }) });
      }
      for (const path of [...files.keys()]) if (isThumbnail(path) && !wanted.has(path)) files.delete(path);
      if (entries.length || shelves.length) { const content = Buffer.from(formatIndex(entries, shelves.flatMap(({ world, name, folder }): ListedPage[] => (world ? [{ world, name, path: folder }] : [])))); files.set(INDEX, { id: await copy.store(content), size: content.length }); }
      else files.delete(INDEX);
    }
    await this.addReadmes(copy, files, images);
    // Its images can be elsewhere in a repo that was not put in order: they then have no folder to lead to.
    const inside = new Set(shelves.flatMap((s) => s.bots.map((b) => b.path))), outside: ShownWorld[] = images.filter((i) => !inside.has(i.path)).map(({ image }) => ({ name: image.world, bots: [image] }));
    const gallery = files.get(README), content = Buffer.from(shelves.length || outside.length ? galleryReadme([...shelves.map(({ name, folder, bots }) => ({ name, folder, bots: bots.map((b) => b.image) })), ...outside], (path) => small.get(path)) : "");
    if (gallery && gallery.id !== contentId(content) && !await this.isOurs(copy, files, README, "library")) return "theirs";
    if (content.length) files.set(README, { id: await copy.store(content), size: content.length });
    else files.delete(README);
    return "ours";
  }

  /** The folders of the worlds, with the name of each one. */
  private shelvesIn(files: RepoFiles, images: Found[], pages: PageInRepo[]) {
    return new Shelves(files, images, pages).list().map((shelf) => {
      const worlds = shelf.bots.map((b) => b.image.world), folder = shelf.folder.slice(shelf.folder.lastIndexOf("/") + 1).replace(/ \d+$/, "");
      // While a world gets another name, some of its bots still have the former one.
      const name = pages.find((p) => p.folder === shelf.folder)?.name ?? worlds.find((w) => shortName(w) === folder) ?? worlds[0] ?? "";
      return { ...shelf, name };
    });
  }

  /** Brings the README of each world up to date with its bots, or only of the one in a folder. Those that someone wrote stay as they are. */
  private async addReadmes(copy: Copy, files: RepoFiles, images: Found[], only?: string) {
    const pages = await this.pagesIn(copy, files), wanted = new Map<string, string>();
    for (const { name, folder, bots } of this.shelvesIn(files, images, pages)) {
      if (only !== undefined && folder !== only) continue;
      const path = `${folder}/${README}`, there = files.get(path), hasPage = pages.some((p) => p.folder === folder);
      const shown = bots.map(({ key, path: at, image }): ShownBot => ({ image, path: at.slice(folder.length + 1), ...(worldIn(key) !== undefined && { file: key.slice(key.indexOf("/") + 1) }) })).sort((a, b) => compare(a.path, b.path));
      if (!hasPage) wanted.set(path, worldReadme(name, shown));
      else if (there && await this.isOurs(copy, files, path, "page")) wanted.set(path, pageWithBots((await copy.blob(there.id)).toString("utf8"), shown));
    }
    for (const path of new Set([...wanted.keys(), ...(only === undefined ? [...files.keys()].filter((p) => p.endsWith(`/${README}`)) : [])])) {
      const text = wanted.get(path), there = files.get(path), content = Buffer.from(text ?? "");
      if (there && there.id === contentId(content)) continue;
      // The page of a world that is published with its files is of another kind, and nothing here asks for it.
      if (there && !await this.isOurs(copy, files, path, "library") && !(text !== undefined && await this.isOurs(copy, files, path, "page"))) continue;
      if (text === undefined) files.delete(path); // its bots are gone
      else files.set(path, { id: await copy.store(content), size: content.length });
    }
  }

  private async prepareImage(copy: Copy, { name, image }: Omit<LibraryFile, "bot">, local: Identified[], signal?: AbortSignal) {
    if (image.length > MAX_IMAGE) throw new LoreError("This image is too large for a library.");
    const [{ branch, tip }, visibility, signer] = await Promise.all([copy.fetch(signal), copy.look(copy.repo), signerOf(copy)]);
    const there = await copy.files(tip), { files: after, images } = await this.inOrder(copy, there), was = matchImages(local, images).get(name)?.path, found = describe(name, image);
    if (!found) throw new LoreError("There is no character inside this image.");
    // The image of another world or bot is never replaced, even with the same name.
    const blob = await copy.store(image), { path, folderWas } = new Shelves(after, images, await this.pagesIn(copy, after)).put(name, found, { id: blob, size: image.length }, was);
    const gallery = await this.addAround(copy, after, await this.identify(copy, after), tip, images);
    const web = webAddress(copy.repo)?.replace(/\.git$/, ""), isMoved = was !== undefined && was !== path;
    const plan: Omit<LibraryPlan, "id"> = {
      repo: copy.repo, ...(web && { web }), visibility, ...(signer && { signer }), path, size: image.length, gallery,
      kind: was === undefined ? "added" : there.get(was)!.id === blob ? "same" : "changed", ...(isMoved && { was }), ...(folderWas !== undefined && { folderWas }),
    };
    const id = createHash("sha256").update(JSON.stringify([plan, tip, blob])).digest("hex").slice(0, 16);
    return { plan: { ...plan, id }, files: differences(there, after), tip, branch };
  }

  private with<T>(universe: Universe, defaultRepo: string, action: (copy: Copy, world: World) => Promise<T>): Promise<T> {
    const own = this.ownRepo(universe.root), repo = own || checkRepo(defaultRepo);
    return this.open(repo, (copy) => action(copy, { universe, isOwn: own !== "" && own !== defaultRepo, known: this.read()[universe.root]?.published?.[repo] }));
  }

  private async open<T>(address: string, action: (copy: Copy) => Promise<T>): Promise<T> {
    const repo = checkRepo(address);
    if (!repo) throw new LoreError("Choose a git repo first, in Settings, Git.");
    const before = this.turns.get(repo), turn = (async () => {
      await before;
      const dir = join(this.home, "repos", `${createHash("sha256").update(repo).digest("hex").slice(0, 16)}.git`);
      if (!existsSync(join(dir, "HEAD"))) {
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        await git(["init", "--quiet", "--bare", dir], { env: { GIT_DEFAULT_HASH: "sha1" } }); // as contentId
      }
      return await action(new Copy(dir, repo, this.look, this.signer));
    })();
    const done = turn.catch(() => {}).then(() => { if (this.turns.get(repo) === done) this.turns.delete(repo); });
    this.turns.set(repo, done);
    return turn;
  }
}

interface World {
  universe: Universe;
  /** Whether the repo is only for this world, which is then at its root. */
  isOwn: boolean;
  known: Published | undefined;
}

/** The tool's copy of a repo. */
class Copy {
  constructor(
    private readonly dir: string, readonly repo: string, readonly look: (repo: string) => Promise<Visibility>, private readonly signer: Signer,
  ) {}

  async git(args: string[], options: GitOptions = {}): Promise<Buffer> {
    const { name, email } = this.signer;
    const env = { ...(name && { GIT_AUTHOR_NAME: name, GIT_COMMITTER_NAME: name }), ...(email && { GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_EMAIL: email }), ...options.env };
    return (await git(["--git-dir", this.dir, "-c", "user.useConfigOnly=true", "-c", "core.quotePath=false", "-c", "gc.auto=0", ...args], { ...options, env })).out;
  }

  /** Gets the latest state of the repo. `tip` is empty for an empty repo. */
  async fetch(signal?: AbortSignal): Promise<{ branch: string; tip: string }> {
    const options = signal ? { signal } : {};
    const said = (await this.git(["ls-remote", "--symref", this.repo, "HEAD"], options)).toString();
    const branch = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(said)?.[1] ?? "main";
    const tip = /^([0-9a-f]{40,64})\tHEAD$/m.exec(said)?.[1] ?? "";
    if (!tip) {
      if ((await this.git(["ls-remote", "--heads", this.repo], options)).length) throw new LoreError("The main branch of this repo is missing. Choose its default branch in the settings of the repo.");
      return { branch, tip };
    }
    await this.git(["fetch", "--quiet", "--no-tags", this.repo, `+refs/heads/${branch}:refs/heads/copy`], options);
    return { branch, tip: (await this.git(["rev-parse", "refs/heads/copy"])).toString().trim() };
  }

  /** Whether the state that the world had last is still part of the repo. */
  async has(commit: string, tip: string) {
    const isKnown = (await git(["--git-dir", this.dir, "cat-file", "-e", `${commit}^{commit}`], { accept: () => true })).code === 0;
    return isKnown && (await git(["--git-dir", this.dir, "merge-base", "--is-ancestor", commit, tip], { accept: (c) => c < 2 })).code === 0;
  }

  /** The files of the world in a state of the repo. Its README is only one of them `withReadme`. */
  async tree(commit: string, folder: string, withReadme = false): Promise<Tree> {
    const tree: Tree = new Map(), start = folder && `${folder}/`;
    if (!commit) return tree;
    for (const line of (await this.git(["ls-tree", "-r", "-z", commit])).toString().split("\0")) {
      const m = /^100\d{3} blob ([0-9a-f]+)\t([\s\S]+)$/.exec(line);
      const path = m?.[2]!.startsWith(start) ? m[2]!.slice(start.length) : "";
      if (m && (isWorldFile(path) || (withReadme && isReadmeFile(path)))) tree.set(m[2]!.slice(start.length), m[1]!);
    }
    return tree;
  }

  /** All the files in a state of the repo. */
  async files(commit: string): Promise<RepoFiles> {
    const said = commit ? (await this.git(["ls-tree", "-r", "-l", "-z", commit])).toString().split("\0") : [];
    return new Map(said.flatMap((line) => {
      const m = /^100\d{3} blob ([0-9a-f]+) +(\d+)\t([\s\S]+)$/.exec(line);
      return m ? [[m[3]!, { id: m[1]!, size: Number(m[2]) }] as const] : [];
    }));
  }

  /** When each file came, and when it last changed, in milliseconds. */
  async dates(commit: string): Promise<{ first: Record<string, number>; last: Record<string, number> }> {
    const first: Record<string, number> = {}, last: Record<string, number> = {};
    if (!commit) return { first, last };
    let date = 0;
    // The latest change comes first. A path has no zero byte, and a date starts with one more.
    for (const part of (await this.git(["log", "--no-renames", "--name-only", "-z", "--format=%x01%ct", commit])).toString().split(/[\0\n]/)) {
      if (part.startsWith("\x01")) date = Number(part.slice(1)) * 1000;
      else if (part) { first[part] = date; if (!Object.hasOwn(last, part)) last[part] = date; }
    }
    return { first, last };
  }

  /** Copies files of the world, as they are, and gives the id of their content. */
  async hashes(universe: Universe, paths: string[]): Promise<Tree> {
    const there = paths.filter((p) => existsSync(onDisk(universe, p)));
    if (!there.length) return new Map();
    const ids = (await this.git(["hash-object", "-w", "--no-filters", "--stdin-paths"], { input: there.map((p) => onDisk(universe, p) + "\n").join("") })).toString().trim().split("\n");
    return new Map(there.map((p, i) => [p, ids[i]!]));
  }

  /** Keeps a content, and gives its id. */
  async store(content: Buffer) { return (await this.git(["hash-object", "-w", "--no-filters", "--stdin"], { input: content })).toString().trim(); }

  blob(id: string) { return this.git(["cat-file", "blob", id]); }

  /** Puts both sides of a text together. Undefined if the same lines changed. */
  async mergeTexts(base: string, mine: string, theirs: string): Promise<{ id: string; text: string } | undefined> {
    const work = join(this.dir, `merge-${randomUUID()}`);
    try {
      const files = await Promise.all([mine, base, theirs].map(async (id, i) => {
        const file = join(work, String(i));
        writeAtomic(file, id ? await this.blob(id) : "");
        return file;
      }));
      const { code, out } = await git(["merge-file", "-p", ...files], { accept: () => true });
      if (code !== 0) return undefined;
      return { id: await this.store(out), text: out.toString("utf8") };
    } finally { rmSync(work, { recursive: true, force: true }); }
  }

  /** The repo as in `tip`, with these files for the world. Everything else in it stays. */
  async write(tip: string, folder: string, files: Tree, withReadme: boolean): Promise<string> {
    const start = folder && `${folder}/`, gone = [...(await this.tree(tip, folder, withReadme)).keys()].filter((p) => !files.has(p));
    return this.put(tip, [...gone.map((p) => [start + p, undefined] as const), ...[...files].map(([p, id]) => [start + p, id] as const)]);
  }

  /** The repo as in `tip`, with some files changed. Without an id, a file is removed. */
  async put(tip: string, files: (readonly [path: string, id: string | undefined])[]): Promise<string> {
    const index = join(this.dir, `index-${randomUUID()}`), env = { GIT_INDEX_FILE: index };
    try {
      await this.git(["read-tree", ...(tip ? [tip] : ["--empty"])], { env });
      const lines = files.map(([p, id]) => `${id ? `100644 ${id}` : `0 ${"0".repeat(40)}`}\t${p}\0`);
      await this.git(["update-index", "-z", "--add", "--replace", "--index-info"], { env, input: lines.join("") });
      return (await this.git(["write-tree"], { env })).toString().trim();
    } finally { rmSync(index, { force: true }); }
  }

  /** Adds a commit with these changes to the repo. */
  async send(tip: string, branch: string, files: Parameters<Copy["put"]>[1], message: string, signer: Signer | undefined) {
    if (!signer) throw new LoreError("Choose the name and email that sign the changes first.");
    const tree = await this.put(tip, files);
    const commit = (await this.git(["commit-tree", tree, ...(tip ? ["-p", tip] : []), "-F", "-"], { input: `${message}\n` })).toString().trim();
    await this.git(["push", "--quiet", this.repo, `${commit}:refs/heads/${branch}`]);
  }
}

function checkFolder(folder: string): string {
  if (!folder || folder !== folderName(folder) || folder.startsWith("-")) throw new LoreError("Give the folder a simple name, without / or other signs.");
  return folder;
}

async function prepare(copy: Copy, { universe, isOwn, known }: World, options: PublishOptions, signal?: AbortSignal) {
  const { repo } = copy;
  const cards = universe.loadAll(); // refuses unreadable cards
  const [{ branch, tip }, visibility, signer] = await Promise.all([copy.fetch(signal), copy.look(repo), signerOf(copy)]);
  const isNew = !known || !tip || !await copy.has(known.commit, tip);
  const paths = isOwn || !isNew ? [] : [...(await copy.files(tip)).keys()], isTaken = (name: string) => isShelf(name, paths);
  /** The same repo can be the one of the library, where the world has a folder with its bots. */
  const free = (name: string) => { let folder = name; for (let n = 2; isTaken(folder); n++) folder = `${name} ${n}`; return folder; };
  const folder = isOwn ? "" : isNew ? checkFolder(options.folder?.trim() || free(known?.folder || folderName(universe.name))) : known.folder;
  if (isTaken(folder)) throw new LoreError(`The folder ${folder} of this repo has the bots of a library. Choose another one for the world.`);

  const files = worldFiles(universe);
  const bots = options.bots ?? known?.bots ?? true;
  // What was chosen for a private repo does not hold once it is public.
  const last = known?.visibility === visibility ? known : undefined, isPrivate = visibility === "private";
  const drafts = options.drafts ?? last?.drafts ?? isPrivate, notes = options.notes ?? last?.notes ?? isPrivate;
  const isLeftOut = (p: string) => (!bots && isBotFile(p)) || (!drafts && (isDraftFile(p) || isDraftNotes(p) || isDraftImage(p))) || (!notes && isNotesFile(p));
  const local = await copy.hashes(universe, files.filter((p) => !isLeftOut(p)));
  const remote = await copy.tree(tip, folder), base = isNew ? remote : await copy.tree(known.commit, folder);

  const merged: Tree = new Map(), conflicts: string[] = [];
  for (const path of new Set([...local.keys(), ...remote.keys()])) {
    if (isLeftOut(path)) continue; // out of the repo too, and what is here is not touched
    const mine = local.get(path), theirs = remote.get(path), before = base.get(path);
    let result = mine;
    if (mine !== theirs && theirs !== before) { // changed there
      if (mine === before) result = theirs;
      else {
        const both = mine && theirs && isText(path) ? await copy.mergeTexts(before ?? "", mine, theirs) : undefined;
        if (both && isReadable(path, both.text)) result = both.id;
        else if (!options.keepMine) { conflicts.push(path); continue; }
      }
    }
    if (result) merged.set(path, result);
  }
  // The README is made anew each time, and never comes from the repo. One that someone wrote or changed there stays as it is.
  const readme = readmeOf(universe), full = await copy.tree(tip, folder, true), there = full.get(README);
  const isTheirs = there !== undefined && !isOurReadme((await copy.blob(there)).toString("utf8"), "page");
  const incoming = conflicts.length ? [] : changes(local, merged);
  // What comes from the repo can change the page: its README then waits for the next time.
  const isComplete = !readme || missingOnPage(universe).length === 0, withReadme = !isTheirs && isComplete && !incoming.length;
  if (withReadme) for (const [path, content] of readme ?? []) merged.set(path, await copy.store(content));
  const outgoing = conflicts.length ? [] : changes(withReadme ? full : remote, merged);
  const web = webAddress(repo)?.replace(/\.git$/, "");
  const plan: Omit<PublishPlan, "id"> = {
    repo, ...(web && { web }), folder, isNew, visibility, ...(signer && { signer }), bots, drafts, notes,
    botCount: files.filter((p) => /^bots\/.+\.yaml$/.test(p)).length, draftCount: files.filter(isDraftFile).length, notesCount: files.filter(isNotesFile).length,
    toDrafts: drafts ? [] : cards.filter((c) => !c.isDraft && linksOf(c.meta).some((l) => topOf(l.to) === DRAFTS)).map((c) => c.name),
    outgoing, incoming, conflicts: conflicts.sort(compare), ...(readme && { readme: isTheirs ? "theirs" as const : isComplete ? "ours" as const : "incomplete" as const }), replaces: isNew && remote.size > 0 && outgoing.length > 0,
  };
  const id = createHash("sha256").update(JSON.stringify([plan, tip, [...merged]])).digest("hex").slice(0, 16);
  return { plan: { ...plan, id }, merged, local, tip, branch, withReadme };
}

/** Two changes that git puts together can still make a card that nobody can read. */
function isReadable(path: string, text: string): boolean {
  if (!/^world\/.+\.md$/.test(path)) return true;
  try { parseCard(path.replace(/^world\//, ""), text); return true; } catch { return false; }
}

/** As git will write it, with its rules for each folder. */
async function signerOf(copy: Copy): Promise<Signer | undefined> {
  const said = await copy.git(["var", "GIT_AUTHOR_IDENT"]).catch((e) => {
    if (!/auto-detection|tell me who you are|ident/i.test(e.message)) throw e;
  });
  const m = /^(.*) <(.*)> \d+ [+-]\d{4}$/.exec(said?.toString().trim() ?? "");
  return m ? { name: m[1]!, email: m[2]! } : undefined;
}
