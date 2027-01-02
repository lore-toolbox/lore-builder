/** The JSON exchanged between the server and the web page. */
import type { ImageStyle } from "./core/image-prompt.js";
import type { WorldTile } from "./core/my-worlds.js";
import type { ConflictView } from "./core/checkup.js";
import type { AiView } from "./core/ai.js";
import type { KnownLibrary } from "./core/libraries.js";
import type { LibraryImage, LibraryView, ShownImage } from "./core/library.js";
import type { Here, StoredImage, TrashedImage } from "./core/library-folder.js";
import type { LibraryState, Signer } from "./core/publish.js";
import type { Bot } from "./core/bots.js";
import type { Meta } from "./core/card.js";
import type { Silent } from "./core/export.js";
import type { Link } from "./core/links.js";
import type { Config } from "./core/config.js";
import type { Found } from "./core/updates.js";
import type { Edit } from "./core/edit.js";
import type { Check } from "./core/hidden-checks.js";
import type { SimHit } from "./core/sim.js";
import type { Trashed } from "./core/trash.js";
import type { TrashedWorld } from "./core/deleted.js";
import type { WorldInfo } from "./core/worlds.js";

/** Header, or query parameter, naming the folder of the world a request is about (URI-encoded). */
export const WORLD_HEADER = "x-world";

/** What the start screen shows. */
export interface Home {
  app: "lore-builder";
  version: string;
  /** Tells two copies apart that have the same version. */
  build: string;
  recent: WorldInfo[];
  /** How many worlds this computer has. */
  worlds: number;
  /** The worlds that can be restored, latest first. */
  deleted: TrashedWorld[];
  /** Where the folders of new worlds go unless the user chooses another folder. */
  defaultFolder: string;
  /** The images of the library that can be restored, latest first. */
  deletedImages: TrashedImage[];
  /** How many files the library has. */
  images: number;
  /** The demo worlds. The first one is the usual one. */
  demos: { id: string; name: string; about: string }[];
  separator: string;
  /** See State. */
  apart?: string;
}

/** The page My worlds. */
export interface WorldsPage { worlds: WorldTile[]; deleted: TrashedWorld[]; folder: string; /** The roots of those that have a repo: all of them, if there is one in the settings. */ withRepo: string[]; /** Whether the library has a repo: the sources of worlds can be there. */ hasLibrary: boolean; /** The roots of those that have a bot in the library: their source goes out with it. */ withBots: string[]; /** Whether the page is on the computer that runs the tool: only there can it publish. */ isHere: boolean }

export interface CardView {
  path: string;
  /** Hash of the file, sent back when saving to detect changes made on disk. */
  hash: string;
  name: string;
  meta: Meta;
  body: string;
  /** For the author only. */
  notes: string;
  /** The links that are only for the author. The others are in `meta`. */
  secretLinks: Link[];
  folderTags: string[];
  /** Changes with its image. Missing without one. */
  image?: string;
}

export interface State {
  name: string;
  /** Full path of the universe folder. */
  root: string;
  /** The limit for a card: the one of the world, or else the default one. */
  maxTokens: number;
  ownMaxTokens?: number;
  defaultMaxTokens: number;
  genericKeys: string[];
  /** The language AI writes in, in this world. Missing: it follows the card. */
  language?: string;
  /** The style of the images of this world, for the prompts. */
  imageStyle?: string;
  cards: CardView[];
  invalid: { path: string; message: string }[];
  /** The folders of the sections. */
  sections: string[];
  /** The picture of the page of the world: its World card shows it when it has none of its own. */
  pagePicture?: string;
  trash: Trashed[];
  /** The other worlds in the trash can, latest first. */
  deleted: TrashedWorld[];
  deletedImages: TrashedImage[];
  bots: Bot[];
  invalidBots: { file: string; message: string }[];
  /** When the world was just converted to the current layout: the folder of the copy made before. */
  backup?: string;
  /** Whether AI is set up, and whether this page may change the settings of the tool: only on the computer that runs it. */
  ai: { ready: boolean; canSetUp: boolean };
  /** Where the world is published: its own repo, or else the one of the settings. Both are empty when there is none. */
  git: { repo: string; ownRepo: string; /** The repo of the library. */ library: string };
  /** Whether this is the demo world, with a chat to try Learn from a chat. */
  hasExampleChat: boolean;
  /** Whether to show the tools that help to find a problem. */
  debug: boolean;
  /** Whether to show the experimental features. */
  experiments: boolean;
  /** The folder of --folder, when this copy is not the usual one. */
  apart?: string;
}

/** After a bot was saved: what became of its image in the library, or why it could not be made. */
export interface BotSaved { hash: string; library: { kind: "added" | "changed" | "same" | "removed"; problem?: undefined } | { problem: string } }

/** What the export of a bot needs to know. */
export interface BotExportOptions {
  name: string;
  world: string;
  hasImage: boolean;
  /** The card about the same character, if it says something. */
  ownCard?: { path: string; name: string };
  /** How many drafts and cards that are off there are. */
  off: number;
  /** Whether its image in the library has them. */
  isWithOff: boolean;
  /** What JanitorAI needs besides the bot. */
  janitor: { cards: number; hasScript: boolean };
  /** What its author recommends for SillyTavern. */
  settings: string;
}

/** A library of someone else, compared with the one of this computer. */
export interface OtherLibrary extends LibraryView { images: (ShownImage & { here?: Here })[]; /** Only for the official one: the libraries of other authors. */ community?: KnownLibrary[] }

/** What a link gives: a world, or what to choose from. */
export type Got = { root: string } | { worlds: { folder: string; name: string }[]; library?: LibraryView };

/** The library of this computer. */
export interface LibraryPage {
  folder: string;
  images: StoredImage[];
  /** Files of the folder without a character. */
  others: string[];
  /** The bots of the worlds of this computer that have no image here. */
  missing: { root: string; world: string; bot: string; name: string }[];
  trashed: number;
  /** Its repo. Empty: none. */
  repo: string;
  /** Those of other people, that one can look at from here. */
  libraries: KnownLibrary[];
  /** Whether the page is on the computer that runs the tool: only there can it publish. */
  isHere: boolean;
}
/** The repo of the library. `others` are the images that are only there; `id` is the one of their content. */
export interface LibraryGit extends LibraryState { others: { id: string; images: (LibraryImage & { id: string; publishedAt?: number })[] } }

/** `found` is missing when nobody asked, and the check of each day is off. */
/** What the daily look found, without a click. `isClosed`: the user closed the message about this version. */
export interface NewVersion { found?: Found & { isClosed: boolean } }
export interface UpdateView { version: string; found: Found; isAutomatic: boolean; /** The tool came with git, not from a zip. */ isGit: boolean }

/** The settings of the tool, which are not those of a world. */
export interface ToolSettings {
  ai: AiView;
  cards: { maxTokens: number };
  imageStyles: ImageStyle[];
  /** `isForced`: on until the program ends, because it was started with --dev. */
  debug: { isOn: boolean; isForced: boolean };
  /** The same, with --experimental. */
  experimental: { isOn: boolean; isForced: boolean };
  /** Whether it looks for a new version by itself. */
  updates: { isOn: boolean };
  /** `fallback`: the name and email of git. */
  git: { repo: string; library: string; signer: Signer; fallback: Signer };
  network: {
    /** The file of the settings. */
    file: string;
    /** What the file says now. Missing if it cannot be read: see `error`. */
    saved?: Config;
    error?: string;
    /** Whether the file changed since the start: it is only read then. */
    needsRestart: boolean;
    /** The addresses of this computer on its networks. */
    addresses: string[];
    /** The devices refused since the start. */
    refused: string[];
  };
}

export interface PreviewRequest { text: string; path?: string; edit?: Edit; /** Where the story is, for the cards that wait for a level of a bot. */ level?: { bot: string; index: number } }

export interface Preview {
  problems: Check[];
  /** The warnings that the author chose to hide, and that would show without it. */
  hiddenChecks: Check[];
  /** The contradictions that the check-up found, as long as both passages are there. Nothing is asked to AI for them. */
  conflicts: ConflictView[];
  hits: SimHit[];
  total: number;
  /** Size of the whole lorebook. */
  entries: number;
  tokens: number;
  /** The open card as sent to the model, draft included. */
  open?: { rendered: string; tokens: number; /** What the model reads for each of its links, in their order. */ links: ({ sentence: string } | { silent: Silent })[] };
}
