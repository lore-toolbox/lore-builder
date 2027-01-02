import type { BotExportOptions, BotSaved, CardView, Got, Home, LibraryGit, LibraryPage, OtherLibrary, Preview, State, ToolSettings, NewVersion, UpdateView, WorldsPage } from "../api.js";
import type { WorldTile } from "../core/my-worlds.js";
import type { AiContext, Suggestion } from "../core/ai.js";
import type { Meta } from "../core/card.js";
import { BOT_FIELDS, filledPersona, GREETINGS, PERSONA, PERSONA_NAME, personaOf, SHEET, sheetText, type BotField } from "../core/bot-fields.js";
import type { Bot } from "../core/bots.js";
import type { Check } from "../core/hidden-checks.js";
import type { History, Row } from "../core/history.js";
import type { Backup } from "../core/backup.js";
import type { Checkup, ConflictPlan, Source } from "../core/checkup.js";
import { type Chat, type Fact, placeFact, readChat } from "../core/chat.js";
import { diffWords, type Piece } from "../core/diff.js";
import type { TrashedWorld } from "../core/deleted.js";
import type { InsideTo, Moved, NewCard, Placed } from "../core/edit.js";
import type { BuildResult } from "../core/export.js";
import type { BotSuggestion } from "../core/bot-ai.js";
import type { BotAt, Origin, TrashedImage } from "../core/library-folder.js";
import type { KnownLibrary } from "../core/libraries.js";
import type { LibraryImage, LibraryView } from "../core/library.js";
import { DAILY, DAYS, type Draw, PARTS, WHEN, type When, whenText } from "../core/story-time.js";
import type { Share } from "../core/share.js";
import type { Change, LibraryPlan, PagePlan, PublishOptions, PublishPlan, PublishResult, Signer, SourceOptions, SourcePart, SourcePlan, WorldOnGit, WorldsOnGit } from "../core/publish.js";
import { forReaders, headingsOf, pageBlocks, type PageItem, type PageSource, type Picture, resolve, toHtml, toMarkdown, TO_ADD } from "../core/page-format.js";
import type { PageView } from "../core/page.js";
import type { BotExport, SillyTavernResult } from "../core/sillytavern.js";
import type { ReplayCard, ReplaySummary, ReplayTurn, ReplayView } from "../core/replay.js";
import type { ImportOptions, ImportResult, Side } from "../core/import.js";
import { folderName, janitorFile, pageFileName, proposalsFile, sillyTavernFile } from "../core/names.js";
import type { Added, CharacterView, KnownCopy } from "../core/character-file.js";
import type { LearnView, Proposals, ProposalView } from "../core/learn.js";
import { type ImageStyle, imagePrompt, isPersonal, MAX_STYLE, type Background, STYLES, styleIn, type Subject, withPlace, withStyle } from "../core/image-prompt.js";
import { LANGUAGES } from "../core/languages.js";
import { followed, type Link, linksOf } from "../core/links.js";
import { mentionFinder, replaceName } from "../core/mentions.js";
import { addHeadings, beforeHeadings, CHARACTERS, headingsFor, headingsIn, headingsToFill, isOfType, LIST, listOf, LOCATIONS, mainTag, sameTag, sectionIn, sectionNamed, SECTIONS, typeOf, withMainTag, withoutEmptyHeadings } from "../core/sections.js";
import { shortForm, WITHOUT_ACCENTS } from "../core/accents.js";
import { type Level, LEVELS, levelsOf, MAX_PACE, MAX_POINTS, MIN_POINTS, momentIn } from "../core/levels.js";
import { LANGUAGE, LANGUAGE_CODES, languageLabel, languageName, languageOf, withoutLanguage } from "../core/bot-language.js";
import type { BotImage, JanitorFiles } from "../core/janitor-bot.js";
import type { ScriptNeeds, ScriptResult } from "../core/janitor-script.js";
import { EVENT, expectation, isByChance, isCutShort, namingKeys, ONCE, timingOf, USUAL } from "../core/chance.js";
import { allTagsIn, BOT_TAGS, FOR_ADULTS, tagIcon, TAGS, tagsIn } from "../core/bot-tags.js";
import { layOut, type Pull } from "../core/map-layout.js";
import type { TryAnswer, TryCard, TryMessage, TryView } from "../core/try-bot.js";
import type { Trashed } from "../core/trash.js";
import { ancestorsOf, DRAFTS, folderOf, INBOX, insideOf, isCardPath, isInside, parentOf, placeOf, topOf, WORLD_CARD } from "../core/tree.js";
import type { NoteFile, NoteItem, NotesRequest, NotesView } from "../core/markdown-notes.js";
import type { WorldInfoView } from "../core/world-info.js";
import { isCharx, readCharx } from "../core/charx.js";
import { readZip } from "../core/zip.js";
import { entriesOf } from "../core/world-info-format.js";
import type { DemoCopy, FolderList, Opened, WorldInfo } from "../core/worlds.js";

/** Unsaved changes to a card, on top of the file version identified by `hash`. */
interface Draft { hash: string; fields: Meta; body?: string; notes?: string; secretLinks?: Link[] }

const LOGIC_LABELS: Record<string, string> = {
  and_any: "at least one is present",
  and_all: "all are present",
  not_any: "none is present",
  not_all: "not all are present",
};

/** Folder of the open world, from the address of the page. Empty on the start screen. */
const worldRoot = new URLSearchParams(location.search).get("world") ?? "";

let state: State = { name: "", root: "", maxTokens: 400, defaultMaxTokens: 400, genericKeys: [], cards: [], invalid: [], sections: [], trash: [], deleted: [], deletedImages: [], bots: [], invalidBots: [], ai: { ready: false, canSetUp: false }, git: { repo: "", ownRepo: "", library: "" }, hasExampleChat: false, debug: false, experiments: false };
let preview: Preview = { problems: [], hiddenChecks: [], conflicts: [], hits: [], total: 0, entries: 0, tokens: 0 };
let openPath: string | undefined;
/** Whether the trash can is shown instead of a card. */
let trashOpen = false;
const drafts = new Map<string, Draft>();

// --- Helpers ---

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Child = Node | string | false | undefined;

/** Creates an element. Text is always inserted as text, never as HTML. */
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], "style">> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c): c is Node | string => c !== false && c !== undefined));
  return el;
}

const trashIcon = () => icon("M2 4h12M6 4V2h4v2M3.5 4l.7 10h7.6l.7-10M6.5 7v4.5M9.5 7v4.5");
const warningIcon = () => icon("M8 2L14.5 13.5h-13zM8 6.5v3.5M8 11.8v.1"), fineIcon = () => icon("M8 1.8a6.2 6.2 0 1 0 0 12.4a6.2 6.2 0 1 0 0-12.4M5.2 8.2l2 2l3.6-4");
const pencilIcon = () => icon("M3 13l.7-3L11 2.7l2.3 2.3L6 12.3zM9.5 4.2l2.3 2.3");
const downloadIcon = () => icon("M8 2v8M4.5 7L8 10.5 11.5 7M2.5 13.5h11");
function icon(drawing: string): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "trash-icon");
  path.setAttribute("d", drawing);
  svg.append(path);
  return svg as SVGElement;
}

class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly reason?: string) { super(message); }
}

async function api<T>(path: string, body?: unknown, signal?: AbortSignal, world = worldRoot): Promise<T> {
  const headers = { "X-World": encodeURIComponent(world), "Content-Type": "application/json" };
  const res = await fetch(`api/${path}`, body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body), signal });
  const data = await res.json();
  if (!res.ok) throw new ApiError(data.error, res.status, data.reason);
  return data;
}

let toastTimer = 0;
function toast(message: string) {
  $("toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { $("toast").textContent = ""; }, 6000);
}

/** Runs an action and shows its error, if any. */
async function attempt(action: () => Promise<void>) {
  try { await action(); }
  catch (e) { toast(e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message); }
}

/** Closes the open dialog as if the user had cancelled it. */
let dismiss = () => {};

/** With one of these as its only button, a dialog has nothing to cancel. */
const JUST_CLOSE = ["Close", "Done", "OK", "Not now"];

const GUIDE = "https://lore-toolbox.github.io/lore-builder/";
/** The page of the guide about a window, by the start of its title, or by its end after a space. */
const HELP: [title: string, page: string][] = [
  ["Create new world", "first-world.html"], ["Import JSON", "janitorai.html"], ["Changed on both sides", "janitorai.html#you-changed-something-on-both-sides"], ["Export to JanitorAI", "janitorai.html#send-it-to-janitorai"],
  ["One more thing to paste", "janitorai.html#paste-the-script-too"], ["Export to SillyTavern", "sillytavern.html"], ["Import from an image", "library.html"], ["Import notes", "obsidian.html"], ["Import lorebook", "sillytavern.html#bring-a-lorebook-here"], ["Import ", "library.html"], ["Get a world", "share.html"], ["Add a library", "library.html#open-the-library-of-someone"], ["Remove library", "library.html#open-the-library-of-someone"], ["Save to library", "library.html#keep-a-library"], ["Share ", "library.html#propose-a-bot-for-the-official-library"], ["Propose ", "library.html#propose-your-own-library"], ["Library", "library.html#open-the-library-of-someone"], ["Page of the world", "page.html"], ["Replay ", "replay.html"], ["Publish image", "library.html#put-it-on-git"], ["Publish page", "page.html#put-it-in-your-library-on-git"], ["Take off git", "library.html#put-it-on-git"], ["Remove image", "library.html#keep-a-library"], ["Publish", "share.html#publish-with-git"], ["Start from a sheet", "sillytavern.html#the-bots"], ["Write with AI", "ai.html"], ["World check-up", "checkup.html"], ["Map of the world", "checkup.html#see-the-world-as-a-map"], ["Check for updates", "install.html#updating"], ["Try ", "try.html"], ["Learn from", "chats.html"], ["Proposals from", "chats.html#answer-the-proposals"], ["History of", "first-world.html#go-back-to-an-earlier-version"], ["Export the lorebook", "first-world.html#all-your-worlds"], ["Open another folder", "first-world.html#all-your-worlds"], ["Delete world", "first-world.html#all-your-worlds"], ["Export ", "sillytavern.html#export-a-bot"], ["Download ", "library.html#play-one"], [" for SillyTavern", "sillytavern.html#export-a-bot"], [" for JanitorAI", "janitorai.html#bring-your-bot-there"],
];
const helpLink = (page: string) => h("a", { className: "help", href: GUIDE + page, target: "_blank", rel: "noreferrer" }, "Help");

/** The documentation follows what is on screen. */
$("help").addEventListener("click", () => {
  $("help-menu").hidePopover();
  const section = $("settings").hidden ? undefined : $("settings").querySelector("h2")?.textContent ?? "";
  const page = section !== undefined ? { AI: "ai.html#set-it-up", Git: "share.html#publish-with-git", Network: "devices.html" }[section] ?? ""
    : !worldOpen() ? "" : trashOpen ? "help.html#i-lost-a-card-or-a-text" : tab === "bots" ? "sillytavern.html#the-bots" : "first-world.html#write-a-card";
  $<HTMLAnchorElement>("help").href = GUIDE + page;
});

interface Choice<T> { label: string; value: T; className?: string }

/**
 * Shows the choices as buttons, the first one being also the answer to Enter. Undefined if the user cancels.
 * Resolves at once, without waiting for the dialog's close event, which can come late.
 */
function choose<T>(title: string, choices: Choice<T>[], ...content: Child[]): Promise<T | undefined> {
  dismiss();
  const help = HELP.find(([part]) => (part.startsWith(" ") ? title.endsWith(part) : title.startsWith(part)));
  const dialog = $<HTMLDialogElement>("dialog"), [first, ...others] = choices as [Choice<T>, ...Choice<T>[]];
  return new Promise((done) => {
    const finish = (answer?: T) => { dismiss = () => {}; dialog.close(); done(answer); };
    dismiss = () => finish();
    dialog.oncancel = (e) => { e.preventDefault(); finish(); };
    dialog.replaceChildren(h("form", { onsubmit: (e: Event) => { e.preventDefault(); finish(first.value); } },
      help && helpLink(help[1]), h("h2", {}, title), ...content,
      h("div", { className: "actions" },
        h("button", { className: `${first.className ?? "primary"} push` }, first.label),
        ...others.map((c) => h("button", { type: "button", className: c.className ?? "", onclick: () => finish(c.value) }, c.label)),
        !choices.some((c) => JUST_CLOSE.includes(c.label)) && h("button", { type: "button", onclick: () => finish() }, "Cancel"))));
    dialog.showModal();
    // The browser goes to the first link or field, and Enter would then open the help.
    if (document.activeElement?.classList.contains("help")) (dialog.querySelector<HTMLElement>("input:not([hidden]), select, textarea") ?? dialog.querySelector<HTMLElement>(".actions .push"))?.focus();
  });
}

const ask = async (title: string, confirm: string, ...content: Child[]) =>
  await choose(title, [{ label: confirm, value: true }], ...content) === true;

/** Splits on commas, except inside a /regular expression/. */
const splitKeys = (text: string) =>
  [...text.matchAll(/\s*(\/(?:\\.|[^\\/])+\/[a-z]*(?=\s*(?:,|$))|[^,]+)/g)].map((m) => m[1]!.trim()).filter(Boolean);

const messageList = (items: string[]) => h("ul", {}, ...items.map((i) => h("li", {}, i)));

// --- Cards and drafts ---

const cardAt = (path?: string) => state.cards.find((c) => c.path === path);
const isDraft = (path: string) => topOf(path) === DRAFTS;
/** What is inside a card, at any depth. */
const allInside = (path: string) => state.cards.filter((c) => isInside(c.path, path));

const value = (card: CardView, field: string) => {
  const fields = drafts.get(card.path)?.fields;
  return fields && field in fields ? fields[field] : card.meta[field];
};
/** Whether a list can show this card: the one of its parent, or directly in a section, the one of the world. Locations are its usual list. */
const isListed = (card: CardView) => {
  if (parentOf(card.path) || folderOf(card.path) === LOCATIONS) return true;
  const world = cardAt(WORLD_CARD), dir = folderOf(card.path);
  return world !== undefined && dir !== "" && !dir.startsWith("_")
    && [...bodyOf(world).matchAll(new RegExp(LIST, "gi"))].some(([, type]) => type === undefined || isOfType(tagsOf(card), type));
};
const bodyOf = (card: CardView) => drafts.get(card.path)?.body ?? card.body;
const notesOf = (card: CardView) => drafts.get(card.path)?.notes ?? card.notes;
const linksIn = (card: CardView) => linksOf({ links: value(card, "links") });
const secretLinksOf = (card: CardView) => drafts.get(card.path)?.secretLinks ?? card.secretLinks;
const nameOf = (card: CardView) => String(value(card, "name") ?? card.name);
const tagsOf = (card: CardView) => ((value(card, "tags") as unknown[] | null) ?? card.folderTags).map(String);
/** The name of a type for a single card: its tag. */
const typeName = (tag: string) => tag.charAt(0).toUpperCase() + tag.slice(1);
const iconOf = (card: CardView) => typeOf(tagsOf(card)).icon;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function draftOf(card: CardView): Draft {
  let draft = drafts.get(card.path);
  if (!draft) drafts.set(card.path, draft = { hash: card.hash, fields: {} });
  return draft;
}

function change(card: CardView, field: string, next: unknown) {
  const { fields } = draftOf(card);
  if (same(card.meta[field], next)) delete fields[field];
  else fields[field] = next ?? null;
  if (field === "tags") { showType(); showHeadings(); showChance(); showCardImage(); }
  changed(card);
}

function changeBody(card: CardView, text: string) {
  const draft = draftOf(card);
  if (text === card.body) delete draft.body;
  else draft.body = text;
  showHeadings();
  changed(card);
}

function changeNotes(card: CardView, text: string) {
  const draft = draftOf(card);
  if (text === card.notes) delete draft.notes;
  else draft.notes = text;
  changed(card);
}

function changeLinks(card: CardView, links: Link[], secret: Link[]) {
  const draft = draftOf(card);
  if (same(card.secretLinks, secret)) delete draft.secretLinks;
  else draft.secretLinks = secret;
  change(card, "links", links.length ? links : null);
}

/** The card as it is now: event handlers keep working after a refresh from disk. */
const current = (card: CardView) => cardAt(card.path) ?? card;

function changed(card: CardView) {
  const draft = drafts.get(card.path);
  if (draft && draft.hash === card.hash && draft.body === undefined && draft.notes === undefined && draft.secretLinks === undefined && !Object.keys(draft.fields).length) drafts.delete(card.path);
  renderTree();
  renderActions();
  showFolds();
  schedulePreview();
}

/** Saves a card, and returns where it is now. Nothing if it was not saved. */
async function save(path = openPath): Promise<string | undefined> {
  const draft = path && drafts.get(path);
  if (!path || !draft) return;
  if (!cardAt(path)) return void toast(`${path} no longer exists on disk`);
  const sent = JSON.stringify(draft);
  let saved: Placed;
  try {
    saved = await api<Placed>("save", { path, hash: draft.hash, edit: { fields: draft.fields, body: draft.body, notes: draft.notes, secretLinks: draft.secretLinks } });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) return void await refresh();
    throw e;
  }
  // Text typed while saving stays a draft, now on top of the saved version.
  const typedMeanwhile = JSON.stringify(draft) !== sent;
  if (!typedMeanwhile) drafts.delete(path);
  if (saved.path !== path) { // its main tag changed
    await follow(saved.moved);
    toast(`${nameAt(saved.path)} moved to ${placeName(placeOf(saved.path))}, for its type`);
    return saved.path;
  }
  await refresh(false); // the form already shows what was saved
  if (typedMeanwhile) {
    const card = cardAt(path);
    if (card) draft.hash = card.hash;
    renderActions();
  } else if (path === openPath && draft.body !== undefined && cardAt(path)?.body !== draft.body.trim()) {
    renderEditor(); // a list was added to the text
  }
  return saved.path;
}

/** Reads the cards again after some of them moved, and keeps what was open and unsaved. */
async function follow(moved: Moved) {
  const upToDate: string[] = [];
  const unsaved = Object.entries(moved).flatMap(([from, to]) => {
    const draft = drafts.get(from);
    if (!draft) return [];
    if (cardAt(from)?.hash === draft.hash) upToDate.push(to);
    drafts.delete(from);
    return [[to, draft] as const];
  });
  for (const [to, draft] of unsaved) drafts.set(to, draft);
  for (const [path, draft] of drafts) {
    // Its file changed too if it has a link to one of them.
    const saved = cardAt(path), links = saved && [...linksOf(saved.meta), ...saved.secretLinks];
    if (saved && saved.hash === draft.hash && links && followed(links, moved) !== links && !upToDate.includes(path)) upToDate.push(path);
    if (draft.fields.links) draft.fields.links = followed(linksOf(draft.fields), moved);
    if (draft.secretLinks) draft.secretLinks = followed(draft.secretLinks, moved);
  }
  openPath = openPath && (moved[openPath] ?? openPath);
  if (openPath) reveal(openPath);
  await refresh();
  // Moving a card can rewrite its header: that is not a change made by someone else.
  for (const path of upToDate) { const card = cardAt(path); if (card) drafts.get(path)!.hash = card.hash; }
  renderActions();
}

async function move(path: string, to: string) {
  const card = cardAt(path);
  if (!card || placeOf(path) === to) return;
  const { path: now, moved } = await api<Placed>("move", { path, hash: card.hash, to });
  reveal(now);
  await follow(moved);
  const by = offBy(now);
  toast(to === DRAFTS ? `${nameAt(now)} is now a draft: it is exported as disabled`
    : `${nameAt(now)} moved to ${placeName(to)}${by ? `. ${nameOf(by)} is off, so this card is off too until you turn it on` : ""}`);
}

/** The card's own switch. A draft is always off. */
const isEnabled = (card: CardView) => !isDraft(card.path) && card.meta.enabled !== false;
/** The closest card that contains this one and is off, which turns it off too whatever its own switch. */
const offBy = (path: string) => isDraft(path) ? undefined
  : ancestorsOf(path).map(cardAt).find((c) => c !== undefined && !isEnabled(c));
/** For the tree, where drafts have their own mark. */
const isOff = (card: CardView) => !isDraft(card.path) && (!isEnabled(card) || offBy(card.path) !== undefined);

/** Turns a card on or off at once. Unsaved changes stay unsaved. A draft that is turned on goes to the inbox. */
async function toggle(card: CardView) {
  if (isDraft(card.path)) {
    await move(card.path, INBOX);
    return toast(`${nameOf(card)} is enabled. Moved to inbox`);
  }
  const { path, hash } = card, enabled = !isEnabled(card), draft = drafts.get(path);
  await api("save", { path, hash, edit: { fields: { enabled } } });
  await refresh(false);
  const now = cardAt(path);
  if (draft && now && draft.hash === hash) draft.hash = now.hash;
  if (openPath === path) renderEditor();
  renderTree();
  const inside = allInside(path).length;
  toast(inside ? `${nameOf(card)} is ${enabled ? "on. What is inside follows its own switch again" : `off, with the ${countOf(inside, "card")} inside`}`
    : `${nameOf(card)} is ${enabled ? "on" : "off"}`);
}

function enabledSwitch(card: CardView): HTMLElement {
  const input = h("input", { type: "checkbox", checked: isEnabled(card) });
  input.setAttribute("role", "switch");
  input.onchange = () => void attempt(async () => {
    try { await toggle(current(card)); } finally { const now = cardAt(card.path); if (now) input.checked = isEnabled(now); }
  });
  return h("label", { className: `switch${offBy(card.path) ? " overruled" : ""}`, title: isDraft(card.path) ? "Turn on: the draft goes to the inbox" : "Turn the entry on or off" }, "Enabled", input);
}

async function remove(card: CardView) {
  const inside = allInside(card.path);
  const kept = "You can restore it from the trash can, at the bottom left.";
  const note = [card, ...inside].some((c) => c.meta.id)
    ? `${kept} JanitorAI knows these entries: you will be asked to confirm at the next export to JanitorAI.` : kept;
  let insideTo: InsideTo | undefined;
  if (inside.length) {
    insideTo = await choose<InsideTo>(`Remove ${nameOf(card)}: what about the cards inside?`, [
      { label: isDraft(card.path) ? "Keep them as drafts" : "Move them to the inbox", value: "inbox" },
      { label: "Remove them too", value: "trash", className: "remove" },
    ], h("p", {}, `It contains ${countOf(inside.length, "card")}:`),
      h("div", { className: "report" }, messageList(inside.map((c) => `${iconOf(c)} ${nameOf(c)}`))), h("p", {}, note));
    if (!insideTo) return;
  } else if (!await choose(`Remove ${nameOf(card)}?`, [{ label: "Remove", value: true, className: "remove" }], h("p", {}, note))) return;
  const { moved } = await api<{ moved: Moved }>("remove", { path: card.path, hash: current(card).hash, insideTo });
  for (const { path } of [card, ...inside]) if (!moved[path]) drafts.delete(path);
  await follow(moved);
}

function select(path: string) {
  const isOther = path !== openPath || tab !== "world";
  openPath = path;
  tab = "world";
  trashOpen = false;
  reveal(path);
  renderBots();
  renderTree();
  renderEditor();
  if (isOther) $("editor").scrollTop = 0; // a link at the bottom of a card opens the top of the other
  schedulePreview();
}

// --- What is open, in the address of the page: to reload it, and for Back and Forward ---

interface Place { card?: string; bot?: string; view?: string }

function placeInAddress(): Place {
  const params = new URLSearchParams(location.search), get = (name: string) => params.get(name) ?? undefined;
  return { card: get("card"), bot: get("bot"), view: get("view") };
}

function placeShown(): Place {
  const place = openPlace();
  return libraryOpen || worldsOpen ? { ...place, view: libraryOpen ? "library" : "worlds" } : place;
}

function openPlace(): Place {
  if (trashOpen) return { view: "trash" };
  if (tab === "bots") return botAt(openBot) ? { bot: openBot } : { view: "bots" };
  return cardAt(openPath) ? { card: openPath } : {};
}

/** Writes what is shown in the address. What was there may have been moved, renamed or removed: then there is nothing to go back to. */
function updateAddress() {
  const before = placeInAddress(), now = placeShown();
  if (before.card === now.card && before.bot === now.bot && before.view === now.view) return;
  const gone = (before.card !== undefined && !cardAt(before.card)) || (before.bot !== undefined && !botAt(before.bot));
  const address = Object.entries({ world: worldRoot || undefined, ...now }).filter(([, v]) => v !== undefined)
    .map(([name, v]) => `${name}=${encodeURIComponent(v!).replaceAll("%2F", "/")}`).join("&");
  history[gone ? "replaceState" : "pushState"](null, "", address ? `./?${address}` : "./");
}

/** Shows what the address says, or the world alone if it is no longer there. */
function showAddress() {
  const { card, bot, view } = placeInAddress();
  trashOpen = view === "trash";
  tab = bot !== undefined || view === "bots" ? "bots" : "world";
  if (tab === "bots") openBot = botAt(bot)?.file;
  else openPath = cardAt(card)?.path;
  if (openPath) reveal(openPath);
  renderTree();
  renderBots();
  renderEditor();
  schedulePreview();
}

// --- Loading ---

let refreshes = 0;
/** Reads the cards again. The open form is only rebuilt when its card changed, to keep the cursor in place. */
async function refresh(rebuild = true) {
  const turn = ++refreshes;
  const next = await api<State>("state");
  if (turn !== refreshes) return;
  const before = cardAt(openPath);
  state = next;
  const after = cardAt(openPath);
  showApart(state.apart);
  $("world-name").textContent = state.name;
  $("world").title = state.root;
  if (!libraryOpen && !worldsOpen) document.title = `${state.name} · Lore Builder`;
  renderTree();
  renderBots();
  void listVersions();
  if (tab === "bots") {
    const bot = botAt(openBot), changed = bot?.file !== botForm?.file || bot?.hash !== botForm?.hash;
    if (trashOpen || (changed && !(openBot && botDrafts.has(openBot) && botForm?.file === openBot))) renderEditor();
    else renderActions();
    if (bot && bot.image !== botForm?.image) showBotImage();
    return schedulePreview();
  }
  const openChanged = !after || before?.hash !== after?.hash || before?.path !== after?.path || formPath !== openPath;
  if (after && (after.image !== before?.image || after.path === WORLD_CARD)) showCardImage();
  if (openChanged && rebuild && !(openPath && drafts.has(openPath) && formPath === openPath)) renderEditor();
  else renderActions();
  schedulePreview();
}

let previewTimer = 0, previews = 0;
function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = window.setTimeout(() => void attempt(async () => {
    const turn = ++previews;
    const draft = openPath ? drafts.get(openPath) : undefined;
    const result = await api<Preview>("preview", {
      text: $<HTMLTextAreaElement>("sim-text").value, path: openPath,
      edit: draft && { fields: draft.fields, body: draft.body }, level: levelNow(),
    });
    if (turn !== previews) return;
    preview = result;
    renderTree();
    renderPanel();
    renderCount();
    renderMentions();
  }), 150);
}

// --- Tree ---

/** The name of a card, or of its folder when it has no card. */
const nameAt = (path: string) => { const card = cardAt(path); return card ? nameOf(card) : insideOf(path).split("/").at(-1)!; };

/** The world as the tree shows it: its card's name, or else the one in its settings. */
const worldLabel = () => {
  const card = cardAt(WORLD_CARD);
  return (card && nameOf(card).trim()) || state.name;
};

/** The name of a destination: a card, a section, the inbox or the drafts. */
const placeName = (to: string) => isCardPath(to) ? nameAt(to)
  : { [INBOX]: "Inbox, to be sorted", [DRAFTS]: "Drafts" }[to] ?? (to ? sectionType(to).label : "world");

/** The name and icon of a section, or for a tag that this tool does not know, that tag. */
function sectionType(dir: string): { icon: string; label: string } {
  return sectionIn(dir) ?? typeOf(state.cards.filter((c) => folderOf(c.path) === dir).map(tagsOf).find((t) => t.length) ?? [dir]);
}

/** The sections of the world, in the order of the tree. */
const sectionsShown = () => {
  const rank = (dir: string) => { const i = SECTIONS.findIndex((s) => s.dir === dir); return i < 0 ? SECTIONS.length : i; };
  return state.sections.toSorted((a, b) => rank(a) - rank(b) || a.localeCompare(b));
};

/** Asks for a type of card and adds its section. */
async function addSection() {
  const missing = SECTIONS.filter((s) => !state.sections.includes(s.dir));
  let chosen: string | undefined;
  await ask("Add a section", "Close",
    h("p", {}, missing.length ? "Each section is a type of card, with the tag of the same name on JanitorAI." : "All the sections are already there."),
    h("div", { className: "types" }, ...missing.map((s) =>
      h("button", { type: "button", onclick: () => { chosen = s.dir; dismiss(); } }, `${s.icon} ${s.label}`))));
  if (!chosen) return;
  await api("section/add", { dir: chosen });
  await refresh();
}

async function removeSection(dir: string) {
  await api("section/remove", { dir });
  await refresh();
}

let dragged: string | undefined;
const TREE_ITEMS = "#tree button, #tree .card";

/** Cards and sections closed in the tree, remembered by the browser for each world. */
const closed = {
  key: () => `closed:${state.root}`,
  read(): string[] { return JSON.parse(localStorage.getItem(this.key()) ?? "[]"); },
  write(places: string[]) { localStorage.setItem(this.key(), JSON.stringify(places)); },
  set(place: string, isClosed: boolean) {
    const others = this.read().filter((p) => p !== place);
    this.write(isClosed ? [...others, place] : others);
  },
};

/** Makes a card visible in the tree. */
function reveal(path: string) {
  for (const place of [topOf(path), ...ancestorsOf(path)]) closed.set(place, false);
}

/** What is directly in each destination, in the order of the tree. Folders of cards without their own card are there too. */
function childrenByPlace(): Map<string, string[]> {
  const paths = new Set(state.cards.flatMap((c) => (c.path === WORLD_CARD ? [] : [c.path, ...ancestorsOf(c.path)])));
  const places = new Map<string, string[]>();
  for (const path of paths) places.set(placeOf(path), [...(places.get(placeOf(path)) ?? []), path]);
  const number = (path: string, field: string) => { const card = cardAt(path); return Number((card && value(card, field)) ?? Infinity); };
  const compare = (a: number, b: number) => (a === b ? 0 : a - b);
  const rank = (path: string) => { const card = cardAt(path); return card ? typeOf(tagsOf(card)).rank : 0; };
  for (const [place, inside] of places) {
    // As in the generated list. Elsewhere, there is no list: as in the lorebook.
    const field = isCardPath(place) || place === LOCATIONS ? "rank" : "order";
    inside.sort((a, b) => (isCardPath(place) ? rank(a) - rank(b) : 0) || compare(number(a, field), number(b, field)) || nameAt(a).localeCompare(nameAt(b)));
  }
  return places;
}

/** A picture of the page of the world. */
const pictureUrl = (file: string) => `api/page/picture?${new URLSearchParams({ world: state.root, file })}`;
const cardImageUrl = (card: CardView) => `api/card/image?${new URLSearchParams({ world: state.root, path: card.path, version: card.image ?? "" })}`;
/** The small pictures of the tree, by address. A photo can be large: each one is only read once it shows, one at a time, and what is kept is small. */
const smallImages = new Map<string, HTMLCanvasElement>(), SMALL = 48;
let painting = Promise.resolve();
const whenShown = new IntersectionObserver((seen) => {
  for (const { isIntersecting, target } of seen) {
    if (!isIntersecting) continue;
    whenShown.unobserve(target);
    painting = painting.then(() => paint(target as HTMLCanvasElement));
  }
});
async function paint(canvas: HTMLCanvasElement) {
  const { address, icon } = canvas.dataset, context = canvas.getContext("2d")!;
  try {
    const picture = await createImageBitmap(await (await fetch(address!)).blob()), side = Math.min(picture.width, picture.height);
    // A face is at the top of a portrait.
    const small = await createImageBitmap(picture, (picture.width - side) / 2, 0, side, side, { resizeWidth: SMALL, resizeHeight: SMALL, resizeQuality: "high" });
    context.drawImage(small, 0, 0, SMALL, SMALL);
    picture.close();
    small.close();
  } catch { // its file cannot be read: as without an image
    context.font = `${SMALL * 0.7}px sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(icon!, SMALL / 2, SMALL / 2);
  }
}
function smallImage(card: CardView): HTMLCanvasElement {
  const address = cardImageUrl(card), known = smallImages.get(address);
  if (known) return known;
  const canvas = h("canvas", { width: SMALL, height: SMALL, ariaHidden: "true" });
  Object.assign(canvas.dataset, { address, icon: iconOf(card) });
  smallImages.set(address, canvas);
  whenShown.observe(canvas);
  return canvas;
}

function cardButton(card: CardView): HTMLElement {
  const own = preview.problems.filter((p) => p.path === card.path), by = offBy(card.path), world = card.path === WORLD_CARD;
  const level = own.some((p) => p.level === "error") ? "error" : own.length ? "warning" : undefined;
  // Not a <button>: Firefox does not let users drag buttons.
  const button = h("div", {
    className: `card${isOff(card) ? " off" : ""}`,
    title: `${world ? worldLabel() : nameOf(card)}\n${card.path}`, draggable: !world, tabIndex: 0,
    onclick: () => select(card.path),
    onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(card.path); } },
    ondragstart: (e) => { dragged = card.path; e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", card.path); setTimeout(showTargets); },
    ondragend: () => { dragged = undefined; renderTree(); },
  },
    card.image !== undefined ? h("span", { className: "type portrait", title: typeOf(tagsOf(card)).label }, smallImage(card)) : !world && h("span", { className: "type", title: typeOf(tagsOf(card)).label }, iconOf(card)),
    h("span", { className: "label" }, world ? worldLabel() : nameOf(card)),
    drafts.has(card.path) && h("span", { className: "mark" }, "unsaved"),
    isDraft(card.path) && h("span", { className: "mark", title: "Exported as disabled" }, "draft"),
    isOff(card) && h("span", { className: "mark", title: by ? `Off because ${nameOf(by)} is off` : "Disabled" }, by ? "parent off" : "off"),
    isListed(card) && !isOff(card) && !withoutEmptyHeadings(bodyOf(card)).trim() && h("span", { className: "mark", title: "It has no text: only a line in a list" }, "list only"),
    level && h("span", { className: `mark ${level}`, title: own.map((p) => p.message).join("\n") }, level === "error" ? "error" : String(own.length)));
  button.dataset.key = card.path;
  button.setAttribute("role", "button");
  button.setAttribute("aria-current", String(card.path === openPath));
  return button;
}

/** Stands for the card of the world or of a folder that has none yet. Clicking it creates the card. */
const missingButton = (label: string, create: () => Promise<void>) =>
  h("button", { className: "card", title: `Describe ${label}`, onclick: () => void attempt(create) },
    h("span", { className: "label" }, label), h("span", { className: "mark" }, "no card yet"));

const addButton = (label: string, create: () => Promise<void>) =>
  h("button", { className: "icon", title: label, ariaLabel: label, onclick: () => void attempt(create) }, "+");

function toggleButton(folder: string, label: string, isOpen: boolean): HTMLElement {
  const text = `${isOpen ? "Close" : "Open"} ${label}`;
  const button = h("button", {
    className: "icon", title: text, ariaLabel: text, onclick: () => { closed.set(folder, isOpen); renderTree(); },
  }, isOpen ? "▾" : "▸");
  button.dataset.key = `toggle ${folder}`;
  return button;
}

/** Whether the dragged card can go to `to`: not where it already is, nor inside itself. */
const canDrop = (to: string) => dragged !== undefined && placeOf(dragged) !== to && to !== dragged && !isInside(to, dragged);

/** Shows where the dragged card can be dropped, and what moves with it. */
function showTargets() {
  if (!dragged) return;
  $("tree").classList.add("dragging");
  for (const el of document.querySelectorAll<HTMLElement>("#tree [data-to]")) {
    const to = el.dataset.to!;
    el.classList.toggle("target", canDrop(to));
    el.classList.toggle("moving", to === dragged || isInside(to, dragged));
  }
}

/** Lets cards be dropped on `el` to move them to `to`. */
function dropTarget(el: HTMLElement, to: string): HTMLElement {
  el.dataset.to = to;
  el.ondragover = (e) => {
    if (!canDrop(to)) return;
    e.preventDefault();
    el.classList.add("drop");
  };
  el.ondragleave = (e) => { if (!el.contains(e.relatedTarget as Node | null)) el.classList.remove("drop"); };
  el.ondrop = (e) => {
    e.preventDefault();
    const path = dragged;
    dragged = undefined;
    renderTree();
    if (path) void attempt(() => move(path, to));
  };
  return el;
}

function renderTree() {
  if (dragged) return; // rebuilding the tree would cancel the drag
  $("tree").classList.remove("dragging");
  const query = $<HTMLInputElement>("filter").value.trim().toLowerCase();
  const matches = (c: CardView) => [nameOf(c), c.path.split("/").at(-1)!, notesOf(c), ...((value(c, "keys") as unknown[] | null) ?? [])]
    .some((s) => String(s).toLowerCase().includes(query));
  // A card that matches is shown with the ones that contain it.
  const shown = new Set(query ? state.cards.filter(matches).flatMap((c) => [c.path, ...ancestorsOf(c.path)]) : []);
  const places = childrenByPlace(), closedPlaces = new Set(closed.read());
  const isOpen = (place: string) => query !== "" || !closedPlaces.has(place);
  const cardsIn = (place: string) => (places.get(place) ?? []).filter((path) => !query || shown.has(path));
  const inner = (paths: string[]) => paths.length > 0 && h("div", { className: "children" }, ...paths.map(node));
  const closedCount = (place: string, count: number) => !isOpen(place) && count > 0 && h("span", { className: "mark count-inside" }, String(count));

  const node = (path: string): HTMLElement => {
    const card = cardAt(path), inside = cardsIn(path), open = isOpen(path);
    const unreadable = state.invalid.some((i) => i.path === path);
    return h("div", { className: "node" },
      dropTarget(h("div", { className: "row-line" },
        inside.length ? toggleButton(path, nameAt(path), open) : h("span", { className: "no-toggle" }),
        card ? cardButton(card) : unreadable ? h("span", { className: "card" }, nameAt(path), h("span", { className: "mark error" }, "unreadable"))
          : missingButton(nameAt(path), () => createMissing(path)),
        closedCount(path, allInside(path).length),
        card && addButton(`New card in ${nameAt(path)}`, () => createNew(path))), path),
      open && inner(inside));
  };

  const group = (dir: string) => {
    const cards = cardsIn(dir), isSection = !dir.startsWith("_"), open = isOpen(dir);
    if (query && !cards.length) return [];
    const { icon, label } = isSection ? sectionType(dir) : { icon: "", label: placeName(dir) };
    const isRemovable = isSection && dir !== CHARACTERS && dir !== LOCATIONS && ![...state.cards, ...state.invalid].some((c) => topOf(c.path) === dir);
    return [h("div", { className: "group" },
      dropTarget(h("div", { className: "row-line heading" },
        cards.length ? toggleButton(dir, label, open) : h("span", { className: "no-toggle" }),
        h("h3", {}, icon ? `${icon} ${label}` : label),
        closedCount(dir, state.cards.filter((c) => topOf(c.path) === dir).length),
        isRemovable && h("button", { className: "icon", title: `Remove the empty section ${label}`, ariaLabel: `Remove the empty section ${label}`, onclick: () => void attempt(() => removeSection(dir)) }, "×"),
        dir !== INBOX && addButton(newCardTitle(dir), () => createNew(dir))), dir),
      dir === INBOX && open && h("p", { className: "hint" }, "These cards have no type yet. Drag each one to a section, or open it and choose its Type."),
      dir === DRAFTS && open && cards.length > 0 && h("p", { className: "hint" }, "Exported as disabled: they never trigger. To publish one, drag it to a section or to a card."),
      open && inner(cards),
      !cards.length && h("div", { className: "empty" }, dir === DRAFTS ? "Drag a card here to work on it" : "No card yet"))];
  };

  const world = cardAt(WORLD_CARD), loose = cardsIn("");
  const worldGroup = h("div", { className: "group world" },
    h("div", { className: "row-line heading" },
      world ? cardButton(world) : missingButton(worldLabel(), () => createWorldCard()),
      addButton("Add a section", addSection)),
    ...sectionsShown().flatMap(group));

  const keyOf = (el: Element | null | undefined) => el instanceof HTMLElement ? el.dataset.key ?? el.title : "";
  const focused = keyOf(document.activeElement?.closest(TREE_ITEMS));
  $("tree").replaceChildren(worldGroup, ...(places.has(INBOX) ? group(INBOX) : []), ...group(DRAFTS),
    ...(loose.length ? [h("div", { className: "group" }, h("p", { className: "hint" }, "Files outside any section:"), inner(loose))] : []),
    ...state.invalid.map((i) => h("div", { className: "group" },
      h("div", { className: "empty" }, h("span", { className: "mark error" }, "unreadable "), `${i.path}: ${i.message}`))));
  const foldable = [...places.keys()].filter(Boolean), fold = $<HTMLButtonElement>("fold"), anyClosed = foldable.some((p) => closedPlaces.has(p));
  fold.textContent = anyClosed ? "▸" : "▾";
  fold.title = fold.ariaLabel = anyClosed ? "Open all" : "Close all";
  fold.disabled = query !== "" || !foldable.length;
  fold.onclick = () => { closed.write(anyClosed ? [] : foldable); renderTree(); };
  $("trash").replaceChildren(trashIcon(), h("span", { className: "label" }, "Trash can"),
    trashCount() > 0 && h("span", { className: "mark" }, String(trashCount())) || "");
  $("trash").setAttribute("aria-current", String(trashOpen));
  if (focused) [...document.querySelectorAll<HTMLElement>(TREE_ITEMS)].find((b) => keyOf(b) === focused)?.focus();
}

// --- Editor ---

let formPath: string | undefined;
let actions = h("div"), banner = h("div"), count = h("span"), rendered = h("pre");

function field(label: string, control: HTMLElement, className = ""): HTMLElement {
  return h("label", { className: `field ${className}` }, h("span", {}, label), control);
}

function textInput(card: CardView, name: string, placeholder = ""): HTMLInputElement {
  const input = h("input", { value: String(value(card, name) ?? ""), placeholder });
  input.oninput = () => change(current(card), name, input.value || null);
  return input;
}

function numberInput(card: CardView, name: string, placeholder: string): HTMLInputElement {
  const input = h("input", { type: "number", value: String(value(card, name) ?? ""), placeholder });
  input.oninput = () => { if (!input.validity.badInput) change(current(card), name, input.value === "" ? null : input.valueAsNumber); };
  return input;
}

function checkbox(card: CardView, name: string, label: string, fallback: boolean): HTMLElement {
  const input = h("input", { type: "checkbox", checked: Boolean(value(card, name) ?? fallback) });
  input.onchange = () => change(current(card), name, input.checked === fallback ? null : input.checked);
  return h("label", { className: "checkbox" }, input, label);
}

/** A list of words shown as removable tags. Enter, comma or leaving the field adds the typed word. */
function tagInput(card: CardView, name: string, label: string, inherited?: string[]): HTMLElement {
  const input = h("input", { placeholder: "Add…", ariaLabel: `Add to ${label}` });
  const box = h("div", { className: "tags", onclick: (e) => { if (e.target === box) input.focus(); } });
  const words = () => ((value(current(card), name) as unknown[] | null) ?? inherited ?? []).map(String);
  const update = (next: string[]) => {
    change(current(card), name, inherited ? (same(next, inherited) ? null : next) : next.length || name === "keys" ? next : null);
    draw();
    if (name !== "tags") showAccents();
  };
  const draw = () => {
    const hadFocus = document.activeElement === input;
    box.replaceChildren(...words().map((w, i) => h("span", { className: "tag" }, w,
      h("button", { type: "button", ariaLabel: `Remove ${w}`, onclick: () => { update(words().filter((_, j) => j !== i)); input.focus(); } }, "×"))), input);
    if (hadFocus) input.focus();
  };
  const commit = () => {
    const typed = splitKeys(input.value);
    input.value = "";
    const next = [...new Set([...words(), ...typed])];
    if (typed.length && !same(next, words())) update(next);
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); commit(); }
    else if (e.key === "Backspace" && !input.value && words().length) update(words().slice(0, -1));
  };
  // In a regular expression, a comma may be part of it: wait for Enter.
  input.oninput = () => { if (input.value.includes(",") && !input.value.trimStart().startsWith("/")) commit(); };
  input.onblur = () => { if (input.value.trim()) setTimeout(commit); };
  draw();
  if (name === "tags") showTags = draw;
  return h("div", { className: "field" }, h("span", {}, label), box);
}

/** Under the keys, when one of them has an accent. */
let showAccents = () => {};
function accentsField(card: CardView): HTMLElement {
  const box = h("div", {});
  showAccents = () => {
    const keys = ["keys", "secondary"].flatMap((k) => ((value(current(card), k) as unknown[] | null) ?? []).map(String)), short = [...new Set(keys.flatMap((k) => shortForm(k) ?? []))].filter((k) => !keys.includes(k));
    box.replaceChildren(...(short.length ? [checkbox(current(card), WITHOUT_ACCENTS, `Also without accents: ${short.join(", ")}`, true)] : []));
  };
  showAccents();
  return box;
}

const EDITED_HERE = new Set(["name", "level", "id", "order", "rank", "keys", "secondary", "logic", "tags", "summary", "keysRaw", "keysecondaryRaw", WITHOUT_ACCENTS,
  "enabled", "constant", "matchWholeWords", "case_sensitive", "probability", "minMessages"]);

/** Shows the JanitorAI and SillyTavern fields that the form does not edit, such as scripts, so that users know they are safe. */
function keptFields(card: CardView): HTMLElement | false {
  const { janitor, sillytavern, ...own } = card.meta, isEvent = isChanceEvent(card);
  const isShown = ([k]: [string, unknown]) => !(isEvent && ["sticky", "cooldown", "inclusionGroupRaw"].includes(k));
  const show = (title: string, kept: [string, unknown][]) => kept.length > 0 && h("div", { className: "field kept" }, h("span", {}, title),
    ...kept.map(([k, v]) => h("pre", {}, `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)));
  const groups = [
    show("Kept from JanitorAI and exported unchanged", [...Object.entries(own).filter(([k]) => !EDITED_HERE.has(k)).filter(isShown), ...Object.entries((janitor ?? {}) as Meta)]),
    show("Kept from SillyTavern, and only exported there", Object.entries((sillytavern ?? {}) as Meta).filter(isShown)),
  ];
  return groups.some(Boolean) && h("div", {}, ...groups);
}

/** The type of the open card, always up to date with its tags. */
let showType = () => {};

function typeInput(card: CardView): HTMLSelectElement {
  const select = h("select"), key = (tag = "") => tag.trim().toLowerCase();
  const mainOf = (c: CardView) => { const tags = tagsOf(c); return tags[mainTag(tags)] ?? ""; };
  showType = () => {
    const now = current(card), own = mainOf(now);
    // The spelling already used in this world, for a tag as for its section.
    const used = new Map(state.cards.map(mainOf).filter(Boolean).map((t) => [key(t), t]));
    const others = [...new Set([...used.values(), own])].filter((t) => t && !SECTIONS.some((s) => sameTag(s.tag, t)));
    select.replaceChildren(
      ...(own ? [] : [h("option", { value: "" }, "Choose…")]),
      ...SECTIONS.map((s) => h("option", { value: used.get(key(s.tag)) ?? s.tag }, `${s.icon} ${typeName(s.tag)}`)),
      ...others.map((t) => h("option", { value: t }, `${typeOf([t]).icon} ${typeName(t)}`)));
    select.value = [...select.options].find((o) => sameTag(o.value, own))?.value ?? "";
  };
  showType();
  select.onchange = () => {
    const now = current(card), next = withMainTag(tagsOf(now), select.value);
    change(now, "tags", same(next, now.folderTags) ? null : next);
    showTags();
  };
  return select;
}
/** Draws the tags of the open card again. */
let showTags = () => {};

/** Every place the card can go to: the sections, and any card that is not itself or inside it. */
function placeInput(card: CardView): HTMLSelectElement {
  const places = childrenByPlace();
  const cardsIn = (place: string, depth: number): HTMLOptionElement[] => (places.get(place) ?? []).flatMap((path) => {
    const inside = cardAt(path);
    return path === card.path ? [] : [
      h("option", { value: path, disabled: !inside }, `${"\u2003".repeat(depth)}${inside ? iconOf(inside) : ""} ${nameAt(path)}`), ...cardsIn(path, depth + 1)];
  });
  const select = h("select", {}, ...[...sectionsShown(), INBOX, DRAFTS].flatMap((dir) =>
    [h("option", { value: dir }, dir.startsWith("_") ? placeName(dir) : `${placeName(dir)} (section)`), ...cardsIn(dir, 1)]));
  select.value = placeOf(card.path);
  select.onchange = () => void attempt(async () => {
    try { await move(card.path, select.value); } finally { select.value = placeOf(openPath ?? card.path); }
  });
  return select;
}

/** Writes an automatic list where the cursor is. */
function insertList(card: CardView, body: HTMLTextAreaElement, list: string) {
  body.setRangeText(list, body.selectionStart, body.selectionEnd, "end");
  changeBody(current(card), body.value);
  body.focus();
}

/** Inserts an automatic list of any type, so that nobody has to learn how to write it. */
function listMenu(card: CardView, body: HTMLTextAreaElement): HTMLElement {
  const used = [...new Set(state.cards.map((c) => { const tags = tagsOf(c); return tags[mainTag(tags)]?.trim() ?? ""; }))];
  const tags = [...SECTIONS.map((s) => s.tag), ...used.filter((t) => t && !sectionNamed(t) && !/[{}]/.test(t))];
  const select = h("select", { className: "list-menu", ariaLabel: "Insert a list" }, h("option", { value: "" }, "Insert a list…"),
    h("option", { value: "{{children}}" }, "All types"),
    ...tags.map((t) => h("option", { value: listOf(t) }, `${typeOf([t]).icon} ${typeOf([t]).label} only`)));
  select.onchange = () => { insertList(card, body, select.value); select.value = ""; };
  return select;
}

/** Draws the headings to fill in again. */
let showHeadings = () => {};

/** Offers the headings for the type of the card, then tells what to write under those still empty. */
function headingsField(card: CardView, body: HTMLTextAreaElement): HTMLElement {
  const box = h("div", { className: "headings" });
  showHeadings = () => {
    const now = current(card), headings = now.path === WORLD_CARD ? [] : headingsFor(tagsOf(now)), there = headingsIn(bodyOf(now));
    const missing = headings.filter((x) => !there.has(x.title.toLowerCase())), empty = headings.filter((x) => there.get(x.title.toLowerCase()));
    box.replaceChildren(...[
      missing.length > 0 && h("button", {
        type: "button", title: `Adds ${missing.map((x) => x.title).join(", ")} at the end of the text`,
        onclick: () => {
          const { text, cursor } = addHeadings(body.value, headings);
          body.value = text;
          changeBody(current(card), text);
          body.focus();
          body.setSelectionRange(cursor, cursor);
        },
      }, missing.length === headings.length ? "Insert sections" : "Insert the missing sections"),
      empty.length > 0 && h("div", { className: "hint" }, "Still empty, so not sent to the model:",
        h("ul", {}, ...empty.map((x) => h("li", {}, h("strong", {}, x.title), `: ${x.hint}`)))),
    ].filter((x) => x !== false));
  };
  showHeadings();
  return box;
}

/** The text of the card, with a "?" that explains the automatic lists. */
function textField(card: CardView, placeholder: string): HTMLElement {
  const world = card.path === WORLD_CARD;
  const body = h("textarea", { className: "body", id: "card-text", value: bodyOf(card), placeholder });
  body.oninput = () => changeBody(current(card), body.value);
  const example = (list: string, meaning: string) => h("li", {},
    h("button", { type: "button", title: "Insert it in the text", onclick: () => insertList(card, body, list) }, list), ` ${meaning}`);
  const help = h("div", { className: "text-help", id: "text-help", hidden: !helpOpen },
    h("p", {}, `Automatic lists: write one of these in the text, or click it, and the model gets the list of the cards directly ${world ? "in the sections" : "inside this card"} instead.`),
    h("ul", {},
      example("{{children}}", "all of them, grouped by type"),
      example("{{children:location}}", "only the locations"),
      example("{{children:character}}", "only the characters, and so on with any type: item, faction, event…")),
    h("p", {}, "Each line of the list is a card's name and its short description. It stays up to date by itself, and leaves out the cards that are off. The result is below, in “Text as the model gets it”."));
  const button = h("button", {
    type: "button", className: "help", title: "How to list the cards inside", ariaLabel: "How to list the cards inside", ariaExpanded: String(helpOpen),
    onclick: () => { helpOpen = !helpOpen; help.hidden = !helpOpen; button.ariaExpanded = String(helpOpen); },
  }, "?");
  button.setAttribute("aria-controls", help.id);
  return h("div", { className: "field" },
    h("div", { className: "text-label" }, h("label", { htmlFor: body.id }, "Text"), button),
    help, body, h("div", { className: "under-text" }, headingsField(card, body),
      (world || allInside(card.path).length > 0 || LIST.test(bodyOf(card))) && listMenu(card, body)));
}
let helpOpen = false;

/** The way back of Open its card. A card with several bots has one button for each. */
function botButtons(card: CardView): Child[] {
  const bots = state.bots.filter((b) => ownCardOf(b)?.path === card.path);
  if (bots.length) return bots.map((b) => h("button", { onclick: () => selectBot(b.file) }, bots.length > 1 ? `Open bot: ${botName(b)}` : "Open its bot"));
  return [typeOf(tagsOf(card)).label === sectionIn(CHARACTERS)?.label && h("button", { onclick: () => void attempt(() => createBot(current(card))) }, "Make a bot from this card…")];
}

const isChanceEvent = (card: CardView) => isByChance({ meta: { probability: value(card, "probability") }, tags: tagsOf(card) });
const timesOf = (card: CardView) => (value(card, "sillytavern") ?? {}) as Meta;
/** Draws the settings of an event by chance again, and those under "When it triggers". */
let showChance = () => {};
/** What an event had before its box was unticked, to find it again. */
const chancesBefore = new Map<string, Meta>();

/** Changes how long an entry lasts, or its pause. Its other settings for SillyTavern stay. */
function changeTimes(card: CardView, times: Record<string, number | undefined>) {
  const next = Object.fromEntries(Object.entries({ ...timesOf(card), ...times }).filter(([, v]) => v !== undefined));
  change(card, "sillytavern", Object.keys(next).length ? next : null);
}

/** For an event: whether it comes up by chance, and when, in plain words. */
function chanceField(card: CardView, advanced: HTMLElement): HTMLElement {
  const box = h("div", {}), FIELDS = ["probability", "constant", "minMessages", "inclusionGroupRaw"];
  const now = () => current(card);
  const turn = (isOn: boolean) => {
    const { sticky, cooldown } = timesOf(now()) as Record<string, number | undefined>;
    if (isOn) {
      const had = chancesBefore.get(card.path);
      if (had) for (const f of FIELDS) change(now(), f, had[f] ?? null);
      else {
        change(now(), "probability", USUAL.probability);
        // With keys, it waits for them, as the card did so far.
        if (!((value(now(), "keys") as unknown[] | undefined) ?? []).length) change(now(), "constant", true);
      }
      changeTimes(now(), (had?.times as Record<string, number | undefined> | undefined) ?? { sticky: sticky ?? USUAL.sticky, cooldown: cooldown ?? USUAL.cooldown });
    } else {
      chancesBefore.set(card.path, { ...Object.fromEntries(FIELDS.map((f) => [f, value(now(), f)])), times: { sticky, cooldown } });
      for (const f of FIELDS) change(now(), f, null);
      changeTimes(now(), { sticky: undefined, cooldown: undefined });
    }
    showChance();
    document.getElementById("by-chance")?.focus();
  };
  showChance = () => {
    const isEvent = isOfType(tagsOf(now()), EVENT), isOn = isChanceEvent(now());
    advanced.replaceChildren(...(isOn ? [] : [explained("constant", checkbox(now(), "constant", "Always active", false)), h("div", { className: "row" }, explained("probability", field("Probability (%)", numberInput(now(), "probability", "100"))), explained("minMessages", field("Minimum messages", numberInput(now(), "minMessages", "0"))))]));
    if (!isEvent) return box.replaceChildren();
    const tick = h("input", { id: "by-chance", type: "checkbox", checked: isOn, onchange: () => turn(tick.checked) });
    const top = h("label", { className: "checkbox" }, tick, "🎲 It happens by chance, while the story goes on");
    if (!isOn) return box.replaceChildren(top);
    const said = h("p", { className: "said-chance", role: "status" }), shared = h("p", { className: "hint" });
    const tell = () => {
      const group = String(value(now(), "inclusionGroupRaw") ?? "").trim(), rivals = !group ? 0 : state.cards.filter((c) => c.path !== card.path && isEnabled(c) && !offBy(c.path) && isChanceEvent(c) && String(value(c, "inclusionGroupRaw") ?? "").trim() === group).length;
      const meta = { probability: value(now(), "probability"), minMessages: value(now(), "minMessages"), inclusionGroupRaw: group, sillytavern: timesOf(now()) };
      said.textContent = expectation(timingOf({ meta }, rivals));
      shared.textContent = isCutShort(meta) ? "⚠ SillyTavern cannot do all three: in a group, an event with a pause only lasts for one reply. Remove the group, the pause or the duration." : !rivals ? "" : `It shares its group with ${countOf(rivals, "other event")}. SillyTavern picks one of them before it rolls the dice, so its chance is about ${Math.round(timingOf({ meta }, rivals).chance * 10) / 10}% when they can all come up.`;
    };
    /** A whole number. What cannot be one is not kept. */
    const count = (start: number | undefined, least: number, most: number, keep: (n: number | undefined) => void, placeholder = "") => {
      const input = h("input", { type: "number", min: String(least), max: String(most), value: start ? String(start) : "", placeholder });
      input.oninput = () => { if (!input.checkValidity() || (!input.value && !placeholder)) return; keep(input.valueAsNumber || undefined); tell(); };
      return input;
    };
    const { sticky, cooldown } = timesOf(now()) as Record<string, number | undefined>, isOnce = (cooldown ?? 0) >= ONCE;
    const where = h("select", { onchange: () => { change(now(), "constant", where.value === "any" ? true : null); showWhere(); } }, new Option("Anywhere", "any"), new Option("Only when one of its keys is in the chat", "keys"));
    where.value = value(now(), "constant") ? "any" : "keys";
    const whereHint = h("p", { className: "hint" }), showWhere = () => { whereHint.textContent = where.value === "any" ? "" : "The name of a place, for example: a storm that only breaks out at the harbor."; };
    showWhere();
    const pause = count(isOnce ? USUAL.cooldown : cooldown, 1, ONCE - 1, (n) => changeTimes(now(), { cooldown: n }), "No pause"), once = h("input", { type: "checkbox", checked: isOnce });
    pause.disabled = isOnce;
    once.onchange = () => { pause.disabled = once.checked; changeTimes(now(), { cooldown: once.checked ? ONCE : pause.valueAsNumber || undefined }); tell(); };
    const groups = [...new Set(state.cards.filter(isChanceEvent).map((c) => String(value(c, "inclusionGroupRaw") ?? "").trim()).filter(Boolean))];
    const group = h("input", { value: String(value(now(), "inclusionGroupRaw") ?? ""), placeholder: "weather" });
    group.setAttribute("list", "event-groups");
    group.oninput = () => { change(now(), "inclusionGroupRaw", group.value.trim() || null); tell(); };
    tell();
    box.replaceChildren(top, h("div", { className: "by-chance" },
      field("Where", where), whereHint,
      h("div", { className: "row" },
        field("Chance per reply (%)", count(value(now(), "probability") as number, 1, 99, (n) => change(now(), "probability", n))),
        field("Lasts (messages)", count(sticky, 1, 1000, (n) => changeTimes(now(), { sticky: n }), "One reply")),
        field("Pause (messages)", pause),
        field("Not before message", count(value(now(), "minMessages") as number | undefined, 1, ONCE, (n) => change(now(), "minMessages", n ?? null), "Any time"))),
      h("label", { className: "checkbox" }, once, "Only once in a chat"),
      field("Never at the same time as the other events of this group", group), h("datalist", { id: "event-groups" }, ...groups.map((g) => h("option", { value: g }))),
      said, shared,
      h("p", { className: "hint" }, "Write its text as what happens now, and what to do with it: “A storm breaks over the harbor. {{char}} notices it, and it changes the scene.” Your messages count, and so do those of the bot."),
      h("p", { className: "hint" }, "SillyTavern rolls the dice by itself, at each reply. For JanitorAI, the export also gives you a script to paste there, which does the same.")));
  };
  showChance();
  return box;
}

/** What the author keeps for themselves. The server leaves it out of all that goes out, see notes.ts. */
function notesField(card: CardView): HTMLElement {
  const notes = h("textarea", { className: "notes", value: notesOf(card), ariaLabel: "Private notes", placeholder: "What is still undecided, what this card hides, what the scene is for…" });
  notes.oninput = () => changeNotes(current(card), notes.value);
  return h("details", { className: "private-notes", open: notesOf(card) !== "" }, ...helpedSummary("🔒 Private notes", "notes-help", "Only for you. Never exported, never in the image of a bot, and never sent to an AI."), notes);
}

const SILENT = {
  chance: "The model does not get it: that event comes up by chance, and this would tell it before. Write this link on the event instead.",
  off: "The model does not get it: that card is off, or a draft.", level: "The model does not get it: that card waits for a level of the story.",
  gone: "That card is not there any more.", empty: "Say in a few words what ties them.",
};
/** What is under each link: the sentence that the model gets, or why it gets none. */
let showLinks = () => {};

/** What ties the card to others, in a few words. The other card shows it too, see renderMentions. */
function linksField(card: CardView): HTMLElement {
  type Row = Link & { isSecret: boolean; said: HTMLElement };
  const row = (l: Link, isSecret: boolean): Row => ({ ...l, isSecret, said: h("p", { className: "hint" }) });
  let rows = [...linksIn(card).map((l) => row(l, false)), ...secretLinksOf(card).map((l) => row(l, true))];
  const others = state.cards.filter((c) => c.path !== card.path).map((c) => ({ path: c.path, name: nameOf(c), icon: iconOf(c) })).sort((a, b) => a.name.localeCompare(b.name));
  const told = (isSecret: boolean) => rows.filter((r) => r.to && r.isSecret === isSecret), plain = (list: Row[]) => list.map(({ to, text }) => ({ to, text }));
  const keep = () => { changeLinks(current(card), plain(told(false)), plain(told(true))); showLinks(); };
  const list = h("div", { className: "links" });
  const draw = () => list.replaceChildren(...rows.map((r) => {
    const to = h("select", { ariaLabel: "Card" }, h("option", { value: "" }, "Choose a card…"), r.to !== "" && !others.some((o) => o.path === r.to) && h("option", { value: r.to }, `${r.to}, which is no longer there`),
      ...others.map((o) => h("option", { value: o.path }, `${o.icon} ${o.name}`)));
    to.value = r.to;
    to.onchange = () => { r.to = to.value; keep(); };
    const words = h("input", { value: r.text, placeholder: "owes him money", ariaLabel: "What ties them" }), secret = h("input", { type: "checkbox", checked: r.isSecret });
    words.oninput = () => { r.text = words.value; keep(); };
    secret.onchange = () => { r.isSecret = secret.checked; keep(); };
    return h("div", {}, h("div", { className: "link-row" }, to, words, h("label", { className: "checkbox" }, secret, "Only for me"),
      h("button", { type: "button", title: "Remove this link", ariaLabel: "Remove this link", onclick: () => { rows = rows.filter((o) => o !== r); keep(); draw(); } }, "✕")), r.said);
  }));
  draw();
  showLinks = () => {
    const sent = told(false);
    for (const r of rows) {
      const is = preview.open?.links[sent.indexOf(r)];
      r.said.textContent = !r.to ? "" : r.isSecret ? "🔒 Only you see it, like your private notes." : !is ? "" : "silent" in is ? SILENT[is.silent] : `The model gets: ${is.sentence}`;
    }
  };
  showLinks();
  return h("details", { className: "links-field", open: rows.length > 0 }, ...helpedSummary("Links to other cards", "links-help", "What ties this card to another one. Write it once, on one of the two: the other one shows it too. Each link adds a sentence to the end of the text that the model gets."),
    list, h("button", { type: "button", onclick: () => { rows.push(row({ to: "", text: "" }, false)); draw(); [...list.querySelectorAll("select")].at(-1)?.focus(); } }, "+ Link"));
}

/** What the browser and the server keep as it is. Anything else becomes a JPEG. */
const KEPT_IMAGES = ["image/png", "image/jpeg", "image/webp"], MAX_CARD_IMAGE = 12_000_000, MAX_CARD_SIDE = 4096;
async function setCardImage(path: string, image: File | null | { bot: string }) {
  const isKept = image instanceof File && KEPT_IMAGES.includes(image.type) && image.size <= MAX_CARD_IMAGE;
  const data = image instanceof File ? isKept ? await base64Of(image) : await toJpeg(image, MAX_CARD_SIDE, 0.92) : null;
  await api("card/image", { path, ...(image && "bot" in image ? image : { data }) });
  await refresh(false);
  if (image instanceof File && !isKept) toast(image.size > MAX_CARD_IMAGE ? `This picture is over ${MAX_CARD_IMAGE / 1_000_000} MB: the world has a smaller copy of it.` : "The world has a copy of this picture as a JPEG.");
}

/** What the image shows, with the unsaved changes of the page. */
function subjectOf(of: CardView | Bot): Subject {
  const world = cardAt(WORLD_CARD), setting = world ? bodyOf(world) : "";
  if ("file" in of) return { kind: "bot", name: botName(of), text: [botText(of, "description"), botText(of, "personality")].filter((t) => t.trim()).join("\n\n"), setting };
  const tags = tagsOf(of), isWorld = of.path === WORLD_CARD, summary = String(value(of, "summary") ?? "");
  if (!isWorld) return { kind: "card", name: nameOf(of), tags, summary, text: bodyOf(of), setting };
  const places = state.cards.filter((c) => c !== of && !isDraft(c.path) && isEnabled(c) && isOfType(tagsOf(c), "location"));
  const depth = (c: CardView) => c.path.split("/").length;
  return { kind: "world", name: nameOf(of), text: bodyOf(of), places: places.sort((a, b) => depth(a) - depth(b)).map(nameOf) };
}

/** The locations of the world, in the order of the tree, to use one as a background. */
const placesToBe = () => state.cards.filter((c) => c.path !== WORLD_CARD && !isDraft(c.path) && isEnabled(c) && isOfType(tagsOf(c), "location"));
const placeAt = (path: string): Background | undefined => { const card = cardAt(path); return card && { name: nameOf(card), summary: String(value(card, "summary") ?? ""), text: bodyOf(card) }; };
/** The nearest location that contains someone in the tree. */
function homeOf(of: CardView | Bot): string {
  const own = "file" in of ? ownCardOf(of) : of, places = placesToBe();
  for (let path = own && parentOf(own.path); path; path = parentOf(path)) if (places.some((c) => c.path === path)) return path;
  return "";
}

interface ImageChoices {
  name: string;
  /** The image shown now, and whether it can be removed. */
  src?: string;
  isOwn: boolean;
  note?: string;
  upload: () => void;
  set: (image: File | null) => Promise<void>;
  /** What the prompt is about, and the location where it is. */
  subject: () => [Subject, home: string];
  more?: { label: string; note: string; src: string; go: () => unknown };
}
/** After a click on an image: all that can be done with it. */
async function imageWindow({ name, src, isOwn, note, upload, set, subject, more }: ImageChoices) {
  const way = (label: string, note: string, go: () => unknown, image?: string) => h("button", { type: "button", className: "recent", onclick: () => { dismiss(); void attempt(async () => { await go(); }); } },
    image !== undefined && h("img", { src: image, alt: "" }), label, h("small", {}, note));
  const chosen = await choose(`Image of ${name}`, [{ label: "Close", value: "" }, ...(isOwn ? [{ label: "Remove", value: "remove", className: "remove" }] : [])],
    h("div", { className: src !== undefined ? "image-window" : "" }, src !== undefined && h("img", { className: "whole-image", src, alt: `Image of ${name}` }),
      h("div", { className: "ways" },
        more && way(more.label, more.note, more.go, more.src),
        way("Generate an image prompt…", "A text to paste in the image tool you like.", () => showImagePrompt(...subject())),
        way("Upload from this computer…", "Or drop the file on the image.", upload),
        document.body.dataset.guest === undefined && way("From a URL…", "The world keeps a copy.", () => imageFromUrl(set)),
        note && h("p", { className: "hint" }, note))));
  if (chosen === "remove" && await choose("Remove this image?", [{ label: "Remove", value: true, className: "remove" }], h("p", {}, "It is deleted from the world. Your original file is not touched."))) await set(null);
}

async function imageFromUrl(set: (image: File) => Promise<void>) {
  const link = h("input", { type: "url", required: true, placeholder: "https://example.com/portrait.png", autocomplete: "off", autofocus: true });
  await askUntilDone("Image from a URL", "Use this image", [field("Address of the image", link), h("p", { className: "hint" }, "The world keeps a copy, so it stays even if the site removes it. Use only images that you may use.")], async () => {
    toast("Downloading…");
    try {
      const { type, data } = await api<{ type: string; data: string }>("image/link", { link: link.value });
      const file = new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], `image.${type}`, { type: type === "jpg" ? "image/jpeg" : `image/${type}` });
      toast("");
      await set(file);
    } catch (e) { toast(""); throw e; }
  });
}

/** Made from the text, without any AI. The world remembers the style, so that its images go together. */
async function showImagePrompt(subject: Subject, home: string) {
  const OWN = "own", before = state.imageStyle ?? "", list = h("select", {});
  let mine = await api<ImageStyle[]>("image/styles", {});
  const own = h("input", { maxLength: MAX_STYLE, placeholder: "stained glass, deep blues and gold", ariaLabel: "My own style" });
  const title = h("input", { maxLength: 40, placeholder: "A name, to find it in all your worlds", ariaLabel: "Name of this style" });
  const keep = h("button", { type: "button", onclick: () => void (async () => {
    error.textContent = "";
    try { mine = await api<ImageStyle[]>("image/styles/save", { name: title.value, style: own.value }); pick(styleIn(own.value)); title.value = ""; restyle(); list.focus(); }
    catch (e) { error.textContent = (e as Error).message; (own.value.trim() ? title : own).focus(); }
  })() }, "Save");
  const ownFields = h("div", { className: "own-style" }, own, title, keep);
  /** Shows this style: one of the list, or the words of an own one. */
  const pick = (chosen: string) => {
    const options = (styles: ImageStyle[]) => styles.map(({ name, style }) => h("option", { value: style }, name));
    list.replaceChildren(h("option", { value: "" }, "None"), ...(mine.length ? [h("optgroup", { label: "My styles" }, ...options(mine)), h("optgroup", { label: "Others" }, ...options(STYLES))] : options(STYLES)), h("option", { value: OWN }, "My own…"));
    const isKnown = [...mine, ...STYLES].some((s) => s.style === chosen);
    list.value = isKnown || !chosen ? chosen : OWN;
    if (list.value === OWN) own.value = chosen;
    showOwn();
  };
  const showOwn = () => { ownFields.hidden = list.value !== OWN; };
  title.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); keep.click(); } }; // it would copy the prompt
  pick(before);
  const style = () => styleIn(list.value === OWN ? own.value : list.value);
  const box = h("textarea", { rows: 13, value: imagePrompt({ ...subject, place: placeAt(home) }, before), ariaLabel: "Prompt" }), error = h("p", { className: "form-error", role: "alert" });
  const advice = h("p", { className: "hint" }), advise = () => {
    advice.textContent = style() ? "The world remembers the style, so that all its images go together." : "Choose a style: it is what makes the images of a world go together. The world remembers it.";
  };
  const places = isPersonal(subject) ? placesToBe() : [], place = h("select", {}, h("option", { value: "" }, "None"), ...places.map((c) => h("option", { value: c.path }, nameOf(c))));
  place.value = home;
  place.onchange = () => { box.value = withPlace(box.value, placeAt(place.value)); };
  const restyle = () => { box.value = withStyle(box.value, style()); advise(); };
  advise();
  list.onchange = () => { showOwn(); if (!ownFields.hidden) own.focus(); restyle(); };
  own.oninput = restyle;
  const stop = new AbortController(), shorten = h("button", { type: "button", title: "Your AI provider gets this text, and keeps what an eye can see", onclick: () => void (async () => {
    const asked = box.value;
    shorten.disabled = box.readOnly = list.disabled = place.disabled = own.disabled = keep.disabled = true;
    shorten.textContent = "Shortening…";
    error.textContent = "";
    try { box.value = (await api<{ prompt: string }>("ai/image-prompt", { prompt: asked }, stop.signal)).prompt; }
    catch (e) { if (!stop.signal.aborted) error.textContent = (e as Error).message; }
    shorten.disabled = box.readOnly = list.disabled = place.disabled = own.disabled = keep.disabled = false;
    shorten.textContent = "Shorten with AI";
  })() }, "Shorten with AI");
  const isSure = await choose("Image prompt", [{ label: "Copy", value: true }, { label: "Close", value: false }],
    h("p", {}, "Paste it in any image tool, then put the image back here. Change what you like first."),
    field("Style", list), ownFields, advice, places.length > 0 && field("Background", place),
    box, state.ai.ready && h("div", { className: "row" }, shorten), error);
  stop.abort();
  const { root } = state, next = style();
  if (isSure && await copyText(box.value, "the prompt")) toast("Prompt copied");
  if (next !== before) { await api("image/style", { style: next }, undefined, root); await refresh(false); }
}

/** Shows the image of the open card again, once it changed. */
let showCardImage = () => {};
/** Width by height, by address: the form then has its shape at once the next time. */
const imageRatios = new Map<string, number>();
/** The image of a card, which can be dropped anywhere on its form. */
function cardImageField(path: string): HTMLElement {
  const input = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/*", hidden: true }), isWorld = path === WORLD_CARD, box = h("div", { className: `card-image${isWorld ? " wide-image" : ""}` });
  /** Its own, or for the world, the one of its page. */
  const address = (card: CardView) => card.image !== undefined ? cardImageUrl(card) : isWorld && state.pagePicture !== undefined ? pictureUrl(state.pagePicture) : undefined;
  input.onchange = () => void attempt(async () => {
    const chosen = input.files?.[0];
    input.value = ""; // so that the same file can be chosen again
    if (chosen) await setCardImage(path, chosen);
  });
  const open = async () => {
    const card = cardAt(path);
    if (!card) return;
    const bot = state.bots.find((b) => b.image !== undefined && ownCardOf(b)?.path === path), name = nameOf(card);
    await imageWindow({
      name, src: address(card), isOwn: card.image !== undefined, upload: () => input.click(), set: (image) => setCardImage(path, image), subject: () => [subjectOf(card), homeOf(card)],
      note: isWorld && card.image === undefined && address(card) !== undefined ? "It is the one of the page of the world. Another image here does not change the page." : "",
      ...(bot && { more: { label: "Use the image of its bot", note: botName(bot), src: imageUrl(bot), go: () => setCardImage(path, { bot: bot.file }) } }),
    });
  };
  showCardImage = () => {
    const card = cardAt(path);
    if (!card) return;
    const src = address(card), image = () => h("img", { src, alt: "", onload: (e) => {
      const { naturalWidth, naturalHeight } = e.target as HTMLImageElement;
      imageRatios.set(src!, naturalWidth / (naturalHeight || 1));
      fit();
    } });
    box.classList.toggle("empty-image", src === undefined);
    const fit = () => {
      const ratio = src === undefined || isWorld ? 0 : imageRatios.get(src) ?? 0;
      box.classList.toggle("landscape", ratio >= 1);
      box.style.setProperty("--ratio", String(ratio));
    };
    fit();
    box.replaceChildren(src !== undefined
      ? h("button", { type: "button", title: "See it whole, change it or remove it", ariaLabel: `Image of ${nameOf(card)}`, onclick: () => void attempt(open) }, isWorld && image(), image())
      : h("button", { type: "button", title: "Click to add an image to this card, or drop one on it. Only for you and for the page of the world: no export has it.", ariaLabel: "Add an image to this card", onclick: () => void attempt(open) },
        isOfType(tagsOf(card), "character") ? nobody() : h("span", { className: "of-type", ariaHidden: "true" }, path === WORLD_CARD ? "🗺️" : iconOf(card))), input);
  };
  showCardImage();
  return box;
}

function renderEditor() {
  updateAddress();
  showCardImage = () => {};
  foldsShown = [];
  void listVersions();
  if (tab === "bots" && !trashOpen) return renderBotEditor();
  const card = cardAt(openPath);
  formPath = openPath;
  if (!card) {
    actions = h("div");
    banner = h("div");
    showHeadings = () => {};
    if (trashOpen) return renderTrash();
    $("editor").replaceChildren(banner, h("p", { className: "empty" },
      state.cards.length ? "Pick a card on the left." : "No card yet. Create one with a + on the left, or bring your lorebook from JanitorAI with Import JSON."));
    renderActions();
    return;
  }
  const world = card.path === WORLD_CARD, parent = parentOf(card.path), by = offBy(card.path);
  const logic = h("select", { value: "" }, ...Object.entries(LOGIC_LABELS).map(([v, label]) => h("option", { value: v }, label)));
  logic.value = String(value(card, "logic") ?? "and_any");
  logic.onchange = () => change(current(card), "logic", logic.value === "and_any" ? null : logic.value);
  banner = h("div");
  actions = h("div", { className: "actions" });
  count = h("span", { className: "count" });
  rendered = h("pre");
  mentions = h("div", { className: "mentions" });
  const usual = h("div", {}), inList = isListed(card) && !isChanceEvent(card), keys = explained("keys", tagInput(card, "keys", "Keys"));
  keys.classList.add("main-field");
  $("editor").replaceChildren(h("div", { className: "form" },
    h("div", { className: "card-tools" }, actions,
      h("button", { id: "write-ai", className: state.ai.ready ? "" : "dimmed", onclick: () => void attempt(() => writeWithAi(current(card))) }, "Write with AI…"),
      ...botButtons(card),
      enabledSwitch(card),
      h("button", { className: "remove", title: "Remove", ariaLabel: "Remove", onclick: () => void attempt(() => remove(card)) }, trashIcon())),
    banner,
    isDraft(card.path) && h("p", { className: "hint" }, "Draft: exported as disabled, so it never triggers. Turn it on or change its place to publish it."),
    by && h("p", { className: "hint" }, `Off because ${nameOf(by)}, which contains it, is off. ${isEnabled(card)
      ? "It comes back on with it." : "It is also disabled itself, so it stays off when that one comes back on."}`),
    ...(world ? [
      h("div", { className: "sheet" }, cardImageField(card.path), h("div", { className: "facts" }, cardNameField(card), worldCounts())), keys, accentsField(card),
    ] : [
      h("div", { className: "card-head" }, cardImageField(card.path), h("div", { className: "facts" },
        cardNameField(card),
        h("div", { className: "type-and-place" }, labelled("Type", typeInput(card)), "in", labelled("Place in the tree", placeInput(card))),
        keys, accentsField(card),
        inList && field(parent ? `Short description in the list of ${nameAt(parent)}` : "Short description in the world's list",
          textInput(card, "summary", "Without it, only the name is listed")))),
    ]),
    chanceField(card, usual),
    textField(card, !world && !allInside(card.path).length && parent ? `Without a text, it is only a line in the list of ${nameAt(parent)}` : ""),
    linksField(card),
    notesField(card),
    foldField("when", "When it triggers", () => whenOf(current(card)),
      explained("secondary", tagInput(card, "secondary", "Secondary keys")),
      explained("logic", field("With secondary keys, trigger only if", logic)),
      h("div", { className: "row" },
        explained("matchWholeWords", checkbox(card, "matchWholeWords", "Match whole words", true)), explained("case_sensitive", checkbox(card, "case_sensitive", "Case sensitive", false))),
      usual, levelField(card), timeField(card)),
    foldField("rest", "Order and tags", () => [`position ${value(current(card), "order") ?? "last"}`, ...(inList && value(current(card), "rank") != null ? [`rank ${value(current(card), "rank")}`] : [])].join(", "),
      h("div", { className: "row" }, explained("order", field("Position in the lorebook", numberInput(card, "order", "last"))),
        inList && explained("rank", field("Rank in the list", numberInput(card, "rank", "last")))),
      explained("tags", tagInput(card, "tags", "Tags", card.folderTags)),
      keptFields(card),
      h("div", { className: "path" }, `world/${card.path}`, h("br"), `id: ${card.meta.id ?? "none yet, JanitorAI assigns it on upload"}`)),
    h("details", { open: LIST.test(bodyOf(card)) }, h("summary", {}, "Text as the model gets it", count), rendered),
    mentions));
  showFolds();
  renderActions();
  renderCount();
  renderMentions();
}

/** What the world holds, by type. Each one leads to its part of the tree. */
function worldCounts(): HTMLElement {
  const byType = new Map<string, { icon: string; label: string; rank: number; tag: string; paths: string[] }>();
  for (const card of state.cards) {
    if (card.path === WORLD_CARD || isDraft(card.path)) continue;
    const tags = tagsOf(card), type = typeOf(tags), known = byType.get(type.label) ?? { ...type, tag: tags[mainTag(tags)] ?? "", paths: [] };
    byType.set(type.label, { ...known, paths: [...known.paths, card.path] });
  }
  return h("div", { className: "counts" },
    ...[...byType.values()].sort((a, b) => a.rank - b.rank).map(({ icon, label, tag, paths }) =>
      h("button", { type: "button", title: "Show in the tree", onclick: () => showInTree(label, paths) }, `${icon} ${paths.length} ${(paths.length === 1 && tag ? typeName(tag) : label).toLowerCase()}`)),
    state.bots.length > 0 && h("button", { type: "button", title: "Show the bots", onclick: () => showTab("bots") }, `💬 ${countOf(state.bots.length, "bot")}`));
}
/** The section of this type. Without one, as for an item that someone carries, the first card. */
function showInTree(label: string, paths: string[]) {
  const dir = sectionsShown().find((d) => paths.some((p) => topOf(p) === d) && sectionType(d).label === label), path = paths[0]!;
  $<HTMLInputElement>("filter").value = "";
  if (dir) closed.set(dir, false); else reveal(path);
  renderTree();
  const line = [...document.querySelectorAll<HTMLElement>("#tree [data-to]")].find((e) => e.dataset.to === (dir ?? path));
  line?.scrollIntoView({ block: dir ? "start" : "center" });
  line?.classList.add("pointed");
}
const labelled = <T extends HTMLElement>(label: string, control: T) => { control.ariaLabel = label; control.title = label; return control; };

/** The groups of settings that stay open from one card to the next. */
const openFolds = new Set<string>();
let foldsShown: (() => void)[] = [];
const showFolds = () => { for (const show of foldsShown) show(); };
/** Settings that few cards need, folded away. Its title says what is set inside. */
function foldField(id: string, title: string, said: () => string, ...content: Child[]): HTMLElement {
  const set = h("span", { className: "set" });
  foldsShown.push(() => { set.textContent = said(); });
  return h("details", { className: "settings", open: openFolds.has(id), ontoggle: (e) => { openFolds[(e.target as HTMLDetailsElement).open ? "add" : "delete"](id); } },
    h("summary", {}, title, set), h("div", { className: "form" }, ...content));
}
/** When a card comes up, in a few words: only what its keys do not say. */
function whenOf(card: CardView): string {
  const listOf = (name: string) => (value(card, name) as unknown[] | null | undefined) ?? [];
  const secondary = listOf("secondary").length, byChance = isChanceEvent(card), isConstant = Boolean(value(card, "constant")), probability = value(card, "probability"), least = value(card, "minMessages");
  const level = value(card, "level") as { from: string } | null | undefined, when = value(card, WHEN) as When | null | undefined;
  const said = [
    secondary > 0 && `${countOf(secondary, "secondary key")}, ${LOGIC_LABELS[String(value(card, "logic") ?? "and_any")]}`,
    !byChance && isConstant && "always active",
    !byChance && probability != null && probability !== 100 && `${probability}%`,
    !byChance && Boolean(least) && `from message ${least}`,
    value(card, "matchWholeWords") === false && "also inside words",
    Boolean(value(card, "case_sensitive")) && "case sensitive",
    level && `from ${level.from}`,
    when && whenText(when),
  ].filter(Boolean);
  return said.length ? said.join(" · ") : byChance ? "by chance" : listOf("keys").length ? "on its keys" : "";
}
/** What the options of a card do, for those whose name does not say it. By their name in the file. */
const OPTIONS: Record<string, string> = {
  keys: "When one of these words comes up in the chat, the model gets the text of this card.",
  secondary: "A second condition, for a key that comes up too often: the card then also needs these words. Most cards do not need any.",
  logic: "What the secondary keys must do for the card to come up. Without secondary keys, it changes nothing.",
  matchWholeWords: "With it, the key “art” is not found in “party”. Leave it ticked, unless a key is only a part of a word.",
  case_sensitive: "With it, the key “Rose” finds the person, and not the flower in “a rose”. But it also misses the name when someone types it without its capital.",
  constant: "The model gets this card with every message, without waiting for a key. It takes room all the time: keep it for what must never be forgotten.",
  probability: "The chance that the card comes up when its key is in the chat. At 50, it comes up about one time out of two.",
  minMessages: "The card stays silent until the chat has this many messages. Good for something that must not come out too early.",
  level: "The model only gets this card once the last reply of the bot says this level, or a later one. It is not in the list of the card that contains it either. For JanitorAI, the export also gives you a script to paste there, which does the same.",
  order: "When several cards come up together, it sets their order in what the model reads: a card with a higher number comes later. What comes last often weighs a little more. You can leave it alone.",
  rank: "Its place among the cards listed there: 1 comes first. Without a number, they follow the alphabet.",
  tags: "One of them gives the card its type, and its icon. The others are labels of your own. The model does not get them.",
};
/** A "?" that opens an explanation. */
function helpButton(id: string, about: string, help: string): [HTMLButtonElement, HTMLElement] {
  const text = h("div", { className: "text-help", id, hidden: true }, h("p", {}, help));
  const button = h("button", { type: "button", className: "help", title: "What it is for", ariaLabel: `What it is for: ${about}`, ariaExpanded: "false", onclick: (e) => {
    e.preventDefault(); // in a summary, it would fold
    const around = button.closest("summary")?.parentElement as HTMLDetailsElement | undefined;
    text.hidden = (!around || around.open) && !text.hidden;
    if (around) around.open = true;
    button.ariaExpanded = String(!text.hidden);
  } }, "?");
  button.setAttribute("aria-controls", id);
  return [button, text];
}
function helpedSummary(title: string, id: string, help: string): [HTMLElement, HTMLElement] {
  const [button, text] = helpButton(id, title, help);
  return [h("summary", {}, title, " ", button), text];
}
/** A field or a checkbox, with the "?" of its option. The "?" stays out of the label, which would click it. */
function explained(option: string, element: HTMLElement): HTMLElement {
  const isTick = element.classList.contains("checkbox"), [title, control] = [...element.children] as HTMLElement[];
  const [button, text] = helpButton(`help-${option}`, (isTick ? element : title!).textContent ?? "", OPTIONS[option]!);
  if (isTick) return h("div", { className: "explained" }, element, button, text);
  if (element instanceof HTMLLabelElement) control!.id = `option-${option}`;
  return h("div", { className: element.className }, h("div", { className: "option-label" },
    element instanceof HTMLLabelElement ? h("label", { htmlFor: control!.id }, title!.textContent) : title, button), text, control);
}

// --- Levels of a story ---

/** Each level of each bot, as a choice. */
const levelChoices = () => state.bots.flatMap((b) => {
  const levels = levelsOf(b.fields);
  return levels ? levels.list.map((l, index) => ({ bot: b.file, index, from: l.name, label: `${b.name}: ${levels.label}, ${l.name}` })) : [];
});

function levelField(card: CardView): HTMLElement | false {
  const now = value(card, "level") as { bot: string; from: string } | null | undefined, choices = levelChoices();
  if (!choices.length && !now) return false;
  const at = choices.findIndex((c) => c.bot === now?.bot && same(c.from.toLowerCase(), now.from.trim().toLowerCase()));
  const select = h("select", {}, h("option", { value: "" }, "Always"), now ? at < 0 && h("option", { value: "lost" }, `${now.from}, which is no longer there`) : false,
    ...choices.map((c, i) => h("option", { value: String(i) }, `From ${c.label}`)));
  select.value = at >= 0 ? String(at) : now ? "lost" : "";
  select.onchange = () => { if (select.value !== "lost") { const c = choices[Number(select.value)]; change(current(card), "level", select.value && c ? { bot: c.bot, from: c.from } : null); } };
  return explained("level", field("From which level of the story", select));
}

/** When the card comes up in the story, and its texts for each day. A card that has some always shows them, as its exports have them too. */
function timeField(card: CardView): HTMLElement | false {
  const when = value(card, WHEN) as When | null | undefined, daily = value(card, DAILY) as Draw[] | null | undefined;
  if (!state.experiments && !when && !daily) return false;
  const chosen = { days: new Set(when?.days), parts: new Set(when?.parts) };
  const said = h("p", { className: "hint" }), say = () => {
    const now = { ...(chosen.days.size && { days: DAYS.filter((d) => chosen.days.has(d)) }), ...(chosen.parts.size && { parts: PARTS.filter((p) => chosen.parts.has(p)) }) };
    said.textContent = Object.keys(now).length ? `The model only gets this card ${whenText(now)}, in the time of the story.` : "With nothing ticked, the time does not count.";
    return now;
  };
  const choices = (of: "days" | "parts", all: string[]) => h("div", { className: "row choices", role: "group", ariaLabel: of === "days" ? "Days of the week" : "Parts of the day" }, ...all.map((name) => {
    const box = h("input", { type: "checkbox", checked: chosen[of].has(name) });
    box.onchange = () => { chosen[of][box.checked ? "add" : "delete"](name); const now = say(); change(current(card), WHEN, Object.keys(now).length ? now : null); };
    return h("label", { className: "checkbox" }, box, name);
  }));
  say();
  let draws: Draw[] = (daily ?? []).map((d) => ({ ...d }));
  const rows = h("div", { className: "levels" }), keep = () => change(current(card), DAILY, draws.some((d) => d.text.trim()) ? draws.filter((d) => d.text.trim()) : null);
  const draw = () => rows.replaceChildren(...draws.map((d, i) => {
    const text = h("input", { value: d.text, maxLength: 2000, placeholder: ["It is sunny, with a light wind.", "It rains all day.", "A thick fog hides the harbor."][i] ?? "" }), weight = h("input", { type: "number", min: "1", max: "20", value: String(d.weight ?? 1) });
    text.oninput = () => { d.text = text.value; keep(); };
    weight.oninput = () => { if (!weight.checkValidity() || !weight.value) return; if (weight.valueAsNumber === 1) delete d.weight; else d.weight = weight.valueAsNumber; keep(); };
    return h("div", { className: "row" }, field(`Text ${i + 1}`, text, "wide"), field("How often", weight),
      h("button", { type: "button", title: "Remove this text", ariaLabel: `Remove text ${i + 1}`, onclick: () => { draws = draws.filter((_, j) => j !== i); keep(); draw(); } }, "✕"));
  }));
  draw();
  return h("details", { open: Boolean(when || daily) }, h("summary", {}, "Time of the story (experimental)"), h("div", { className: "form" },
    h("p", { className: "hint" }, "As soon as a card uses this, each bot starts its replies with a line such as [Day 3, Saturday, evening], and the lorebook reads the last one. In SillyTavern, the export does the rest. On JanitorAI, you also paste a script."),
    h("strong", {}, "When it comes up"), choices("parts", PARTS), choices("days", DAYS), said,
    h("strong", {}, "A text for each day, such as the weather"), h("p", { className: "hint" }, "One is drawn for each new day of the story, and stays until the next day. The model gets it after the text of the card, and never sees the others. With 3, a text comes three times as often as with 1."), rows,
    h("div", {}, h("button", { type: "button", onclick: () => { draws = [...draws, { text: "" }]; draw(); [...rows.querySelectorAll<HTMLInputElement>(".row")].at(-1)?.querySelector("input")?.focus(); } }, "+ Text"))));
}

/** The levels of a bot: a simple list. */
function levelsField(file: string): HTMLElement {
  const bot = botAt(file)!, saved = botValue(bot, LEVELS) as { label?: string; list?: Level[]; start?: string; pace?: number; points?: number } | "" | undefined;
  let list: Level[] = (saved ? saved.list ?? [] : []).map((l) => ({ ...l }));
  const label = h("input", { value: (saved && saved.label) || "Bond" }), rows = h("div", { className: "levels" });
  let start: Level | undefined = list.find((l) => l.name === (saved && saved.start)); // the level itself: its name can change
  const pace = h("input", { type: "number", min: "1", max: String(MAX_PACE), value: String((saved && saved.pace) || ""), placeholder: "None" });
  const points = h("input", { type: "number", min: String(MIN_POINTS), max: String(MAX_POINTS), value: String((saved && saved.points) || ""), placeholder: "None" });
  const hasPoints = state.experiments || points.value !== "";
  const starts = h("select", {}), showStarts = () => {
    starts.replaceChildren(...list.map((l, i) => h("option", { value: String(i) }, l.name || `Level ${i + 1}`)));
    starts.value = String(Math.max(0, start ? list.indexOf(start) : 0));
  };
  const keep = () => {
    changeBot(file, LEVELS, list.length ? { label: label.value, ...(start && list.indexOf(start) > 0 && { start: start.name }), ...(points.value ? { points: Number(points.value) } : pace.value && { pace: Number(pace.value) }), list } : "");
    pace.disabled = points.value !== "";
    showStarts();
  };
  starts.onchange = () => { start = list[Number(starts.value)]; keep(); };
  label.oninput = pace.oninput = points.oninput = keep;
  pace.disabled = points.value !== "";
  const draw = () => rows.replaceChildren(...list.map((level, i) => {
    const input = (key: keyof Level, name: string, placeholder: string) => {
      const box = h("input", { value: level[key] ?? "", placeholder });
      box.oninput = () => { if (box.value || key === "name") level[key] = box.value; else delete level[key]; list = [...list]; keep(); };
      return field(name, box, key === "name" ? undefined : "wide");
    };
    return h("div", { className: "row" }, input("name", `Level ${i + 1}`, ["Strangers", "Regular", "Friends", "Close"][i] ?? ""),
      input("leads", "What leads to it", i ? "They trust each other with something" : "Nothing: it is the lowest"), i > 0 && input("drops", "What makes it drop (optional)", "A promise broken, or a serious insult"), input("behavior", "How {{char}} is then (optional)", "Teases, and asks more questions"),
      h("button", { type: "button", title: "Remove this level", ariaLabel: `Remove level ${i + 1}`, onclick: () => { list = list.filter((_, j) => j !== i); keep(); draw(); } }, "✕"));
  }));
  draw();
  showStarts();
  return h("details", { open: list.length > 0 }, ...helpedSummary("Levels of the story", "levels-help", "The bot ends each reply with a line such as [Bond: Friends], goes up one level at a time, and down after something serious. In a card, you can then choose from which level it comes up. In SillyTavern, the export does the rest. On JanitorAI, you also paste a script."),
    h("div", { className: "form" },
      field("Label of the line", label), rows, h("div", { className: "row" }, field("The story starts at", starts), field("Messages before the next level (optional)", pace), hasPoints && field("Points before the next level (experimental, optional)", points)),
      h("p", { className: "hint" }, "With 30, for example, a level holds for 30 messages, yours and those of the bot, before the bot can go up again. It can still drop at any time. Only in SillyTavern: a script of JanitorAI does not see far enough to count."),
      hasPoints && h("p", { className: "hint" }, `With points, from ${MIN_POINTS} to ${MAX_POINTS}, small things add up: the bot gains one when {{user}} pleases {{char}}, and loses one when {{user}} hurts {{char}}. What leads to the next level is worth three. They are hidden in the last line of each reply, and replace the number of messages.`),
      h("div", {}, h("button", { type: "button", onclick: () => { list = [...list, { name: "" }]; keep(); draw(); [...rows.querySelectorAll<HTMLInputElement>(".row")].at(-1)?.querySelector("input")?.focus(); } }, "+ Level"))));
}

/** The level that the simulator plays at. */
let simLevel = "";
const levelNow = () => { const c = levelChoices().find((c) => `${c.bot}/${c.from}` === simLevel); return c && { bot: c.bot, index: c.index }; };
function renderSimLevel() {
  const choices = levelChoices(), select = h("select", { ariaLabel: "Level of the story" }, h("option", { value: "" }, "No level said yet"), ...choices.map((c) => h("option", { value: `${c.bot}/${c.from}` }, c.label)));
  if (!choices.some((c) => `${c.bot}/${c.from}` === simLevel)) simLevel = "";
  select.value = simLevel;
  select.onchange = () => { simLevel = select.value; schedulePreview(); };
  $("sim-level").replaceChildren(...(choices.length ? [select] : []));
}
/** Why a card stayed out. */
const blockedBy = () => ["secondary keys", state.cards.some((c) => c.meta.level) && "level", state.cards.some((c) => c.meta.when) && "time"].filter(Boolean).join(" or ");

/** The texts of a card where other cards can be named. */
const textsOf = (card: CardView) => `${String(value(card, "summary") ?? "")}\n\n${bodyOf(card)}`;
let mentions = h("div");

/** Finds the cards that a text names. The card of the world is everywhere, so it does not count. */
const nameFinder = () => mentionFinder(state.cards.filter((c) => c.path !== WORLD_CARD)
  .map((c) => ({ path: c.path, name: nameOf(c), keys: namingKeys({ meta: { probability: value(c, "probability") }, tags: tagsOf(c), keys: ((value(c, "keys") as unknown[] | null) ?? []).map(String) }) })), state.genericKeys);

/** The cards that the open card names, and those that name it. The card of the world is everywhere, so it only counts as one that names. */
function renderMentions() {
  const card = cardAt(openPath);
  if (!card || trashOpen || tab !== "world") return;
  const find = nameFinder();
  const row = (label: string, paths: string[]) => paths.length > 0 && h("div", {}, h("span", {}, label),
    ...paths.map((path) => h("button", { type: "button", title: `world/${path}`, onclick: () => select(path) }, `${iconOf(cardAt(path)!)} ${nameAt(path)}`)));
  const named = find(textsOf(card)).filter((path) => path !== card.path);
  const naming = card.path === WORLD_CARD ? [] : state.cards.filter((c) => c !== card && find(textsOf(c)).includes(card.path)).map((c) => c.path);
  const linked = card === undefined ? [] : state.cards.filter((c) => c.path !== card.path).flatMap((c) => [...linksIn(c).map((l) => ({ ...l, lock: "" })), ...secretLinksOf(c).map((l) => ({ ...l, lock: "🔒 " }))]
    .filter((l) => l.to === card.path).map((l) => h("button", { type: "button", title: `world/${c.path}`, onclick: () => select(c.path) }, `${l.lock}${iconOf(c)} ${nameOf(c)}${l.text.trim() && `: ${l.text.trim()}`}`)));
  const rows = [linked.length > 0 && h("div", {}, h("span", {}, "Linked from"), ...linked), row("Mentions", named), row("Mentioned by", naming)].filter((r) => r !== false);
  // Drawn again only for a change, to keep the focus.
  const next = h("div", {}, ...rows);
  if (next.innerHTML !== mentions.innerHTML) mentions.replaceChildren(...rows);
}

/** Saves the open card. If its name changed, offers to change it in the other cards too. */
async function saveOpen() {
  const path = openPath, before = cardAt(path)?.name, saved = await save(), after = cardAt(saved);
  if (before !== undefined && after && after.name !== before) await offerRename(before, after.name);
}

async function offerRename(from: string, to: string) {
  const others = state.cards.map((c) => c.name).filter((n) => n !== from);
  const found = state.cards.flatMap((card) => {
    const summary = replaceName(String(value(card, "summary") ?? ""), from, to, others), body = replaceName(bodyOf(card), from, to, others), notes = replaceName(notesOf(card), from, to, others);
    const words = [...linksIn(card), ...secretLinksOf(card)].flatMap((l) => replaceName(l.text, from, to, others).places);
    const places = [...summary.places, ...body.places, ...notes.places, ...words];
    return places.length ? [{ path: card.path, places, box: h("input", { type: "checkbox", checked: true }) }] : [];
  });
  if (!found.length) return;
  const place = ({ before, after }: { before: string; after: string }) => h("p", { className: "hint" }, `…${before}`, h("del", {}, from), " ", h("ins", {}, to), `${after}…`);
  if (!await choose(`Replace “${from}” in the texts too?`, [{ label: "Replace", value: true }, { label: "Not now", value: false }],
    h("p", {}, `${countOf(found.length, "card")} still ${found.length === 1 ? "has" : "have"} the former name. The keys do not change.`),
    h("div", { className: "report" }, ...found.map(({ path, places, box }) => h("div", {},
      h("label", { className: "checkbox" }, box, `${iconOf(cardAt(path)!)} ${nameAt(path)}`),
      ...places.slice(0, 3).map(place), places.length > 3 && h("p", { className: "hint" }, `and ${places.length - 3} more`)))))) return;
  let done = 0, unsaved = 0;
  for (const { path, box } of found) {
    const card = cardAt(path);
    if (!box.checked || !card) continue;
    const summary = replaceName(String(value(card, "summary") ?? ""), from, to, others), body = replaceName(bodyOf(card), from, to, others), notes = replaceName(notesOf(card), from, to, others);
    const hadDraft = drafts.has(path);
    if (summary.places.length) change(card, "summary", summary.text);
    if (body.places.length) changeBody(card, body.text);
    if (notes.places.length) changeNotes(card, notes.text);
    const inWords = (links: Link[]) => links.map((l) => ({ ...l, text: replaceName(l.text, from, to, others).text }));
    changeLinks(card, inWords(linksIn(card)), inWords(secretLinksOf(card)));
    if (hadDraft) unsaved++; // the user did not ask to save the rest
    else await save(path);
    done++;
  }
  renderEditor();
  toast(`${to} replaces ${from} in ${countOf(done, "card")}${unsaved ? `. ${unsaved} of them had other changes, and still ${unsaved === 1 ? "has" : "have"} to be saved` : ""}`);
}

// --- Bots ---

let tab: "world" | "bots" = "world";
let openBot: string | undefined;
/** Unsaved changes to bots, by file. */
const botDrafts = new Map<string, { hash: string; fields: Meta }>();
/** The bot the form was built for, and the version of its file. */
let botForm: { file: string; hash: string; image?: string } | undefined;
let showBotTokens = () => {};
/** Draws the image of the open bot again. */
let showBotImage = () => {};

const botAt = (file?: string) => state.bots.find((b) => b.file === file);
const botValue = (bot: Bot, key: string) => { const draft = botDrafts.get(bot.file)?.fields; return draft && key in draft ? draft[key] : bot.fields[key]; };
const botText = (bot: Bot, key: string) => String(botValue(bot, key) ?? "");
const botName = (bot: Bot) => botText(bot, "name").trim() || bot.name;
const greetingsOf = (bot: Bot) => ((botValue(bot, GREETINGS) as unknown[] | null) ?? []).map(String);
/** Same estimate as for the cards. */
const tokensOf = (text: string) => Math.round([...text].length / 4);

function changeBot(file: string, key: string, next: unknown) {
  const bot = botAt(file);
  if (!bot) return;
  let draft = botDrafts.get(file);
  if (!draft) botDrafts.set(file, draft = { hash: bot.hash, fields: {} });
  const saved = bot.fields[key] ?? (key === GREETINGS || key === TAGS ? [] : "");
  if (same(saved, next) && draft.hash === bot.hash) delete draft.fields[key];
  else draft.fields[key] = next;
  if (!Object.keys(draft.fields).length) botDrafts.delete(file);
  renderBots();
  renderActions();
  showBotTokens();
}

async function saveBot(file = openBot) {
  const draft = file && botDrafts.get(file);
  if (!file || !draft) return;
  const sent = { ...draft.fields };
  if ("name" in sent && !String(sent.name).trim()) throw new Error("Give the bot a name.");
  let hash: string, library: BotSaved["library"];
  try { ({ hash, library } = await api<BotSaved>("bot/save", { file, hash: draft.hash, fields: sent })); }
  catch (e) {
    if (e instanceof ApiError && e.status === 409) return refresh();
    throw e;
  }
  // Text typed while saving stays a draft, now on top of the saved version.
  for (const [key, value] of Object.entries(sent)) if (same(draft.fields[key], value)) delete draft.fields[key];
  draft.hash = hash;
  if (!Object.keys(draft.fields).length) botDrafts.delete(file);
  if (botForm?.file === file) botForm.hash = hash; // the form already shows what was saved
  await refresh();
  tellLibrary(library);
}

/** A bot that is saved also goes to the library. Only what is new or wrong is worth a word. */
function tellLibrary(library: BotSaved["library"]) {
  if (library.problem !== undefined) toast(`Saved. Its image in your library did not change. ${library.problem}`);
  else if (library.kind === "added") toast("Saved, and added to your library");
}

function showTab(next: typeof tab) {
  tab = next;
  trashOpen = false;
  renderTree();
  renderBots();
  renderEditor();
}

function selectBot(file: string) {
  const isOther = file !== openBot || tab !== "bots";
  openBot = file;
  showTab("bots");
  if (isOther) $("editor").scrollTop = 0;
}

function renderBots() {
  for (const t of ["world", "bots"] as const) $(`tab-${t}`).ariaSelected = String(tab === t);
  $("tab-bots").textContent = state.bots.length ? `Bots (${state.bots.length})` : "Bots";
  $("nav-tools").hidden = $("tree").hidden = tab !== "world";
  $("bots").hidden = tab !== "bots";
  const button = (bot: Bot) => {
    const el = h("button", { className: "card", title: `bots/${bot.file}`, onclick: () => selectBot(bot.file) },
      h("span", { className: "thumb" }, bot.image !== undefined && h("img", { src: imageUrl(bot), alt: "" })),
      h("span", { className: "label" }, botName(bot)), botDrafts.has(bot.file) && h("span", { className: "mark" }, "unsaved"));
    el.setAttribute("aria-current", String(!trashOpen && bot.file === openBot));
    return el;
  };
  $("bots").replaceChildren(
    ...state.bots.map(button),
    ...state.invalidBots.map((i) => h("div", { className: "empty" }, h("span", { className: "mark error" }, "unreadable "), `bots/${i.file}: ${i.message}`)),
    h("button", { className: "new", onclick: () => void attempt(() => createBot()) }, "+ New bot"),
    h("button", { className: "new", onclick: () => void attempt(importImage) }, "Import from an image…"),
    h("p", { className: "hint" }, "A bot is a character you chat with. It is not part of the lorebook."));
}

/** Creates a bot, from the text of a card if given, and opens it. */
async function createBot(card?: CardView) {
  if (card && drafts.has(card.path)) return toast("Save or revert this card first");
  const name = h("input", { required: true, autofocus: true, value: card ? nameOf(card) : "" });
  await askUntilDone(card ? `Make a bot from ${nameOf(card)}` : "New bot", "Create", [
    card && h("p", {}, "Its description starts with the text of this card. The card stays in the world: the export of the bot leaves it out, unless you choose otherwise. On JanitorAI, turn it off if the model should not get the same text twice."),
    field("Name", name),
  ], async () => {
    const { file } = await api<{ file: string }>("bot/create", { name: name.value, card: card?.path });
    await refresh();
    selectBot(file);
  });
}

async function removeBot(bot: Bot) {
  if (!await choose(`Remove ${botName(bot)}?`, [{ label: "Remove", value: true, className: "remove" }],
    h("p", {}, "You can restore it from the trash can, at the bottom left."))) return;
  await api("bot/remove", { file: bot.file, hash: botAt(bot.file)?.hash });
  botDrafts.delete(bot.file);
  openBot = undefined;
  await refresh();
}

async function copyText(text: string, what: string, otherwise = "") {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const box = h("textarea", { value: text, rows: 10, readOnly: true, autofocus: true, onfocus: () => box.select() });
    await ask(`Copy ${what} by hand`, "Done", h("p", {}, `The browser refused access to the clipboard. Press Ctrl+C${otherwise}.`), box);
    return false;
  }
  return true;
}

function downloadFile(name: string, content: string | Uint8Array<ArrayBuffer>, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

type Delivery = "copy" | "download";
const COPY = { label: "Copy to clipboard", value: "copy" as Delivery }, DOWNLOAD = { label: "Download", value: "download" as Delivery };
const DONE: Record<Delivery, string> = { copy: "copied", download: "downloaded" };

/** Copies or downloads an export. False if the user had to copy it by hand. */
async function deliver(how: Delivery, fileName: string, json: string, what = "the JSON"): Promise<boolean> {
  if (how === "copy") return copyText(json, what, ", or export again and choose Download");
  downloadFile(fileName, json);
  return true;
}

const chainOption = () => {
  const chain = h("input", { type: "checkbox" });
  return { chain, content: [
    h("label", { className: "checkbox" }, chain, "The text of a card can trigger other cards"),
    h("p", { className: "hint" }, "Off, only the chat triggers cards. On, a card also brings the ones its text names: a card with a list can bring everything in that list, which takes more tokens."),
  ] };
};

const PRONOUNS_EXTENSION = "https://github.com/SillyTavern/SillyTavern-Pronouns";

/** What to know after an export to SillyTavern, if anything. */
async function showNotes({ notKept, pronouns }: Pick<SillyTavernResult, "notKept" | "pronouns">) {
  if (!notKept.length && !pronouns.length) return;
  await ask("Exported, with something to know", "OK",
    notKept.length > 0 && h("p", {}, "These settings stay here, the file has no place for them:"),
    notKept.length > 0 && messageList(notKept.map((n) => `${n.path}: ${n.message}`)),
    pronouns.length > 0 && h("p", {}, "These use the pronouns of JanitorAI, which SillyTavern does not replace by itself:"),
    pronouns.length > 0 && messageList(pronouns.map((p) => `${p.name}: ${p.macros.join(", ")}`)),
    pronouns.length > 0 && h("p", {}, "Either write the words instead, such as “she” or “her”, or install the ",
      h("a", { href: PRONOUNS_EXTENSION, target: "_blank", rel: "noopener" }, "SillyTavern-Pronouns"),
      " extension and turn on “JanitorAI: compatibility macros” in its settings. It needs SillyTavern 1.17 or later, with its Experimental Macro Engine turned on."));
}

/** The card about the same character as a bot: the one that remembers it, or else the one with its name, preferably a character. */
function ownCardOf(bot: Bot): CardView | undefined {
  const cards = state.cards.filter((c) => c.path !== WORLD_CARD), same = cards.filter((c) => sameName(c.name, bot));
  return cards.find((c) => Array.isArray(c.meta.bots) && c.meta.bots.includes(bot.file))
    ?? same.find((c) => isOfType(tagsOf(c), "character")) ?? same[0];
}
const sameName = (name: string, bot: Bot) => name.trim().toLowerCase() === botName(bot).trim().toLowerCase();

/** A copy made once, for the chats with the other bots. A card of the same name in the trash can is offered first. */
async function makeCharacter(bot: Bot) {
  if (botDrafts.has(bot.file)) return toast("Save or revert this bot first");
  const name = botName(bot), old = state.trash.find((t) => t.kind === "card" && t.path !== WORLD_CARD && sameName(t.name, bot));
  const how = !old ? "new" : await choose(`Make a character from ${name}`, [{ label: "Restore the card", value: "old" }, { label: "Make a new one", value: "new", className: "" }],
    h("p", {}, `A card named ${old.name} is in the trash can. Restore it, or make a new one from the description of the bot?`));
  if (!how) return;
  const { path } = await api<{ path: string }>("bot/card", { file: bot.file, ...(how === "old" && { trashed: old!.file }) });
  await refresh();
  select(path);
  toast(how === "old" ? `${name} is back in the world` : "Shorten it to what the others know about them, and add the keys that should bring it, such as a first name.");
}

/** Each site takes a bot in its own way, so this comes first. */
const chooseSite = (title: string, forSillyTavern: () => unknown, forJanitor: () => unknown) => chooseWay(title, "Where do you want to play?", [
  { label: "SillyTavern", note: "One PNG, with the lorebook inside. Also to share the bot, or to keep it.", go: forSillyTavern },
  { label: "JanitorAI", note: "The bot, then its lorebook: JanitorAI does not take the lorebook from the PNG.", go: forJanitor },
]);

/** The lorebook of a world, without a bot. */
const exportWorld = (world: WorldAt) => chooseWay(`Export the lorebook of ${world.name}`, "Where do you want to play?", [
  { label: "SillyTavern", note: "A World Info file, to import there.", go: () => exportToSillyTavern(world) },
  { label: "JanitorAI", note: "The JSON to paste there, then a script if the world needs one.", go: () => exportToJanitor(world) },
]);
/** The open world, unless another one is given. */
interface WorldAt { root: string; name: string }
const isOpenWorld = ({ root }: WorldAt) => worldOpen() && root === state.root;

/** From the bot, or from its image in the library: the world can then be another one than the open one. */
async function exportBot(file: string, root = worldRoot) {
  const isOpen = worldOpen() && root === state.root;
  if (isOpen && botDrafts.has(file)) return toast("Save or revert this bot first");
  const options = await api<BotExportOptions>("bot/export/options", { file }, undefined, root), { name, world, janitor, ownCard } = options;
  await chooseSite(`Export ${name}`, () => exportForSillyTavern(file, root, options), () => {
    if (isOpen && drafts.size) return saveFirst();
    return showForJanitor(name, {
      world, ...janitor, ...(ownCard && { ownCard: ownCard.name }), scripts: [],
      bot: () => api<BotImage>("bot/janitor", { file }, undefined, root),
      lorebook: (acceptIds) => api<BuildResult>("build", { acceptIds }, undefined, root),
      script: () => api<ScriptResult>("build/script", { bot: file }, undefined, root),
    });
  });
}

/** What the window for JanitorAI gives, from a world of this computer or from the image of someone else. */
interface ForJanitor {
  world: string; cards: number; hasScript: boolean; ownCard?: string; /** Cards with a script of their author. */ scripts: string[];
  bot: () => Promise<BotImage>; lorebook: (acceptIds: boolean) => Promise<BuildResult>; script: () => Promise<ScriptResult>;
}

/** The files for JanitorAI, in the order to use them. The window stays open: there are several. */
async function showForJanitor(name: string, { world, cards, hasScript, ownCard, scripts, ...get }: ForJanitor) {
  const step = (title: string, about: Child[], give: (how: Delivery, said: HTMLElement) => Promise<string | undefined>, ways: Choice<Delivery>[]) => {
    const said = h("div", { className: "said-here", role: "status" });
    const run = async (how: Delivery) => {
      try { const done = await give(how, said); if (done !== undefined) said.replaceChildren(h("p", { className: "same" }, `✓ ${done}`)); }
      catch (e) { said.replaceChildren(h("p", { className: "form-error" }, (e as Error).message)); }
    };
    return h("li", {}, h("strong", {}, title), ...about, h("div", { className: "row" }, ...ways.map((w) => h("button", { type: "button", ariaLabel: `${title}: ${w.label}`, onclick: () => void run(w.value) }, w.label))), said);
  };
  const giveLorebook = async (how: Delivery, said: HTMLElement, acceptIds = false): Promise<string | undefined> => {
    const result = await get.lorebook(acceptIds);
    if (result.errors.length) {
      said.replaceChildren(h("p", { className: "form-error" }, `${countOf(result.errors.length, "error")} to fix first:`), messageList(result.errors.map((e) => (e.path ? `${e.path}: ${e.message}` : e.message))));
      return undefined;
    }
    if (result.idErrors.length) {
      said.replaceChildren(h("p", {}, "Some ids changed or are gone. JanitorAI recognizes entries by their id. Accept only if you meant to delete or replace these:"),
        messageList(result.idErrors.map((p) => (p.path ? `${p.path}: ${p.message}` : p.message))),
        h("button", { type: "button", onclick: () => void attempt(async () => { const done = await giveLorebook(how, said, true); if (done !== undefined) said.replaceChildren(h("p", { className: "same" }, `✓ ${done}`)); }) }, "Accept and go on"));
      return undefined;
    }
    if (!await deliver(how, janitorFile(world), result.json!)) return undefined;
    return `${result.count} ${result.count === 1 ? "entry" : "entries"} ${DONE[how]}${result.disabled ? `, ${result.disabled} of them off` : ""} (~${result.tokens} tokens).`;
  };
  await choose(`${name} for JanitorAI`, [{ label: "Close", value: true }],
    h("p", {}, "JanitorAI takes the bot from its PNG, but not the lorebook. Follow the steps in this order."),
    scripts.length > 0 && h("p", { className: "form-error" }, `These cards have a script of their author, which JanitorAI would run. Read it first: ${scripts.join(", ")}`),
    h("ol", { className: "steps" },
      step("The bot", [h("p", {}, "On JanitorAI, create a character, import this PNG there, and save. It fills in all the fields.")], async () => {
        const { fileName, data } = await get.bot();
        downloadFile(fileName, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), "image/png");
        return `${fileName} is downloaded.`;
      }, [{ ...DOWNLOAD, label: "Download the PNG" }]),
      cards > 0 && step("The lorebook", [
        h("p", {}, "On JanitorAI, create an empty lorebook, or open the one that you have. Switch to its <> view, paste over what is there, and save. Then assign it to your bot."),
        ownCard !== undefined && h("p", { className: "hint" }, `The card ${ownCard} is about the bot itself. Turn it off there if the model should not read the same thing twice.`),
      ], giveLorebook, [COPY, { ...DOWNLOAD, label: "Download the JSON" }]),
      hasScript && step("The script", [
        h("p", {}, "For the events that last or have a pause, and the levels of a story. On JanitorAI, open ", h("strong", {}, "Scripts"), " in the menu of your profile, then ", h("strong", {}, "Create New Script"), ". Choose ", h("strong", {}, "Advanced"), ", not Lorebook. Paste it over what is there, save, and assign it to your bot too."),
        cards > 0 && h("p", { className: "hint" }, "Paste the lorebook first: this copy takes its place in your clipboard."),
      ], async (how) => {
        const { script, fileName, notes } = await get.script();
        if (!await deliver(how, fileName, script, "the script")) return undefined;
        return [`The script is ${DONE[how]}.`, ...(notes.length ? ["A script only sees the last 3 messages, so:"] : []), ...notes.map((n) => `${n.path}: ${n.message}.`)].join(" ");
      }, [COPY, { ...DOWNLOAD, label: "Download the script" }])),
    !cards && h("p", { className: "hint" }, "There is no lorebook to add: no card has a text."));
}

/** The image of someone else, as it is, or in parts for JanitorAI. */
async function downloadStored(image: Stored) {
  const res = await fetch(storedUrl(image));
  if (!res.ok) throw new Error((await res.json()).error);
  const file = await res.blob(), data = await base64Of(file);
  await chooseSite(`Download ${image.name}`, async () => {
    const { settings } = await api<CharacterView>("character/look", { data });
    if (!await choose(`${image.name} for SillyTavern`, [{ label: "Download", value: true }], h("p", {}, "The image as its author made it, with the lorebook inside."), recommended(settings), toSillyTavern())) return;
    downloadFile(`${fileTitle(image.path)}.png`, new Uint8Array(await file.arrayBuffer()), "image/png");
    toast(`${image.name} downloaded.`);
  }, async () => {
    const got = await api<JanitorFiles>("character/janitor", { data });
    await showForJanitor(image.name, { world: got.world, cards: got.cards, hasScript: got.script !== undefined, scripts: got.scripts, bot: async () => got.bot, lorebook: async () => got.lorebook!, script: async () => got.script! });
  });
}

const recommended = (settings: string) => settings !== "" && h("details", { open: true }, h("summary", {}, "Settings that its author recommends"), h("pre", {}, settings));
const toSillyTavern = () => h("details", {}, h("summary", {}, "How to put it in SillyTavern"), h("p", {}, "Drag the downloaded file onto the SillyTavern page, or use Import Character from File in its characters panel. The bot is then in that panel; open it to get its lorebook. Each import creates a new character."));

async function exportForSillyTavern(file: string, root: string, { name, world, hasImage, ownCard: own, off, settings }: BotExportOptions) {
  const isOpen = worldOpen() && root === state.root;
  const lorebook = h("input", { type: "checkbox", checked: true }), { chain, content } = chainOption();
  const leaveOut = h("input", { type: "checkbox", checked: true }), withOff = h("input", { type: "checkbox" }), summary = h("summary");
  const options = h("details", {}, summary,
    off > 0 && h("label", { className: "checkbox" }, withOff, `Include the drafts and the cards that are off (${off})`),
    own && h("label", { className: "checkbox" }, leaveOut, "Leave out this bot's own card"),
    own && h("p", { className: "hint" }, `On, the card ${own.name} is not in this lorebook, since the bot already says who the character is. It stays in your world, with the cards inside it, and in the lists. Turn it off if other bots use this lorebook too.`),
    ...content);
  /** What was changed is told, also when the options are closed. */
  const tell = () => {
    options.hidden = !lorebook.checked;
    const changed = [withOff.checked && "with the drafts and the cards that are off", own && !leaveOut.checked && "with the bot's own card", chain.checked && "cards trigger other cards"].filter(Boolean);
    summary.replaceChildren("More options", changed.length ? h("strong", {}, `: ${changed.join(", ")}`) : "");
  };
  for (const box of [lorebook, leaveOut, withOff, chain]) box.onchange = tell;
  tell();
  const format = (label: string, note: string, checked: boolean) => {
    const radio = h("input", { type: "radio", name: "format", checked });
    return { radio, element: h("label", { className: "place" }, radio, h("span", {}, label, h("small", {}, note))) };
  };
  const png = format("Image (PNG)", `Play it in SillyTavern, share it, or import it back here. The bot is hidden inside ${hasImage ? "its image" : "the image: a drawing with a question mark, since this bot has none"}.`, true);
  const json = format("JSON", "The same content, without the picture.", false);
  const answer = choose(`${name} for SillyTavern`, [DOWNLOAD, COPY],
    h("fieldset", { className: "places" }, h("legend", {}, "Format"), png.element, json.element),
    h("label", { className: "checkbox" }, lorebook, `Include the lorebook of ${world}`),
    h("p", { className: "hint" }, "Whoever gets this file can read all of it: the bot and, with the lorebook, the whole world and its secrets."),
    options,
    recommended(settings),
    toSillyTavern(),
    h("details", {}, h("summary", {}, "Already in SillyTavern? Update it and keep its chats"),
      h("ol", {},
        h("li", {}, "Open the character there. In its panel, choose More…, then Replace / Update, then Replace with File, and pick the new file. What you changed in this character in SillyTavern is lost, not its chats."),
        h("li", {}, "In the same menu, choose Import Card Lore. Until then, the character has no lorebook.")),
      h("p", { className: "hint" }, `The lorebook is named ${world}, or ${world} for ${name} without the bot's own card. If you change that option, the lorebook of the other name stays in the World Info of SillyTavern: delete it there if nothing else uses it.`)));
  // An image is only downloaded: what is hidden inside would not survive a copy.
  const copy = [...$("dialog").querySelectorAll("button")].find((b) => b.textContent === COPY.label)!, update = () => { copy.hidden = png.radio.checked; };
  png.radio.onchange = json.radio.onchange = update;
  update();
  const how = await answer;
  if (!how) return;
  if (isOpen && lorebook.checked && drafts.size) return saveFirst();
  const result = await api<BotExport>("bot/export", { file, withLorebook: lorebook.checked, chain: chain.checked, ...(own && leaveOut.checked && { ownCard: own.path }), withOff: withOff.checked }, undefined, root);
  if (!result.json) return notExported(result.errors);
  if (png.radio.checked && result.png) downloadFile(result.png.fileName, Uint8Array.from(atob(result.png.data), (c) => c.charCodeAt(0)), "image/png");
  else if (!await deliver(how, result.fileName, result.json)) return;
  toast(`${name} ${DONE[how]}${lorebook.checked ? `, with ${result.count} lorebook entries` : ""}.`);
  await showNotes(result);
}

const imageUrl = (bot: Bot) => `api/bot/image?${new URLSearchParams({ world: state.root, file: bot.file, version: bot.image ?? "" })}`;

/** Enough for an avatar, and small enough for the file to be easy to share. */
const MAX_WIDTH = 1024, MAX_HEIGHT = 1536;

/** Any image the browser can read, as a PNG in base64. */
async function toPng(file: Blob): Promise<string> {
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); }
  catch { throw new Error(`${file instanceof File ? file.name : "This"} is not an image that can be read. Use a PNG, a JPEG or a WebP.`); }
  const scale = Math.min(1, MAX_WIDTH / image.width, MAX_HEIGHT / image.height);
  const canvas = h("canvas", { width: Math.round(image.width * scale), height: Math.round(image.height * scale) }), context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL("image/png").split(",")[1]!;
}

async function setImage(file: string, image: File | null) {
  const { library } = await api<Pick<BotSaved, "library">>("bot/image", { file, png: image && await toPng(image) });
  await refresh();
  tellLibrary(library);
}

/** Somebody without an image, as in web/no-image.png, which the library and the exports have. */
const nobody = () => svg("svg", { viewBox: "0 0 256 384", class: "nobody", "aria-hidden": "true" },
  svg("ellipse", { cx: 128, cy: 135, rx: 50, ry: 60 }),
  svg("path", { d: "M107 175h42v45a74 74 0 0 1 74 74v90H33v-90a74 74 0 0 1 74-74z" }),
  svg("path", { class: "question", d: "M106.5 265a21.5 21.5 0 1 1 30 19.8q-8.5 3-8.5 10v13M128 337v.1" }));

/** The image of a bot, which can be dropped anywhere on its form. */
function imageField(file: string): HTMLElement {
  const input = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/*", hidden: true });
  input.onchange = () => void attempt(async () => {
    const chosen = input.files?.[0];
    input.value = ""; // so that the same file can be chosen again
    if (chosen) await setImage(file, chosen);
  });
  const box = h("div", { className: "avatar" });
  showBotImage = () => {
    const bot = botAt(file);
    if (!bot) return;
    if (botForm) botForm.image = bot.image;
    const src = bot.image !== undefined ? imageUrl(bot) : undefined, title = src !== undefined ? "See it whole, change it or remove it" : "Click to add an image, or drop one";
    const open = () => imageWindow({ name: botName(bot), src, isOwn: src !== undefined, upload: () => input.click(), set: (image) => setImage(file, image), subject: () => [subjectOf(botAt(file)!), homeOf(botAt(file)!)] });
    box.replaceChildren(h("button", { type: "button", title, ariaLabel: title, onclick: () => void attempt(open) }, src !== undefined ? h("img", { src, alt: `Image of ${botName(bot)}` }) : nobody()), input);
  };
  showBotImage();
  return box;
}

const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;

/** How a chat starts, which AI can draft. */
const AI_FIELDS = ["scenario", "first_mes"];

function botField(file: string, { key, label, hint, rows, start }: BotField): HTMLElement {
  const bot = botAt(file)!, id = `bot-${key}`;
  const text = h("textarea", { id, rows, value: botText(bot, key), oninput: () => changeBot(file, key, text.value) });
  const count = h("span", { className: "mark" });
  const toCopy = () => text.value;
  const copy = h("button", { type: "button", ariaLabel: `Copy ${label}`, onclick: () => void attempt(async () => {
    if (await copyText(toCopy(), label)) toast(`${label} copied`);
  }) }, "Copy");
  const insert = start && h("button", { type: "button", onclick: () => {
    text.value = start.text;
    changeBot(file, key, text.value);
    const firstLine = start.text.split("\n")[0]!.length;
    text.focus();
    text.setSelectionRange(firstLine, firstLine);
  } }, start.button);
  counters.push(() => {
    const used = toCopy();
    count.textContent = used ? `~${tokensOf(used)} tokens` : "";
    copy.disabled = !used;
    if (insert) insert.hidden = text.value.trim() !== "";
  });
  const [help, explanation] = helpButton(`help-${id}`, label, hint);
  return h("div", { className: "field" }, h("div", { className: "bot-label" }, h("label", { htmlFor: id }, label), help, count, insert, key === "description" && sheetButton(file, text),
    AI_FIELDS.includes(key) && h("button", { type: "button", className: state.ai.ready ? "" : "dimmed", ariaLabel: `Write with AI: ${label}`, onclick: () => void attempt(() => writeBotWithAi(file, key, label)) }, "Write with AI…"), copy),
    explanation, key === "description" && allInPersonality(file), text);
}
/** From this many tokens, a personality is more than a few words. */
const LONG_PERSONALITY = 50;
/** On JanitorAI, many authors write the whole character in the personality. Its description is then empty here, as if something was lost. */
function allInPersonality(file: string): HTMLElement {
  const line = h("p", { className: "offer" }, "Empty, and that is fine: the character is in Personality summary, below, and the model reads it there.");
  counters.push(() => { const bot = botAt(file)!; line.hidden = botText(bot, "description").trim() !== "" || !isInPersonality(bot); });
  return line;
}
const isInPersonality = (bot: Bot) => tokensOf(botText(bot, "personality")) >= LONG_PERSONALITY;
/** A few questions, for who does not know how to start a description. Not for a character that is already told elsewhere. */
function sheetButton(file: string, description: HTMLTextAreaElement): HTMLElement {
  const button = h("button", { type: "button", onclick: () => void attempt(async () => {
    const boxes = SHEET.map(({ example, rows }) => (rows > 1 ? h("textarea", { rows, placeholder: example }) : h("input", { placeholder: example })));
    const isSure = await choose("Start from a sheet", [{ label: "Write the description", value: true }],
      h("p", {}, "Fill in what you like, and leave the rest empty. It becomes the text of the description, which you can then change."),
      ...SHEET.map(({ label }, i) => field(label, boxes[i]!)));
    const text = sheetText(boxes.map((b) => b.value));
    if (!isSure || !text) return;
    description.value = text;
    changeBot(file, "description", text);
    description.focus();
  }) }, "Start from a sheet…");
  counters.push(() => { const bot = botAt(file)!; button.hidden = botText(bot, "description").trim() !== "" || isInPersonality(bot); });
  return button;
}
/** Update the token counts and copy buttons of the open form. */
let counters: (() => void)[] = [];

/** Its name and its description. Both are written as soon as one changes: they may come from one text of an earlier version. */
function personaField(file: string, { hint, start }: BotField): HTMLElement {
  const read = () => { const bot = botAt(file)!; return personaOf({ [PERSONA_NAME]: botText(bot, PERSONA_NAME), [PERSONA]: botText(bot, PERSONA) }); }, known = read();
  const name = h("input", { id: `bot-${PERSONA_NAME}`, value: known.name, maxLength: 100, placeholder: "Name", ariaLabel: "Name of the recommended persona" }), text = h("textarea", { id: `bot-${PERSONA}`, rows: 6, value: known.description, placeholder: "Description", ariaLabel: "Description of the recommended persona" });
  const change = () => { changeBot(file, PERSONA_NAME, name.value); changeBot(file, PERSONA, text.value); };
  name.oninput = text.oninput = change;
  const copyOf = (label: string, what: () => string) => {
    const button = h("button", { type: "button", onclick: () => void attempt(async () => { if (await copyText(what(), label)) toast(`${label} copied`); }) }, label === "Name" ? "Copy the name" : "Copy the description");
    counters.push(() => { button.disabled = !what(); });
    return button;
  };
  const insert = h("button", { type: "button", onclick: () => { text.value = start!.text; change(); text.focus(); text.setSelectionRange(5, 5); } }, start!.button);
  counters.push(() => { insert.hidden = text.value.trim() !== ""; });
  const [help, explanation] = helpButton("help-persona", "Recommended persona", hint);
  return h("fieldset", { className: "field persona" }, h("legend", {}, "Recommended persona ", help), explanation,
    h("div", { className: "bot-label" }, insert, copyOf("Name", () => name.value.trim()), copyOf("Description", () => filledPersona(text.value))), name, text);
}

function greetingFields(file: string): HTMLElement {
  const list = h("div", { className: "field" });
  const all = () => greetingsOf(botAt(file)!), [help, explanation] = helpButton("help-greetings", "Other first messages", "Alternate Greetings in SillyTavern: you pick one when a chat starts.");
  const draw = () => list.replaceChildren(
    ...all().map((greeting, i) => {
      const text = h("textarea", { rows: 5, value: greeting, ariaLabel: `Other first message ${i + 1}`,
        oninput: () => changeBot(file, GREETINGS, all().map((g, j) => (j === i ? text.value : g))) });
      return h("div", { className: "greeting" }, h("div", { className: "bot-label" }, h("span", { className: "name" }, `Other first message ${i + 1}`),
        h("button", { type: "button", onclick: () => void attempt(async () => { if (await copyText(text.value, "the message")) toast("Message copied"); }) }, "Copy"),
        h("button", { type: "button", onclick: () => { changeBot(file, GREETINGS, all().filter((_, j) => j !== i)); draw(); } }, "Remove")), text);
    }),
    h("div", { className: "explained" }, h("button", { type: "button", onclick: () => {
      changeBot(file, GREETINGS, [...all(), ""]);
      draw();
      [...list.querySelectorAll("textarea")].at(-1)?.focus();
    } }, "+ Other first message"), help, explanation));
  draw();
  return list;
}

/** A tag with its emoji, which a screen reader leaves out. */
const tagText = (tag: string): Child[] => [h("span", { className: "tag-icon", ariaHidden: "true" }, tagIcon(tag)), tag];

/** The language of a bot. Without one of its own, a tag that names one counts, as in a character file. */
function botLanguageField(file: string, changed: () => void): HTMLElement {
  const fields = () => ({ ...botAt(file)?.fields, ...botDrafts.get(file)?.fields });
  const pick = h("select", { onchange: () => {
    const tags = allTagsIn(fields()[TAGS]), left = withoutLanguage(tags, pick.value ? languageOf(fields()) : "any");
    changeBot(file, LANGUAGE, pick.value);
    // Its tag would bring the former one back.
    if (left.length < tags.length) { changeBot(file, TAGS, left); changed(); }
  }, ariaLabel: "Language", title: "Language" }, new Option("Language not specified", ""), ...LANGUAGE_CODES.map((code) => new Option(languageLabel(code), code)));
  pick.value = languageOf(fields()) ?? "";
  return pick;
}

/** The tags of a bot, chosen in a list that is the same for everybody. Those that came with its file stay, apart. */
function botTagsField(file: string): HTMLElement {
  const now = () => tagsIn(botDrafts.get(file)?.fields[TAGS] ?? botAt(file)?.fields[TAGS]), { others } = now();
  const set = (listed: string[], others: string[]) => {
    // Back to what is saved, even with another spelling, is no change.
    const saved = botAt(file)?.fields[TAGS], next = [...listed, ...others];
    changeBot(file, TAGS, same(allTagsIn(saved), next) ? saved ?? [] : next);
  };
  const kept = h("p", { className: "hint", title: "SillyTavern shows them, the library does not" }, `Also in its file: ${others.join(", ")}. `,
    h("button", { type: "button", className: "link", onclick: () => { set(now().listed, []); kept.remove(); } }, "Remove them"));
  const chosen = h("div", { className: "types" }), list = h("div", { className: "types", hidden: true, id: "tag-list", role: "group", ariaLabel: "Tags to add" });
  const add = h("button", { type: "button", ariaExpanded: "false", onclick: () => { list.hidden = !list.hidden; draw(); } }, "+ Tag");
  add.setAttribute("aria-controls", list.id);
  const put = (tag: string, isOn: boolean) => { const { listed, others } = now(); set(BOT_TAGS.filter((t) => (t === tag ? isOn : listed.includes(t))), others); draw(); };
  const draw = () => {
    const { listed } = now(), left = BOT_TAGS.filter((t) => !listed.includes(t));
    chosen.replaceChildren(...listed.map((tag) => h("span", { className: "tag" }, ...tagText(tag), h("button", { type: "button", ariaLabel: `Remove the tag ${tag}`, onclick: () => { put(tag, false); add.focus(); } }, "×"))), add);
    // The list stays open, to add several.
    list.replaceChildren(...left.map((tag, i) => h("button", { type: "button", className: tag === FOR_ADULTS ? "apart" : "", onclick: () => { put(tag, true); (list.children[Math.min(i, list.children.length - 1)] as HTMLElement | undefined ?? add).focus(); } }, ...tagText(tag))));
    add.textContent = list.hidden ? "+ Tag" : "Done";
    add.ariaExpanded = String(!list.hidden);
  };
  draw();
  return h("div", { className: "bot-tags", role: "group", ariaLabel: "Tags" }, chosen, list, others.length > 0 && kept);
}

/** The name, as a title. It is a field only while someone writes in it, or without a name. */
const botNameField = (file: string) => nameField(() => botText(botAt(file)!, "name"), (name) => changeBot(file, "name", name));
/** The name of a card. Without one of its own, it is the one of its file. */
const cardNameField = (card: CardView) => nameField(() => String(value(current(card), "name") ?? ""), (name) => change(current(card), "name", name || null), card.name);
function nameField(now: () => string, keep: (name: string) => void, otherwise = ""): HTMLElement {
  const shown = () => now().trim() || otherwise, box = h("div", { className: "name" });
  const show = (isFocused = false) => {
    if (!shown()) return edit(false);
    const title = h("button", { type: "button", title: "Edit the name", ariaLabel: `Edit the name: ${shown()}`, onclick: () => edit() }, h("span", {}, shown()), pencilIcon());
    box.replaceChildren(title);
    if (isFocused) title.focus();
  };
  const edit = (isAsked = true) => {
    const before = now(), input = h("input", { placeholder: otherwise || "Name", ariaLabel: "Name", value: before, oninput: () => keep(input.value) });
    let isDone = false;
    // Taking the field away also makes it lose the focus.
    const close = (isFocused: boolean) => { if (!isDone && box.isConnected && shown()) { isDone = true; show(isFocused); } };
    input.onblur = () => close(false);
    input.onkeydown = (e) => {
      if (e.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
      e.preventDefault();
      if (e.key === "Escape") { input.value = before; keep(before); }
      close(true);
    };
    box.replaceChildren(input);
    if (isAsked) { input.focus(); input.select(); }
  };
  show();
  return box;
}

/** What the top of the form of a bot is about, for who asks. */

function renderBotEditor() {
  const bot = botAt(openBot);
  counters = [];
  showBotTokens = showBotImage = () => {};
  banner = h("div");
  botForm = bot && { file: bot.file, hash: bot.hash, image: bot.image };
  if (!bot) {
    actions = h("div");
    $("editor").replaceChildren(banner, h("p", { className: "empty" },
      state.bots.length ? "Pick a bot on the left." : "No bot yet. Create one with New bot, or from a character card of the world."));
    return renderActions();
  }
  const { file } = bot, own = ownCardOf(bot);
  actions = h("div", { className: "actions" });
  const total = h("p", { className: "hint" });
  const [aboutLanguage, languageHelp] = helpButton("help-language", "Language", "The one of its first message, which the chat then follows. To have replies in this language, say so in the bot.");
  const [aboutTags, tagsHelp] = helpButton("help-bot-tags", "Tags", "Like the language, they are there to find the bot in a library. The model gets neither.");
  const [aboutTokens, tokensHelp] = helpButton("help-tokens", "Tokens", "The name, description, personality, scenario and note go with every message. The first message and the examples are part of the chat, and leave it when it gets long.");
  let tags = botTagsField(file);
  const fields = (group: BotField["group"]) => BOT_FIELDS.filter((f) => f.group === group).filter((f) => f.key !== PERSONA_NAME).map((f) => (f.key === PERSONA ? personaField : botField)(file, f));
  $("editor").replaceChildren(h("div", { className: "form" },
    h("div", { className: "card-tools" }, actions,
      own ? h("button", { onclick: () => select(own.path) }, "Open its card")
        : h("button", { onclick: () => void attempt(() => makeCharacter(botAt(file) ?? bot)) }, "Make a character from this bot…"),
      h("button", { className: state.ai.ready ? "" : "dimmed", onclick: () => void attempt(() => tryIt(botAt(file) ?? bot)) }, "Try it…"),
      h("button", { onclick: () => void attempt(() => exportBot(file)) }, "Export bot…"),
      h("button", { className: "remove", title: "Remove", ariaLabel: "Remove", onclick: () => void attempt(() => removeBot(bot)) }, trashIcon())),
    banner,
    h("div", { className: "card-head" }, imageField(file),
      h("div", { className: "facts" }, botNameField(file),
        h("div", { className: "type-and-place" }, botLanguageField(file, () => { const now = botTagsField(file); tags.replaceWith(now); tags = now; }), aboutLanguage), languageHelp,
        h("div", { className: "field main-field" }, h("div", { className: "option-label" }, h("span", {}, "Tags"), aboutTags), tagsHelp, tags),
        h("div", { className: "explained always" }, total, aboutTokens, tokensHelp))),
    ...fields("main"), greetingFields(file), levelsField(file),
    h("details", { open: BOT_FIELDS.some((f) => f.group === "more" && botText(bot, f.key)) }, h("summary", {}, "More fields"), h("div", { className: "form" }, ...fields("more"))),
    h("div", { className: "path" }, `bots/${file}`)));
  showBotTokens = () => {
    const now = botAt(file);
    if (!now) return;
    for (const update of counters) update();
    const always = ["name", ...BOT_FIELDS.filter((f) => f.always).map((f) => f.key)].reduce((sum, key) => sum + tokensOf(botText(now, key)), 0);
    total.textContent = `~${always} tokens with every message`;
  };
  showBotTokens();
  renderActions();
}

function renderBotActions() {
  const bot = botAt(openBot), draft = openBot ? botDrafts.get(openBot) : undefined;
  const conflict = draft && draft.hash !== bot?.hash;
  const discard = () => { botDrafts.delete(openBot!); renderBots(); renderEditor(); };
  banner.className = conflict ? "banner" : "";
  banner.replaceChildren(...(!conflict ? [] : bot ? [
    h("p", {}, "This bot changed on disk while you were editing it."),
    h("button", { onclick: discard }, "Load the disk version"),
    h("button", { onclick: () => { draft.hash = bot.hash; renderEditor(); } }, "Keep my changes"),
  ] : [
    h("p", {}, "This bot was moved or deleted on disk. Your unsaved text:"),
    h("button", { onclick: discard }, "Discard it"),
    h("pre", {}, Object.values(draft.fields).flat().map((v) => (typeof v === "object" ? JSON.stringify(v, null, 2) : v)).join("\n\n")),
  ]));
  if (!bot) return;
  actions.replaceChildren(
    h("button", { className: "primary", disabled: !draft || Boolean(conflict), title: "Ctrl+S", onclick: () => void attempt(() => saveBot()) }, "Save"),
    h("button", { disabled: !draft, onclick: discard }, "Revert"));
}

// --- History ---

const labelsIn = (rows: Row[]) => rows.map((r) => r.label), textIn = (rows: Row[], label: string) => rows.find((r) => r.label === label)?.text ?? "";
/** The fields that are not the same in both. */
const labelsChanged = (now: Row[], then: Row[]) => [...new Set([...labelsIn(now), ...labelsIn(then)])].filter((l) => textIn(now, l) !== textIn(then, l));

/** What the list of versions on the right is about, as of the file that was read. */
let versionsOf = "";
/** Lists the versions of the open card or bot. It is only read again when another one is opened, or when its file changed. */
async function listVersions() {
  const card = tab === "world" ? cardAt(openPath) : undefined, bot = tab === "bots" ? botAt(openBot) : undefined;
  const kind = bot ? "bots" : "world", path = bot?.file ?? card?.path, key = trashOpen || !path ? "" : JSON.stringify([state.root, kind, path, bot?.hash ?? card?.hash]);
  if (key === versionsOf) return;
  versionsOf = key;
  $("history").hidden = !key;
  if (!key || !path) return;
  let found: History;
  try { found = await api<History>("history", { kind, path }); }
  catch { // it was just moved or deleted: the next refresh says so
    if (key === versionsOf) { versionsOf = ""; $("history").hidden = true; }
    return;
  }
  if (key !== versionsOf) return;
  const { now, versions } = found;
  $("versions").replaceChildren(...(versions.length ? versions.map(({ id, at, rows }) => h("div", { className: "past" },
    h("button", { type: "button", className: "link", onclick: () => void attempt(() => showHistory(kind, path, id)) }, dateAndTime(at)),
    h("small", {}, labelsChanged(now, rows).length ? `Different from now: ${labelsChanged(now, rows).join(", ")}` : "The same as now")))
    : [h("p", { className: "empty" }, "No earlier version yet. Each time you save a change, the version before it is kept here.")]));
}

/** The earlier versions of a card or of a bot, next to what it is now. `first` is the one to show first. */
async function showHistory(kind: "world" | "bots", path: string, first: string): Promise<void> {
  const { now, hash, versions } = await api<History>("history", { kind, path });
  if (!versions.length) return;
  const name = textIn(now, "Name") || path;
  const isUnsaved = kind === "world" ? drafts.has(path) : botDrafts.has(path);
  const pick = h("select", {}, ...versions.map((v) => h("option", { value: v.id }, dateAndTime(v.at)))), changes = h("div", { className: "report" });
  const marked = (pieces: Piece[]) => (pieces.some((p) => p.changed) ? aroundChanges(pieces) : pieces).map((p) => (p.changed ? h("mark", {}, p.text) : p.text));
  const render = () => {
    const { rows } = versions.find((v) => v.id === pick.value)!, labels = labelsChanged(now, rows);
    changes.replaceChildren(...(labels.length ? labels.map((label) => {
      const [before, after] = diffWords(textIn(rows, label), textIn(now, label));
      const side = (title: string, pieces: Piece[]) => h("div", { className: "version" }, h("span", { className: "name" }, title), h("pre", {}, ...(pieces.length ? marked(pieces) : ["(empty)"])));
      return h("section", { className: "proposal" }, h("h3", {}, label), h("div", { className: "versions" }, side("Then", before), side("Now", after)));
    }) : [h("p", { className: "empty" }, "The same as now.")]));
  };
  pick.onchange = render;
  if (versions.some((v) => v.id === first)) pick.value = first;
  render();
  const title = `History of ${name}`, content = [field("Version of", pick), changes,
    h("p", { className: "hint" }, `Going back changes only this ${kind === "world" ? "card. It keeps its place, its type and its private notes" : "bot. It keeps its image"}. The version of now goes in the history too.`)];
  if (isUnsaved) {
    const closed = choose(title, [{ label: "Close", value: undefined }], ...content, h("p", { className: "warning" }, "There are changes that are not saved. Save or revert them first, to go back to a version."));
    $("dialog").classList.add("wide");
    await closed;
    $("dialog").classList.remove("wide");
    return;
  }
  const answer = ask(title, "Go back to this version", ...content);
  $("dialog").classList.add("wide");
  const isWanted = await answer;
  $("dialog").classList.remove("wide");
  if (!isWanted) return;
  await api("history/restore", { kind, path, id: pick.value, hash });
  await refresh();
  toast(`${name} is as it was on ${dateAndTime(versions.find((v) => v.id === pick.value)!.at)}`);
}

// --- Trash can ---

const trashCount = () => state.trash.length + state.deleted.length + state.deletedImages.length;
const dateAndTime = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function showTrash() {
  openPath = openBot = undefined;
  trashOpen = true;
  renderTree();
  renderBots();
  renderEditor();
  schedulePreview();
}

function renderTrash() {
  const origin = ({ path, kind }: Trashed) => {
    if (kind === "bot") return "bot";
    if (kind === "text") return "a version of its text that you did not keep during an import";
    const parent = parentOf(path);
    const parentName = parent && (cardAt(parent) ? nameAt(parent) : state.trash.find((t) => t.path === parent)?.name ?? nameAt(parent));
    return path === WORLD_CARD ? "world" : parentName ? `from ${parentName}` : isDraft(path) ? "draft"
      : topOf(path).startsWith("_") || !topOf(path) ? "card" : `from ${sectionType(topOf(path)).label}`;
  };
  $("editor").replaceChildren(h("div", { className: "form" },
    h("div", { className: "trash-head" }, h("h2", {}, "Trash can"),
      h("button", { className: "remove", disabled: !trashCount(), onclick: () => void attempt(async () => { if (await emptyTrash(state.deleted, state.deletedImages)) await refresh(); }) }, "Empty trash can")),
    h("p", { className: "hint" }, "What is in the trash can is never exported."),
    h("div", {}, ...state.deleted.map(trashedWorld), ...state.deletedImages.map(trashedImage), ...state.trash.map((t) => h("div", { className: "trashed" },
      h("div", {}, t.name, h("small", {}, `${origin(t)}${t.inside ? `, with ${countOf(t.inside, "card")} inside` : ""}, removed ${dateAndTime(t.removedAt)}`)),
      t.kind !== "text" && h("button", { ariaLabel: `Restore ${t.name}`, onclick: () => void attempt(() => restore(t)) }, "Restore"))),
      !trashCount() && h("p", { className: "empty" }, "The trash can is empty."))));
}

const trashedWorld = ({ name, folder, removedAt }: TrashedWorld) => h("div", { className: "trashed" },
  h("div", { title: folder }, name, h("small", {}, `world, removed ${dateAndTime(removedAt)}`)),
  h("button", { type: "button", ariaLabel: `Restore ${name}`, onclick: () => void attempt(async () => openInPage((await api<{ root: string }>("world/restore", { folder })).root)) }, "Restore"));

const trashedImage = ({ name, item, removedAt }: TrashedImage) => h("div", { className: "trashed" },
  h("div", {}, name, h("small", {}, `image of the library, removed ${dateAndTime(removedAt)}`)),
  h("button", { type: "button", ariaLabel: `Restore the image ${name}`, onclick: () => void attempt(async () => {
    dismiss();
    await api("library/restore", { item });
    if (libraryOpen) await loadLibrary();
    else if (worldOpen()) await refresh();
    else await showHome();
    toast(`${name} is back in your library`);
  }) }, "Restore"));

async function restore(item: Trashed) {
  if (item.kind === "bot") {
    await api("bot/restore", { file: item.file });
    await refresh();
    return toast(`${item.name} is back in the bots`);
  }
  const { path } = await api<{ path: string }>("restore", { file: item.file, withInside: true });
  reveal(path);
  await refresh();
  toast(path === item.path ? `${item.name} is back where it was${item.inside ? `, with ${countOf(item.inside, "card")} inside` : ""}`
    : `${item.name} is in ${isDraft(path) ? "the drafts" : "the inbox"}: ${parentOf(item.path) && !cardAt(parentOf(item.path)) ? "the card that contained it is gone" : "its place is taken"}`);
}

/** Erases what the trash can shows: the deleted worlds, the images removed from the library and, when a world is open, what was removed from it. False if the user cancels. */
async function emptyTrash(worlds: TrashedWorld[], images: TrashedImage[]): Promise<boolean> {
  const count = (kind: Trashed["kind"], word: string) => { const n = state.trash.filter((t) => t.kind === kind).length; return n ? [countOf(n, word)] : []; };
  const all = [...(worlds.length ? [countOf(worlds.length, "world")] : []), ...count("card", "card"), ...count("bot", "bot"), ...count("text", "text"), ...(images.length ? [countOf(images.length, "image")] : [])];
  if (!await choose("Empty the trash can?", [{ label: "Delete for good", value: true, className: "remove" }],
    h("p", {}, `${listed(all)} will be erased from your computer. This cannot be undone.`),
    worlds.length > 0 && h("p", {}, "A world goes with its cards, its bots and its backups:"), worlds.length > 0 && messageList(worlds.map((w) => w.name)),
    h("p", { className: "hint" }, "JanitorAI and SillyTavern do not change."))) return false;
  if (worlds.length) await api("world/erase", { folders: worlds.map((w) => w.folder) });
  if (images.length) await api("library/empty-trash", {});
  if (state.trash.length) await api("empty-trash", {});
  toast("The trash can is empty");
  return true;
}

/** Save buttons, and the warning shown when the file changed under a draft. */
function renderActions() {
  if (tab === "bots") return renderBotActions();
  const card = cardAt(openPath), draft = openPath ? drafts.get(openPath) : undefined;
  const conflict = draft && (!card || card.hash !== draft.hash);
  banner.className = conflict ? "banner" : "";
  const discard = () => { drafts.delete(openPath!); renderTree(); renderEditor(); schedulePreview(); };
  banner.replaceChildren(...(!conflict ? [] : card ? [
    h("p", {}, "This card changed on disk while you were editing it."),
    h("button", { onclick: discard }, "Load the disk version"),
    h("button", { onclick: () => { draft.hash = card.hash; renderEditor(); } }, "Keep my changes"),
  ] : [
    h("p", {}, "This card was moved or deleted on disk. Your unsaved text:"),
    h("button", { onclick: discard }, "Discard it"),
    h("pre", {}, [draft.body, draft.notes && `Private notes:\n${draft.notes}`, draft.secretLinks && `Your links:\n${draft.secretLinks.map((l) => `${l.to}: ${l.text}`).join("\n")}`].filter(Boolean).join("\n\n") || JSON.stringify(draft.fields, null, 2)),
  ]));
  if (!card) return;
  actions.replaceChildren(
    h("button", { className: "primary", disabled: !draft || Boolean(conflict), title: "Ctrl+S", onclick: () => void attempt(saveOpen) }, "Save"),
    h("button", { disabled: !draft, onclick: discard }, "Revert"));
}

function renderCount() {
  if (!preview.open) return;
  count.textContent = `~${preview.open.tokens} / ${state.maxTokens} tokens`;
  count.className = `count${preview.open.tokens > state.maxTokens ? " over" : ""}`;
  showLinks();
  rendered.textContent = preview.open.rendered || "Nothing: this card has no text.";
}

// --- Simulator and checks ---

const openButton = (path: string, label: string) => h("button", { className: "link", onclick: () => select(path) }, label);

function renderPanel() {
  const typed = $<HTMLTextAreaElement>("sim-text").value.trim() !== "";
  if (!$("sim-level").contains(document.activeElement)) renderSimLevel();
  $("sim").replaceChildren(
    ...preview.hits.map((hit) => h("div", { className: `hit${hit.triggered ? "" : " blocked"}` },
      h("span", { className: "status" }, !hit.triggered ? "blocked" : hit.chance === undefined ? `~${hit.tokens} tokens` : `🎲 ${hit.chance}%`),
      openButton(hit.path, hit.name),
      h("small", {}, hit.keys.length ? `matched ${hit.keys.join(", ")}` : "always active"),
      hit.chance !== undefined && h("small", {}, `by chance: ~${hit.tokens} tokens, not in the total`),
      hit.scripted && h("small", {}, "its script is not simulated"),
      hit.level !== undefined ? h("small", {}, `only from the level ${hit.level}`) : hit.when !== undefined ? h("small", {}, `only ${hit.when}. To try it, add a line such as [Day 1, Saturday, evening] to the message`) : !hit.triggered && h("small", {}, `secondary keys found: ${hit.secondary.join(", ") || "none"}`))),
    ...(typed ? [h("div", { className: "total" }, preview.hits.length ? `~${preview.total} tokens injected` : "No entry triggers.")] : []));
  const count = preview.problems.length + preview.conflicts.length, label = count ? `Checks: ${count} to look at` : "Checks: nothing to report";
  $("checks").replaceChildren(count ? warningIcon() : fineIcon(), ...(count ? [h("span", { className: `count-badge${preview.problems.some((p) => p.level === "error") ? " error" : ""}` }, String(count))] : []));
  $("checks").title = $("checks").ariaLabel = label;
  $("problems").replaceChildren(...problemList(),
    h("p", { className: "hint" }, `${countOf(state.cards.length, "card")}, ${preview.entries} exported as entries, ~${preview.tokens} tokens in total.`));
}

/** From the list of checks to what one of them is about. On a small screen, the list would be over it. */
function leaveChecks(go: () => unknown, always = false) {
  if (always || matchMedia("(max-width: 1000px)").matches) $("checks-menu").hidePopover();
  go();
}

/** The problems, each with a link to its card. */
function problemList(): HTMLElement[] {
  const conflicts = preview.conflicts.map(({ id, why, sides }) => h("div", { className: "problem warning" },
    h("span", { className: "level" }, "Contradiction: "), why || "two passages do not agree.",
    h("small", {}, ...sides.flatMap((s, i) => [i ? " and " : "", h("button", { type: "button", className: "link", onclick: () => leaveChecks(() => goTo(s)) }, placeLabel(s))])),
    h("small", {}, h("button", { type: "button", className: "link", onclick: () => leaveChecks(() => void attempt(() => worldCheckup(id)), true) }, "See the two passages"))));
  const row = (p: Check, isHidden = false) => {
    const card = cardAt(p.path);
    return h("div", { className: `problem ${p.level}` },
      h("span", { className: "level" }, p.level === "error" ? "Error: " : "Warning: "), p.message,
      p.path !== undefined && h("small", {}, card
        ? h("button", { type: "button", className: "link", onclick: () => leaveChecks(() => select(card.path)) }, nameOf(card)) : p.path),
      p.mark && h("small", {}, h("button", { type: "button", className: "link", ariaLabel: `${isHidden ? "Show again" : "Hide"}: ${p.message}`, title: isHidden ? "" : "It comes back if what causes it changes",
        onclick: () => void attempt(async () => { await api("checks/hide", { mark: p.mark, show: isHidden }); await refresh(); }) }, isHidden ? "Show again" : "Hide")),
      p.goneId !== undefined && goneButtons(p.goneId));
  };
  const { problems, hiddenChecks } = preview;
  return [
    ...(problems.length || conflicts.length ? [] : [h("p", { className: "empty" }, "Nothing to report.")]), ...problems.map((p) => row(p)), ...conflicts,
    ...(hiddenChecks.length ? [h("details", { open: showsHidden, ontoggle: (e) => { showsHidden = (e.currentTarget as HTMLDetailsElement).open; } }, h("summary", {}, `Hidden: ${hiddenChecks.length}`), ...hiddenChecks.map((p) => row(p, true)))] : []),
  ];
}
/** The list is made again at each change: it stays open. */
let showsHidden = false;

/** What to do about a card that is gone: it was meant, or put it back if it is in the trash can. */
function goneButtons(id: string): HTMLElement {
  const trashed = state.trash.find((t) => t.kind === "card" && t.id === id);
  return h("div", { className: "row" },
    h("button", { type: "button", onclick: () => void attempt(async () => {
      await api("gone/accept", { id });
      await refresh();
      toast("Noted. If JanitorAI still has this entry, it goes away the next time you paste an export there.");
    }) }, "Yes, I deleted it"),
    trashed && h("button", { type: "button", onclick: () => void attempt(() => restore(trashed)) }, "Restore the card"));
}

// --- Header ---

const EXPORTS = [
  { label: "JanitorAI", note: "Lorebook JSON, to paste there", action: () => exportToJanitor() },
  { label: "SillyTavern", note: "World Info file, to import there", action: () => exportToSillyTavern() },
  { label: "A bot…", note: "With its lorebook, for either of them", action: () => exportSomeBot() },
];

const notExported = (errors: BuildResult["errors"]) =>
  toast(`Not exported, ${countOf(errors.length, "error")} to fix: ${errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
const saveFirst = () => toast(`Save or revert first: ${[...drafts.keys()].join(", ")}`);

async function exportSomeBot(): Promise<void> {
  const { bots } = state;
  if (!bots.length) return toast("This world has no bot yet. Create one in the Bots tab.");
  if (bots.length === 1) return exportBot(bots[0]!.file);
  await chooseWay("Export a bot", "Which one?", bots.map((b) => ({ label: botName(b), note: b.file, go: () => exportBot(b.file) })));
}

async function exportToSillyTavern(world: WorldAt = state): Promise<void> {
  if (isOpenWorld(world) && drafts.size) return saveFirst();
  const { chain, content } = chainOption();
  const how = await choose("Export to SillyTavern", [DOWNLOAD, COPY],
    h("ol", {},
      h("li", {}, "In SillyTavern, click the book icon at the top, Worlds/Lorebooks. Not the characters panel, which is for bots."),
      h("li", {}, "Click Import World Info and choose ", h("strong", {}, sillyTavernFile(world.name)), ". It needs this file: a copy cannot be pasted there."),
      h("li", {}, "Add the world to Active World(s) for all chats, or link it to a character.")),
    ...content);
  if (!how) return;
  const result = await api<SillyTavernResult>("build/sillytavern", { chain: chain.checked }, undefined, world.root);
  if (!result.json) return notExported(result.errors);
  if (!await deliver(how, result.fileName, result.json)) return;
  toast(`${result.count} entries ${DONE[how]}${result.disabled ? `, ${result.disabled} of them disabled` : ""} (~${result.tokens} tokens).`);
  await showNotes(result);
}

async function exportToJanitor(world: WorldAt = state): Promise<void> {
  if (isOpenWorld(world) && drafts.size) return saveFirst();
  const how = await choose("Export to JanitorAI", [COPY, DOWNLOAD],
    h("p", {}, "In JanitorAI, open the lorebook, switch to its <> view and paste the JSON over what is there. Then save. This format is not for SillyTavern, which would show an empty world."));
  if (how) await buildForJanitor(how, world);
}

async function buildForJanitor(how: Delivery, world: WorldAt, acceptIds = false): Promise<void> {
  const result = await api<BuildResult & { needs?: ScriptNeeds }>("build", { acceptIds }, undefined, world.root);
  if (result.errors.length) {
    notExported(result.errors);
  } else if (result.idErrors.length) {
    const accepted = await ask("Some ids changed or are gone", "Accept and export",
      h("p", {}, "JanitorAI recognizes entries by their id. Accept only if you meant to delete or replace these:"),
      messageList(result.idErrors.map((p) => (p.path ? `${p.path}: ${p.message}` : p.message))));
    if (accepted) await buildForJanitor(how, world, true);
  } else if (result.json) {
    if (!await deliver(how, janitorFile(world.name), result.json)) return;
    const waiting = result.withoutId.length
      ? ` ${result.withoutId.length} without an id: once this is saved on JanitorAI, copy its JSON from there and import it here.` : "";
    toast(`${result.count} entries ${DONE[how]}${result.disabled ? `, ${result.disabled} of them disabled` : ""} (~${result.tokens} tokens).${waiting}`);
    if (result.needs) await exportScript(result.needs, how, world);
  }
}

/** The second thing to paste there: what a lorebook of JanitorAI cannot do. */
async function exportScript({ names, bots }: ScriptNeeds, before: Delivery, { root }: WorldAt): Promise<void> {
  const bot = h("select", {}, ...bots.map((b) => new Option(b.name, b.file)), new Option(bots.length ? "Any other bot, for the events only" : "Any bot", ""));
  const how = await choose("One more thing to paste: the script", [COPY, DOWNLOAD],
    h("p", {}, before === "copy" ? "First paste your lorebook there: copying the script replaces it in your clipboard. " : "Your lorebook is ready. ", "On JanitorAI, events that last or have a pause, and the levels of a story, need a script. Lore Builder wrote it for you."),
    names.length > 0 && h("p", { className: "hint" }, `In the script, and off in the lorebook: ${names.join(", ")}.`),
    bots.length > 0 && field("For which bot?", bot),
    h("ol", {},
      h("li", {}, "In JanitorAI, open ", h("strong", {}, "Scripts"), " in the menu of your profile, then ", h("strong", {}, "Create New Script"), "."),
      h("li", {}, "Choose ", h("strong", {}, "Advanced"), ", not Lorebook. Paste the script over what is there, and save."),
      h("li", {}, "Assign it to your bot, next to the lorebook.")),
    h("p", { className: "hint" }, bots.length > 1 ? "Each bot with levels has its own script. " : "", "After you change one of these cards, export again and paste both."));
  if (!how) return;
  const { script, fileName, notes } = await api<ScriptResult>("build/script", { bot: bot.value || undefined }, undefined, root);
  if (!await deliver(how, fileName, script, "the script")) return;
  toast(`The script is ${DONE[how]}.`);
  if (notes.length) await ask("Not quite the same as in SillyTavern", "OK", h("p", {}, "On JanitorAI, a script only sees the last 3 messages. So, for these cards:"), messageList(notes.map((n) => `${n.path}: ${n.message}.`)));
}

/** Asks which version to keep of each field changed on both sides. Undefined if the user cancels. */
async function settle(conflicts: ImportResult["conflicts"]): Promise<Record<string, Side> | undefined> {
  const radios: HTMLInputElement[] = [];
  const option = (key: string, side: Side, title: string, text: Piece[]) => {
    const radio = h("input", { type: "radio", name: key, value: side, required: true });
    radios.push(radio);
    return h("label", { className: "version" }, h("span", {}, radio, title), h("pre", {},
      ...text.map((p) => p.changed ? h("mark", {}, p.text.replaceAll("\n", "↵\n")) : p.text)));
  };
  const all = (side: Side, label: string) => h("button", {
    type: "button", onclick: () => { for (const r of radios) r.checked = r.value === side; },
  }, label);
  const confirmed = await ask("Changed on both sides", "Import",
    h("p", {}, "These were edited both here and on JanitorAI since the last exchange. Choose what to keep: the differences are underlined. Nothing is imported yet."),
    conflicts.length > 1 && h("div", { className: "actions" }, all("local", "Keep all mine"), all("online", "Take all from JanitorAI")),
    h("div", { className: "report" }, ...conflicts.map((c) => {
      const [local, online] = diffWords(c.local, c.online);
      return h("fieldset", {},
      h("legend", {}, `${c.name}: ${c.field}`), c.note !== undefined && h("p", {}, c.note),
      h("div", { className: "versions" }, option(c.key, "local", "Mine", local), option(c.key, "online", "JanitorAI", online)));
    })));
  return confirmed ? Object.fromEntries(radios.filter((r) => r.checked).map((r) => [r.name, r.value as Side])) : undefined;
}

async function importFile(data: unknown, options: ImportOptions = {}): Promise<void> {
  const result = await api<ImportResult>("import", { data, ...options });
  if (result.trashed.length) {
    const boxes = result.trashed.map((t) => ({ t, box: h("input", { type: "checkbox" }) }));
    if (!await ask("Some cards are in your trash can", "Continue",
      h("p", {}, "They are still on JanitorAI. Tick the ones to restore. The others stay in the trash can, and will be gone from JanitorAI once you paste your next export there."),
      h("div", { className: "report" }, ...boxes.map(({ t, box }) => h("label", { className: "checkbox" }, box, t.name))))) return;
    // From the top of the tree, so that each card finds the one that contained it.
    const chosen = boxes.filter(({ box }) => box.checked).map(({ t }) => t).sort((a, b) => ancestorsOf(a.path).length - ancestorsOf(b.path).length);
    for (const t of chosen) await api("restore", { file: t.file });
    return importFile(data, { ...options, skipTrashed: true });
  }
  if (result.conflicts.length) {
    const keep = await settle(result.conflicts);
    return keep && importFile(data, { ...options, keep });
  }
  if (result.errors.length) {
    const retry = await ask("Nothing was imported", result.needsAcceptIds ? "Accept the new ids" : "OK", messageList(result.errors));
    if (retry && result.needsAcceptIds) await importFile(data, { ...options, acceptIds: true });
    return;
  }
  pastedJson = "";
  await refresh();
  await ask("Import done", "OK", h("p", {}, `${result.updated} card(s) updated, ${result.created} new${result.toSort ? `, ${result.toSort} of them in the inbox to be sorted` : ""}.`), messageList(result.messages));
}

/** What the user is importing, kept until it is imported so that an error never loses it. */
let pastedJson = "";

async function importWorld() {
  const checkDrafts = () => { if (drafts.size) throw new Error(`Save or revert first: ${[...drafts.keys()].join(", ")}`); };
  checkDrafts();
  const text = h("textarea", {
    value: pastedJson, rows: 12, required: true, autofocus: true, spellcheck: false, placeholder: "Paste the JSON here",
    oninput: () => { pastedJson = text.value; }, onfocus: () => text.select(),
  });
  const file = h("input", { type: "file", accept: ".json,application/json", hidden: true });
  let loaded: { name: string; text: string } | undefined, lorebook: { data: unknown; name: string } | undefined;
  file.onchange = () => void attempt(async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    text.value = pastedJson = await chosen.text();
    loaded = { name: chosen.name, text: pastedJson };
    file.value = ""; // so that the same file can be loaded again
  });
  await askUntilDone("Import JSON", "Import", [
    h("p", {}, "Paste your lorebook's JSON from JanitorAI, or load it from a file. A World Info file of SillyTavern works too: you then see what is inside, and choose where it goes."),
    text, file,
    h("div", {}, h("button", { type: "button", onclick: () => file.click() }, "Load from file…")),
  ], async () => {
    checkDrafts();
    let data: unknown;
    try { data = JSON.parse(text.value.replace(/^\uFEFF/, "")); }
    catch (e) { throw new Error(`This JSON is incomplete or damaged, nothing was imported. Copy all of it, from the first character to the last. (${(e as Error).message})`); }
    if (entriesOf(data)) lorebook = { data, name: loaded?.text === text.value ? loaded.name : "" };
    else await importFile(data);
  });
  if (lorebook && await importWorldInfo(lorebook.data, lorebook.name)) pastedJson = "";
}

const newCardTitle = (to: string) => to === CHARACTERS ? "New character" : to === DRAFTS ? "New draft" : `New card in ${placeName(to)}`;

/** Opens a card that was just created. */
async function open(created: Promise<{ path: string }>) {
  openPath = (await created).path;
  trashOpen = false;
  reveal(openPath);
  await refresh();
}

/** Asks for a name, and inside a card for a type, then creates the card in `to`: a card, a section or the drafts. */
async function createNew(to: string) {
  const name = h("input", { required: true, autofocus: true });
  const types = !isCardPath(to) ? [] : [...SECTIONS, ...state.sections.filter((dir) => !sectionIn(dir)).map((dir) => ({ dir, tag: sectionType(dir).label, icon: sectionType(dir).icon }))]
    .map((s) => ({ ...s, radio: h("input", { type: "radio", name: "type", value: s.dir, required: true }) }));
  if (!await ask(newCardTitle(to), "Create", field("Name", name),
    types.length > 0 && h("fieldset", { className: "types" }, h("legend", {}, "Type"),
      ...types.map((t) => h("label", {}, t.radio, `${t.icon} ${typeName(t.tag)}`))))) return;
  const type = types.find((t) => t.radio.checked)?.dir;
  await open(api("create", { name: name.value, to, type } satisfies NewCard));
}

const createMissing = (path: string) => open(api("create/missing", { path }));

async function createWorldCard() {
  const name = h("input", { required: true, autofocus: true, value: state.name });
  if (await ask("Describe the world", "Create", field("Name", name))) await open(api("create/world", { name: name.value }));
}

// --- Worlds ---

/** What to import in a world that was just made for it. */
type FirstImport = "janitor" | "notes";
const openInPage = (root: string, first?: FirstImport) => location.assign(`./?world=${encodeURIComponent(root)}${first ? `&import=${first}` : ""}`);
const editedOn = (w: WorldInfo) => `edited ${new Date(w.lastEdited).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;

/** A dialog that stays open, with its error, until the action works or the user cancels. */
async function askUntilDone(title: string, confirm: string, content: Child[], action: () => Promise<void>, className?: string) {
  const error = h("p", { className: "form-error", role: "alert" });
  while (await choose(title, [{ label: confirm, value: true, ...(className && { className }) }], ...content, error)) {
    try { return await action(); }
    catch (e) { error.textContent = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message; }
  }
}

/**
 * Browses the folders of the computer, since a web page cannot get a real path from the system's own dialog.
 * With `worlds`, clicking a world chooses it. Otherwise, going to a folder chooses it.
 */
function folderPicker(worlds: boolean, choose: (path: string) => void) {
  const list = h("div", { className: "list" }), here = h("div", { className: "path" });
  const show = async (path?: string) => {
    const folder = await api<FolderList>("folder", { path });
    here.textContent = folder.path || "This computer";
    const go = (to: string) => void attempt(async () => { const shown = await show(to); if (!worlds) choose(shown); });
    const parent = folder.parent;
    list.replaceChildren(
      ...(parent === null ? [] : [h("button", { type: "button", className: "folder", onclick: () => go(parent) }, "↑ Parent folder")]),
      ...folder.folders.map((f) => {
        const selectable = worlds && f.kind !== "folder";
        const button = h("button", {
          type: "button", className: "folder", title: f.path,
          onclick: () => {
            if (!selectable) return go(f.path);
            choose(f.path);
            for (const b of list.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === button));
          },
        }, h("span", {}, f.name), f.kind === "world" && h("span", { className: "badge" }, "world"),
          f.kind === "cards" && h("span", { className: "badge" }, "cards"),
          !selectable && h("span", { className: "mark" }, "›"));
        return button;
      }),
      !folder.folders.length ? h("div", { className: "empty" }, "No folder here") : "");
    list.scrollTop = 0;
    return folder.path;
  };
  return { element: h("div", { className: "picker" }, here, list), show };
}

/** The name of a new world, and its folder. The end of the path follows the name, until the user writes another one. */
async function whereToMake(called = "") {
  const home = await api<Home>("home");
  const name = h("input", { required: true, autofocus: true, value: called });
  let parent = home.defaultFolder, follows = true;
  const folder = h("input", { required: true });
  const suggest = () => {
    if (follows) folder.value = parent && parent.replace(/[\\/]+$/, "") + home.separator + folderName(name.value);
    folder.scrollLeft = folder.scrollWidth; // a long path would hide its end
  };
  suggest();
  name.oninput = suggest;
  folder.oninput = () => {
    const end = folder.value.lastIndexOf(home.separator) + 1;
    follows = end > 0 && folder.value.slice(end) === folderName(name.value);
    if (follows) parent = folder.value.slice(0, end);
  };
  const picker = folderPicker(false, (path) => { parent = path; follows = true; suggest(); });
  picker.element.hidden = true;
  const browse = h("button", { type: "button", onclick: () => void attempt(async () => {
    picker.element.hidden = !picker.element.hidden;
    if (!picker.element.hidden) await picker.show(folder.value);
  }) }, "Browse…");
  return { name, folder, fields: [
    field("World name", name),
    h("div", { className: "field" }, h("span", {}, "Target folder"), h("div", { className: "with-button" }, folder, browse)),
    picker.element,
  ] };
}

async function newWorld(first?: FirstImport) {
  const { name, folder, fields } = await whereToMake();
  await askUntilDone("Create new world", "Create", [
    first && h("p", {}, first === "notes" ? "Your notes go in a world of their own. You choose them right after." : "Your lorebook goes in a world of its own. You bring its JSON right after."),
    ...fields,
  ], async () => openInPage((await api<{ root: string }>("world/create", { name: name.value, folder: folder.value })).root, first));
}

/** A second world to try things in, which nothing ties to this one. */
async function duplicateWorld(world: { root: string; name: string } = state) {
  const isOpen = worldOpen() && world.root === state.root;
  if (isOpen && !await settleUnsaved("Duplicate without them", "The copy is made from what is saved. These changes are not:")) return;
  const { name, folder, fields } = await whereToMake(`${world.name} copy`);
  await askUntilDone(`Duplicate ${world.name}`, "Duplicate", [
    h("p", {}, "You get a separate world with the same cards, private notes, bots and page. Change anything there: this one stays as it is."),
    ...fields,
    h("p", { className: "hint" }, "The copy starts without a git repo, trash can or backups, and without the ids of JanitorAI: there, it is a new lorebook."),
  ], async () => {
    const { root } = await api<{ root: string }>("world/duplicate", { name: name.value, folder: folder.value }, undefined, world.root);
    if (worldsOpen) { // on its page, the copy is seen next to the others
      await loadWorlds();
      return toast(`${name.value.trim()} is in your worlds`);
    }
    drafts.clear(); // those that were not wanted
    botDrafts.clear();
    openInPage(root);
  });
}

/** The copy is then a world like any other. */
async function loadDemo(id: string) {
  toast("Loading it…");
  const { root, isOld, isEdited } = await api<DemoCopy>("world/demo", { id });
  toast("");
  if (!isOld) return openInPage(root);
  const wantsNew = await choose("There is a new version of the demo world", [{ label: "Get the new one", value: true }, { label: "Keep mine", value: false }],
    h("p", {}, `Your copy goes to the trash can${isEdited ? ", with your changes" : ""}. You can restore it from there.`));
  if (wantsNew === undefined) return;
  if (!wantsNew) return openInPage(root);
  openInPage((await api<DemoCopy>("world/demo", { id, renew: true })).root);
}

/** Back to the start screen. */
async function closeWorld() {
  if (!await settleUnsaved("Close without them", "These changes are lost if you close the world now:")) return;
  drafts.clear();
  botDrafts.clear();
  location.assign("./");
}

async function openWorld() {
  const home = await api<Home>("home");
  const folder = h("input", { required: true, placeholder: "Select a world below, or paste the path of its folder" });
  const picker = folderPicker(true, (path) => { folder.value = path; });
  const last = home.recent[0]?.root;
  await picker.show(last ? last.slice(0, last.lastIndexOf(home.separator)) || home.separator : home.defaultFolder);
  await askUntilDone("Open another folder", "Open", [field("World folder", folder), picker.element], async () => {
    const opened = await api<Opened>("world/open", { path: folder.value });
    if ("root" in opened) return openInPage(opened.root);
    const name = h("input", { required: true, value: opened.suggestedName, autofocus: true });
    await askUntilDone("Turn this folder into a world?", "Create world.yaml", [
      h("p", {}, "It has cards but no world.yaml, the file that holds a world's name and settings. Your cards are not changed."),
      field("World name", name),
    ], async () => {
      const done = await api<Opened>("world/open", { path: folder.value, newName: name.value });
      if ("root" in done) openInPage(done.root);
    });
  });
}

/** A public repo of GitHub can have several worlds, or images with a world inside: then one is chosen. */
async function getWorld() {
  const link = h("input", { required: true, autofocus: true, spellcheck: false, placeholder: "https://github.com/name/repo" });
  await askUntilDone("Get a world from a link", "Get it", [
    h("p", {}, "Paste the address of a world, or of a library of images, that someone published on GitHub. You get your own copy, and need no account. For a repo of yours that is private, git opens it with the sign-in of this computer."),
    field("Address of the repo", link),
    h("p", { className: "hint" }, "Your copy does not follow the changes of its author. To get them, get the world again: it goes to another folder."),
  ], async () => {
    toast("Getting it…");
    let isGit = false;
    const got = await api<Got>("world/download", { link: link.value }).catch((e) => {
      if (!(e instanceof ApiError && e.reason === "git")) throw e;
      isGit = true;
      return api<Got>("world/get", { link: link.value });
    });
    if ("root" in got) return openInPage(got.root);
    toast("");
    if (got.library) return showLibrary(got.library, got.worlds, link.value);
    let chosen: string | undefined;
    await ask("Which world?", "Cancel", h("p", {}, "This repo has several worlds:"),
      h("div", { className: "report" }, ...got.worlds.map((w) => h("button", { type: "button", className: "recent", onclick: () => { chosen = w.folder; dismiss(); } }, w.name, h("small", {}, w.folder || "at the top of the repo")))));
    if (chosen === undefined) return;
    await getOne(link.value, chosen, isGit);
  });
}

async function getOne(link: string, folder: string, isGit = false) {
  toast("Getting the whole world…");
  let got: Got;
  try { got = await api<Got>(isGit ? "world/get" : "world/download", { link, folder }); } finally { toast(""); }
  if ("root" in got) openInPage(got.root);
}

/** The images in the library of someone else. A click shows what is inside, like a file dropped on the page. */
async function showLibrary({ id, images, hasList }: LibraryView, worlds: { folder: string; name: string }[], link: string) {
  const url = (image: LibraryImage) => `api/library/image?${new URLSearchParams({ id, path: image.path })}`;
  const search = h("input", { type: "search", placeholder: "Find a character, a world, an author or a tag", ariaLabel: "Find a character, a world, an author or a tag" });
  for (;;) {
    let chosen: LibraryImage | undefined, folder: string | undefined, next: "keep" | "whole" | undefined;
    const none = h("p", { className: "hint", hidden: true }, "Nothing matches.");
    const buttons = images.map((image) => ({
      words: `${image.name} ${image.world} ${image.creator} ${image.path} ${(image.tags ?? []).join(" ")} ${image.language === undefined ? "" : languageLabel(image.language)}`.toLowerCase(),
      element: h("button", { type: "button", className: "library-image", title: image.path, onclick: () => { chosen = image; dismiss(); } },
        smallPicture(id, image), h("strong", {}, image.name),
        h("small", {}, image.world ? `${image.world}, ${countOf(image.cards, "card")}${image.hasTree ? "" : ", no tree"}` : "No lorebook"),
        image.creator && h("small", {}, `By ${image.creator}`)),
    }));
    const filter = () => {
      for (const b of buttons) b.element.hidden = !b.words.includes(search.value.trim().toLowerCase());
      none.hidden = buttons.some((b) => !b.element.hidden);
    };
    search.oninput = filter;
    filter();
    const dialog = $("dialog"), closed = ask(`Library: ${countOf(images.length, "image")}`, "Close",
      images.length > 8 && search, h("div", { className: "library" }, ...buttons.map((b) => b.element)), none,
      worlds.length > 0 && h("p", {}, "It also has whole worlds, with all their files. You get your own copy, to change as you like:"),
      worlds.length > 0 && h("div", { className: "report" }, ...worlds.map((w) => h("button", { type: "button", className: "recent", onclick: () => { folder = w.folder; dismiss(); } }, w.name, h("small", {}, w.folder || "at the top of the repo")))),
      h("div", { className: "row" }, h("button", { type: "button", onclick: () => { next = "keep"; dismiss(); } }, "Add it to my libraries…"),
        // Its list only says which images it has.
        hasList && h("button", { type: "button", onclick: () => { next = "whole"; dismiss(); } }, "Look for worlds in folders too")));
    dialog.classList.add("wide");
    await closed;
    dialog.classList.remove("wide");
    if (folder !== undefined) return getOne(link, folder);
    if (next === "keep") return addLibrary(link);
    if (next === "whole") {
      toast("Getting the whole repo…");
      let got: Got;
      try { got = await api<Got>("world/download", { link, isWhole: true }); } finally { toast(""); }
      if ("root" in got) return openInPage(got.root);
      if (got.library) return showLibrary(got.library, got.worlds, link);
      return;
    }
    if (!chosen) return;
    const res = await fetch(url(chosen));
    if (!res.ok) throw new Error((await res.json()).error);
    if (await importCharacter(await res.blob())) return;
  }
}

/** The small picture of an image of a repo, or the image itself if there is none. */
function smallPicture(id: string, image: { path: string; hasSmall?: boolean }) {
  const picture = h("img", { alt: "", loading: "lazy" }), whole = `api/library/image?${new URLSearchParams({ id, path: image.path })}`;
  picture.onerror = () => { picture.onerror = null; picture.src = whole; };
  picture.src = image.hasSmall ? `api/library/small?${new URLSearchParams({ id, path: image.path })}` : whole;
  return picture;
}

// --- The library of this computer ---

/** Whether the library is shown instead of the world, or of the start screen. The world stays open behind it. */
/** One of these two pages takes the place of the world, or of the start screen. */
let libraryOpen = false, worldsOpen = false;
let shelf: LibraryPage | undefined;
/** What is on git. Undefined until it is known. */
let shelfGit: LibraryGit | undefined;
let shelfError = "", shelfSearch = "", shelfLoads = 0;
/** The tags that the images shown must have. */
let shelfTags = new Set<string>();
/** A code, "none" for the bots that do not say it, or nothing for all of them. */
let shelfLanguage = "";
/** The new versions of the images that come from other libraries, by file. */
let shelfNews: Record<string, Origin & { id: string }> = {};
/** The library of someone else that is shown instead. */
let guest: { known: KnownLibrary; view?: OtherLibrary; error?: string } | undefined;

type Stored = LibraryPage["images"][number];
type Remote = LibraryGit["others"]["images"][number];
const storedUrl = (image: Stored) => `api/library/file?${new URLSearchParams({ file: image.path, id: image.id })}`;
const remoteUrl = (id: string, image: { path: string }) => `api/library/image?${new URLSearchParams({ id, path: image.path })}`;
const fileTitle = (path: string) => path.replace(/^.*\//, "").replace(/\.png$/i, "");

function openMyLibrary() { guest = undefined; return openLibrary(); }

async function openLibrary() {
  if (document.body.classList.contains("in-settings")) closeSettings();
  libraryOpen = true;
  worldsOpen = false;
  updateAddress();
  await showLibraryPage();
}

/** Back to what was open before. */
function closeLibrary() {
  if (!libraryOpen && !worldsOpen) return;
  hideLibrary();
  updateAddress();
}

function hideLibrary() {
  libraryOpen = worldsOpen = false;
  shelfLoads++; // an answer that is still to come is for nobody
  document.body.classList.remove("in-library");
  $("library").hidden = true;
  $("library").replaceChildren();
  document.title = worldOpen() ? `${state.name} · Lore Builder` : "Lore Builder";
  void attempt(async () => { if (worldOpen()) await refresh(); else await showHome(); }); // the trash can may have changed
}

function showLibraryFromAddress() {
  const { view } = placeInAddress();
  if (view === "library" || view === "worlds") {
    libraryOpen = view === "library";
    worldsOpen = !libraryOpen;
    void attempt(libraryOpen ? showLibraryPage : showWorldsPage);
  } else if (libraryOpen || worldsOpen) hideLibrary();
}

async function showLibraryPage() {
  showShelf("My library");
  await loadLibrary();
}

/** The trash can of the open world also shows the deleted worlds and images. Without a world, a window shows them. */
function openTrashFromShelf() {
  if (!worldOpen()) return void attempt(worldTrash);
  hideLibrary();
  showTrash();
}

function showShelf(title: string) {
  document.body.classList.add("in-library");
  $("library").hidden = false;
  $("library").ariaLabel = title;
  document.title = `${title} · Lore Builder`;
  $("library-back").textContent = worldOpen() ? `← Back to ${state.name}` : "← Back to the start screen";
  $("library-back").onclick = closeLibrary;
}

// --- My worlds ---

async function openMyWorlds() {
  if (document.body.classList.contains("in-settings")) closeSettings();
  libraryOpen = false;
  worldsOpen = true;
  updateAddress();
  await showWorldsPage();
}

async function showWorldsPage() {
  showShelf("My worlds");
  $("library").replaceChildren();
  await loadWorlds();
}

let worldsGit: WorldsOnGit | undefined;
/** `keepMarks`: until git answers, each world keeps what was said about it. */
async function loadWorlds(keepMarks = false) {
  const load = ++shelfLoads, page = await api<WorldsPage>("worlds");
  if (!worldsOpen || load !== shelfLoads) return;
  const show = (git?: WorldsOnGit, error?: string) => showWorlds(page, git, error);
  show(keepMarks ? worldsGit : undefined);
  if (!page.isHere || !(page.withRepo.length || page.hasLibrary)) return;
  let git: WorldsOnGit | undefined, error: string | undefined;
  try { git = await api<WorldsOnGit>("worlds/git", {}); } catch (e) { error = (e as Error).message; }
  if (worldsOpen && load === shelfLoads) show(worldsGit = git, error);
}

/** `git` comes later: the worlds do not wait for it. */
function showWorlds({ worlds, deleted, folder, withRepo, hasLibrary, withBots, isHere }: WorldsPage, git?: WorldsOnGit, error?: string) {
  const errors = [...new Set([...(error === undefined ? [] : [error]), ...git?.errors ?? []])];
  // A world is on git in the repo of the worlds, or with its source in the library.
  const sources = git?.library?.sources ?? [], sourceOf = (root: string) => sources.find((s) => s.root === root), ownOf = (root: string) => git?.worlds[root];
  const isNowhere = ({ root }: WorldTile) => !sourceOf(root) && (withRepo.includes(root) ? ownOf(root)?.state === "new" : true) && (!hasLibrary || git?.library !== undefined);
  const nowhere = git || !(withRepo.length || hasLibrary) ? worlds.filter(isNowhere) : [], alone = nowhere.filter((w) => !withRepo.includes(w.root));
  const count = (own: WorldOnGit["state"], source: LibrarySource["state"]) => worlds.filter(({ root }) => [own, "both"].includes(ownOf(root)?.state ?? "") || sourceOf(root)?.state === source).length;
  const changed = count("behind", "behind"), changedThere = count("ahead", "other"), hasProblem = errors.length > 0 || worlds.some(({ root }) => ownOf(root)?.problem !== undefined || sourceOf(root)?.problem !== undefined);
  const summary = [nowhere.length && `${nowhere.length} not on git`, changed && `${changed} changed since`, changedThere && `${changedThere} changed on git`].filter(Boolean).join(", ") || (hasProblem ? "" : "All of them are there");
  const repoLine = ({ repo, web, visibility }: WorldsOnGit["repos"][number], label: string) => h("p", {}, label, h("strong", {}, visibilityLabel(visibility)), ` · ${repo} `, web !== undefined && h("a", { href: web, target: "_blank", rel: "noreferrer" }, "Open"));
  const places = [{ title: "", of: worlds.filter((w) => !w.isElsewhere) }, { title: "In other folders", of: worlds.filter((w) => w.isElsewhere) }];
  showInLibrary([
    h("div", { className: "library-tools" }, h("h2", {}, `My worlds: ${countOf(worlds.length, "world")}`),
      h("button", { className: "primary", onclick: () => void attempt(() => newWorld()) }, "Create new world"), h("button", { onclick: () => void attempt(chooseImport) }, "Import…"),
      h("button", { onclick: () => void attempt(tryDemo) }, "Try a demo…"),
      h("button", { title: "For a world that is kept elsewhere", onclick: () => void attempt(openWorld) }, "Open another folder…")),
    // Git is an extra: without it, one quiet line offers it.
    isHere && alone.length > 0 && h("p", { className: "hint" }, alone.length === worlds.length ? "They are only on this computer. " : `Only on this computer: ${alone.map((w) => w.name).join(", ")}. `, h("button", { className: "link", onclick: () => void attempt(() => openSettings("Git")) }, "Keep a copy on git…")),
    ...(git?.repos ?? []).map((repo) => repoLine(repo, sources.length ? "Worlds: " : "")),
    git?.library && sources.length > 0 && repoLine(git.library, "Library: "),
    git && (git.repos.length > 0 || sources.length > 0) && summary !== "" && h("p", { className: "hint" }, `${summary}.`),
    isHere && (withRepo.length > 0 || hasLibrary) && !git && !errors.length && h("p", { role: "status" }, "Looking at what is on git…"),
    errors.length > 0 && h("div", { className: "banner" }, ...errors.map((e) => h("p", {}, `Your worlds are here, but a repo cannot be read. ${e}`)), h("button", { onclick: () => void attempt(() => loadWorlds()) }, "Try again"), " ", h("button", { onclick: () => void attempt(() => openSettings("Git")) }, "Settings")),
    !worlds.length && h("p", { className: "empty" }, "No world yet. Create one, or import what you have."),
    ...places.filter((p) => p.of.length).flatMap(({ title, of }) => [title !== "" && h("h3", {}, title), h("div", { className: "worlds" }, ...of.map((w) => worldTile(w, worlds, ownOf(w.root), sourceOf(w.root) ?? (git?.library && !withBots.includes(w.root) ? { state: "new" } : undefined))))]),
    deleted.length > 0 && h("p", { className: "see-deleted" }, `There ${deleted.length === 1 ? "is" : "are"} ${countOf(deleted.length, "deleted world")}, `, h("button", { className: "link", onclick: openTrashFromShelf }, `click here to see ${deleted.length === 1 ? "it" : "them"}`), "."),
    h("div", { className: "path" }, folder),
  ], undefined);
}

type LibrarySource = LibraryGit["sources"][number];
/** A world without its source in the library. */
interface NoSource { state: "new"; problem?: string }

/** Whether a world is on git as it is here, or a button to send it. Its own repo and the library are two choices. A world with a bot in the library sends its source with it. */
function worldOnGit({ root, name }: WorldTile, own?: WorldOnGit, source?: LibrarySource | NoSource) {
  const line = (label: string, { state: at, problem }: { state?: WorldOnGit["state"] | LibrarySource["state"]; problem?: string }, publish: () => Promise<void>, what: string) => {
    const button = (text: string, title: string, className = "changed") => sendTool(what, text, `${name}: ${title}`, publish, className);
    return h("div", { className: "world-git" }, label, problem !== undefined ? h("small", { className: "warning" }, problem)
      : at === "new" ? button("+ Publish", "not on git. Publish it", "")
      : at === "same" ? h("span", { className: "same" }, "✓ On git")
      : at === "behind" ? button("↑ Update", "it changed since it was sent. Publish it again")
      : at === "ahead" ? button("↓ Get the changes", "it changed on git. Bring the changes here")
      : at === "both" ? button("↑↓ Compare…", "it changed here and on git. See how to put both together")
      : button("Compare…", "its source on git is not the one that this computer sent last"));
  };
  return h("div", { className: "world-gits" }, own && line(source ? "In its repo" : "", own, () => publishWorld({ root, name }), `world ${root}`),
    source && line("In the library", source, () => publishSource(root, name, false, "folder" in source ? source : undefined), `source ${root}`));
}

function worldTile(world: WorldTile, all: WorldTile[], onGit?: WorldOnGit, source?: LibrarySource | NoSource): HTMLElement {
  const { root, name, cards, bots, picture, problem, isElsewhere } = world, isOpen = worldOpen() && root === state.root;
  const open = () => (isOpen ? closeLibrary() : openInPage(root));
  const src = picture && `api/${{ card: "card/image", page: "page/picture", bot: "bot/image" }[picture.of]}?${new URLSearchParams({ world: root, [picture.of === "card" ? "path" : "file"]: picture.file, version: picture.version })}`;
  // A map is shown whole: cut, it loses its title and its edges. A portrait fills the frame.
  const shown = src && (picture.of === "bot" ? pictureAt(src) : h("span", { className: "whole-picture" }, pictureAt(src), pictureAt(src)));
  const inside = [shown ? shown : h("div", { className: "no-picture", ariaHidden: "true" }, "🗺️"), h("strong", {}, name), h("small", {}, `${countOf(cards, "card")}, ${countOf(bots.length, "bot")}`),
    h("small", {}, isOpen ? "Open now" : editedOn(world)), (isElsewhere || folderNote(world, all) !== "") && h("small", {}, isElsewhere ? root : folderNote(world, all)), problem !== undefined && h("small", { className: "warning" }, `It cannot be opened: ${problem}`)];
  return h("div", { className: "stored" },
    problem === undefined ? h("button", { className: "library-image", title: bots.length ? `Bots: ${bots.join(", ")}` : root, ariaLabel: `Open ${name}`, onclick: () => void attempt(async () => open()) }, ...inside) : h("div", { className: "library-image" }, ...inside),
    problem === undefined && (onGit || source) && worldOnGit(world, onGit, source),
    h("div", { className: "stored-tools" },
      ...(problem === undefined ? [imageTool("Open", `Open ${name}`, async () => open()), imageTool("Duplicate…", `Duplicate ${name}`, () => duplicateWorld(world))] : []),
      ...(problem === undefined && cards ? [imageTool(downloadIcon(), `Export the lorebook of ${name}, for SillyTavern or JanitorAI`, () => exportWorld(world), "end")] : []),
      imageTool(trashIcon(), `Delete ${name}`, () => deleteWorld({ ...world, bots: bots.length }))));
}

/** Reads the folder, then asks git, which can take a while. */
async function loadLibrary() {
  const turn = ++shelfLoads;
  const next = await api<LibraryPage>("library");
  if (turn !== shelfLoads) return;
  if (next.repo !== shelf?.repo) shelfGit = undefined;
  shelf = next;
  shelfError = "";
  if (guest && !shelf.libraries.some((l) => l.link === guest!.known.link)) guest = undefined;
  renderLibrary();
  if (guest) return loadGuest(guest.known);
  if (shelf.images.some((i) => i.origin)) void lookForNews(turn);
  if (!shelf.repo || !shelf.isHere) return;
  try {
    const git = await api<LibraryGit>("library/git", {});
    if (turn !== shelfLoads) return;
    shelfGit = git;
  } catch (e) {
    if (turn !== shelfLoads) return;
    shelfGit = undefined;
    shelfError = (e as Error).message;
  }
  renderLibrary();
}

/** Without an answer, there is simply nothing new. */
async function lookForNews(turn: number) {
  const news = await api<typeof shelfNews>("libraries/updates", {}).catch(() => ({}));
  if (turn !== shelfLoads) return;
  const isSame = JSON.stringify(news) === JSON.stringify(shelfNews);
  shelfNews = news;
  if (!isSame) renderLibrary();
}

/** Shows the library of someone else. */
async function loadGuest(known: KnownLibrary) {
  const turn = ++shelfLoads;
  if (guest?.known.link !== known.link) guest = { known };
  delete guest!.error;
  renderLibrary();
  let next: typeof guest;
  try { next = { known, view: await api<OtherLibrary>("libraries/open", { link: known.link }) }; }
  catch (e) { next = { known, error: e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message }; }
  if (turn !== shelfLoads) return;
  guest = next;
  renderLibrary();
}

async function addLibrary(address = "") {
  const link = h("input", { required: true, autofocus: true, spellcheck: false, value: address, placeholder: "https://github.com/name/library" }), name = h("input", { placeholder: "Its address, if you leave this empty", maxLength: 80 });
  await askUntilDone("Add a library", "Add", [
    h("p", {}, "See the images that someone published on GitHub, and download those that you like. You need no account."),
    field("Address of the repo", link), field("Name in your list", name),
  ], async () => {
    toast("Reading it…");
    try { guest = { known: await api<KnownLibrary>("libraries/add", { link: link.value, name: name.value }) }; } finally { toast(""); }
    shelfSearch = "";
    shelfTags = new Set();
    shelfLanguage = "";
    await openLibrary();
  });
}

async function removeLibrary({ link, name }: KnownLibrary) {
  if (!await choose(`Remove library: ${name}`, [{ label: "Remove", value: true, className: "remove" }], h("p", {}, "It leaves your list. The images that you downloaded stay in your library."))) return;
  await api("libraries/remove", { link });
  guest = undefined;
  await loadLibrary();
}

/** Puts an image of another library in the one of this computer. */
async function downloadImage(link: string, id: string, path: string, isNew = false) {
  toast("Downloading…");
  try { await api("libraries/download", { link, id, path }); } finally { toast(""); }
  shelfNews = {};
  await loadLibrary();
  toast(isNew ? `${fileTitle(path)} is up to date. The former version is in the trash can` : `${fileTitle(path)} is in your library`);
}

/** Chooses which library is shown, when there are several. */
function libraryPicker() {
  const { libraries } = shelf!;
  if (!libraries.length) return undefined;
  const pick = h("select", { id: "library-pick", ariaLabel: "Library" }, new Option("My library", ""), ...libraries.map((l) => new Option(l.name, l.link)));
  pick.value = guest?.known.link ?? "";
  pick.onchange = () => {
    const known = libraries.find((l) => l.link === pick.value);
    shelfSearch = "";
    shelfTags = new Set();
    shelfLanguage = "";
    if (known) return void attempt(() => loadGuest(known));
    guest = undefined;
    void attempt(loadLibrary);
  };
  return pick;
}

let abouts = 0;

function renderLibrary() {
  if (!shelf || !libraryOpen) return;
  const wasPicking = document.activeElement?.id === "library-pick";
  if (guest) renderGuest(guest);
  else renderShelf(shelf);
  if (wasPicking) document.getElementById("library-pick")?.focus();
}

/** One image in the grid, with its details. */
function imageTile(image: LibraryImage, { picture, status = "", note = "", isAway = false, look }: { picture: HTMLImageElement; status?: string; note?: string; isAway?: boolean; look: () => Promise<void> }, ...tools: Child[]) {
  const about = h("div", { className: "about", id: `about-${++abouts}` },
    h("strong", {}, image.world || "No lorebook"), h("span", {}, countOf(image.cards, "card")),
    image.tags && h("span", {}, image.tags.join(", ")), image.language !== undefined && h("span", {}, languageName(image.language)), h("p", {}, image.scenario || "No scenario."), status !== "" && h("span", {}, status), h("small", {}, image.path));
  const open = h("button", { className: "library-image", ariaLabel: `${image.name}: see what is inside`, onclick: () => void attempt(look) },
    picture, image.language !== undefined && h("span", { className: "language", title: languageName(image.language), ariaHidden: "true" }, image.language.toUpperCase()), h("strong", {}, image.name),
    h("small", {}, image.world ? `${countOf(image.cards, "card")}${image.hasTree ? "" : ", no tree"}` : "No lorebook"), // its world is above
    image.creator && h("small", {}, `By ${image.creator}`), note !== "" && h("small", {}, note));
  open.setAttribute("aria-describedby", about.id);
  // A finger does not hover.
  const more = h("button", { className: "more", ariaLabel: `Details of ${image.name}`, ariaExpanded: "false", onclick: () => { more.ariaExpanded = String(about.classList.toggle("open")); } }, "i");
  return {
    isEmpty: false, world: image.world, key: "key" in image ? String(image.key) : "",
    words: `${image.name} ${image.world} ${image.creator} ${image.path} ${(image.tags ?? []).join(" ")} ${image.language === undefined ? "" : languageLabel(image.language)}`.toLowerCase(),
    tags: image.tags ?? [], language: image.language ?? "none",
    element: h("div", { className: `stored${isAway ? " elsewhere" : ""}` }, open, about, more, h("div", { className: "stored-tools" }, ...tools)),
  };
}
/** In the place of an image, under the name of its world. */
const emptyTile = (world: string, title: string, text: string, ...tools: Child[]) => ({
  world, key: "", words: `${title} ${world}`.toLowerCase(), tags: [] as string[], language: "none", isEmpty: true,
  element: h("div", { className: "stored absent" }, h("p", {}, h("strong", {}, title), h("small", {}, text)), tools.length > 0 && h("div", { className: "stored-tools" }, ...tools)),
});
/** The page of a world in the repo of the library. */
function pageLine(page: LibraryGit["pages"][number], web: string | undefined) {
  const { name, folder, root, problem, isSame } = page;
  return h("div", { className: "world-page" },
    web !== undefined ? h("a", { href: `${web}/tree/HEAD/${folder.split("/").map(encodeURIComponent).join("/")}`, target: "_blank", rel: "noreferrer", title: `Read the page of ${name} in your repo` }, "Its page") : "Its page",
    root === undefined ? h("span", { className: "hint" }, "Its world is not on this computer")
      : problem !== undefined ? h("span", { className: "hint" }, problem)
      : isSame ? h("span", { className: "same" }, "✓ On git")
      : sendTool(`page ${root}`, "↑ Update", `The page of ${name}: the one on git is not up to date. Publish it again`, () => publishPage(root, name), "changed"),
    imageTool(trashIcon(), `Take the page of ${name} off git`, () => takePageOff(page), "bin"));
}

/** The source of a world in the repo of the library, when no bot here can show it: the world has none in the library, or is not on this computer. */
function sourceLine(source: LibrarySource, web: string | undefined) {
  const { name, folder, root, state: at, problem, files, size } = source, about = `${countOf(files, "file")}, ${sizeText(size)}`;
  return h("div", { className: "world-page" },
    web !== undefined ? h("a", { href: `${web}/tree/HEAD/${[...folder.split("/"), "source"].map(encodeURIComponent).join("/")}`, target: "_blank", rel: "noreferrer", title: `The files of ${name} in your repo: ${about}` }, "Its source") : h("span", { title: about }, "Its source"),
    root === undefined ? imageTool("↓ Import", `Get the whole world ${name}, with its images, on this computer (${about})`, () => importSource(source))
      : problem !== undefined ? h("span", { className: "hint" }, problem)
      : at === "same" ? h("span", { className: "same" }, "✓ On git")
      : at === "behind" ? sendTool(`source ${root}`, "↑ Update", `The source of ${name}: the one on git is not up to date. Publish it again`, () => publishSource(root, name), "changed")
      : sendTool(`source ${root}`, "Compare…", `The source of ${name} on git is not the one that this computer sent last`, () => publishSource(root, name), "changed"),
    imageTool(trashIcon(), `Take the source of ${name} off git`, () => takeSourceOff(source), "bin"));
}
const sizeText = (size: number) => (size < 1_000_000 ? `${Math.max(1, Math.round(size / 1000))} kB` : `${(size / 1_000_000).toFixed(size < 10_000_000 ? 1 : 0)} MB`);

/** The images under the name of their world. Small groups share a row. */
function byWorld(tiles: { world: string; key: string; element: HTMLElement }[], heading: "h3" | "h4", pages: OtherLibrary["pages"] = [], under: (world: string, web?: string) => Child[] = () => []) {
  const worlds = new Map<string, { world: string; web?: string; elements: HTMLElement[] }>();
  for (const { world, key, element } of tiles) {
    const web = pages.find((p) => key.startsWith(`${p.world}/`))?.web, group = JSON.stringify([world, web]);
    worlds.set(group, { world, ...(web !== undefined && { web }), elements: [...(worlds.get(group)?.elements ?? []), element] });
  }
  return h("div", { className: "library-worlds" }, ...[...worlds.values()].map(({ world, web, elements }) =>
    h("section", { className: "library-world" }, h(heading, { title: world }, web !== undefined ? h("a", { href: web, target: "_blank", rel: "noreferrer", title: `${world}: read its page on GitHub` }, world) : world || "Without a world"), ...under(world, web), h("div", {}, ...elements))));
}
const imageTool = (label: Child, title: string, action: () => Promise<void>, className = "") => h("button", { title, ariaLabel: title, className, onclick: () => void attempt(action) }, label);

/** What goes to git now, by what it is, with what to say. Its button is a spinner meanwhile, also on a page that is drawn again. */
const sending = new Map<string, string>();
const drawSending = (place: HTMLElement) => {
  const said = sending.get(place.dataset.sends!), [button, wait] = [...place.children] as HTMLElement[];
  button!.hidden = said !== undefined;
  wait!.hidden = said === undefined;
  wait!.lastElementChild!.textContent = said ?? "";
};
async function whileSending<T>(what: string, run: () => Promise<T>, said = "Publishing…"): Promise<T> {
  const draw = () => { for (const place of document.querySelectorAll<HTMLElement>("[data-sends]")) if (place.dataset.sends === what) drawSending(place); };
  sending.set(what, said);
  draw();
  try { return await run(); } finally { sending.delete(what); draw(); }
}
/** A button that sends something to git. A second click does nothing while the first one is looked at. */
function sendTool(what: string, label: Child, title: string, action: () => Promise<void>, className = "") {
  let isBusy = false;
  const button = imageTool(label, title, async () => {
    if (isBusy) return;
    isBusy = true;
    try { await action(); } finally { isBusy = false; }
  }, className);
  const place = h("span", { className: "sends" }, button, h("span", { className: "sending", role: "status" }, h("span", { className: "spinner", ariaHidden: "true" }), h("span", {})));
  place.dataset.sends = what;
  drawSending(place);
  return place;
}

/** A field that hides the images without its text, a list of their languages, and buttons that only leave the images with a tag. */
function searchOf(tiles: { words: string; tags: string[]; language: string; isEmpty: boolean; element: HTMLElement }[]) {
  const all = BOT_TAGS.filter((tag) => tiles.some((t) => t.tags.includes(tag)));
  shelfTags = new Set(all.filter((tag) => shelfTags.has(tag)));
  const chips = all.map((tag) => {
    const count = h("small"), button = h("button", { className: tag === FOR_ADULTS ? "apart" : "", onclick: () => { if (!shelfTags.delete(tag)) shelfTags.add(tag); filter(); } }, ...tagText(tag), count);
    return { button, draw: () => {
      const left = tiles.filter((t) => !t.element.hidden && t.tags.includes(tag)).length;
      count.textContent = String(left);
      button.ariaPressed = String(shelfTags.has(tag));
      button.disabled = !left && !shelfTags.has(tag); // it would leave nothing
    } };
  });
  const bots = tiles.filter((t) => !t.isEmpty), spoken = LANGUAGE_CODES.filter((code) => bots.some((t) => t.language === code));
  // Only one language: nothing to choose.
  const languages = spoken.length < 2 ? [] : [...spoken, ...(bots.some((t) => t.language === "none") ? ["none"] : [])];
  if (!languages.includes(shelfLanguage)) shelfLanguage = "";
  const pick = h("select", { id: "library-language", ariaLabel: "Language", onchange: () => { shelfLanguage = pick.value; filter(); } }, new Option("All languages", ""),
    ...languages.map((code) => new Option(`${code === "none" ? "Not specified" : languageLabel(code)}: ${bots.filter((t) => t.language === code).length}`, code)));
  pick.value = shelfLanguage;
  const none = h("p", { className: "hint", hidden: true }, "Nothing matches.");
  const search = h("input", { id: "library-search", type: "search", value: shelfSearch, placeholder: "Find a character, a world, an author or a tag", ariaLabel: "Find a character, a world, an author or a tag" });
  const filter = () => {
    shelfSearch = search.value;
    for (const { words, tags, language, isEmpty, element } of tiles) element.hidden = (shelfLanguage !== "" && (isEmpty || language !== shelfLanguage)) || !words.includes(shelfSearch.trim().toLowerCase()) || [...shelfTags].some((t) => !tags.includes(t));
    none.hidden = !tiles.length || tiles.some((b) => !b.element.hidden);
    for (const { draw } of chips) draw();
  };
  search.oninput = filter;
  filter();
  return { chips: chips.length + languages.length > 0 && h("div", { className: "chips", role: "group", ariaLabel: "Which bots to show" }, languages.length > 0 && pick, ...chips.map((c) => c.button)), search: tiles.length > 8 || shelfSearch ? search : undefined, none };
}

/** Puts the page in place of the one before, where the reader was. */
function showInLibrary(parts: Child[], search: HTMLElement | undefined) {
  const page = $("library"), top = page.scrollTop, wasSearching = document.activeElement?.id === "library-search";
  page.replaceChildren(...parts.filter((c) => c !== false && c !== undefined));
  page.scrollTop = top;
  if (wasSearching) search?.focus();
}

const addLibraryButton = () => shelf!.isHere && h("button", { onclick: () => void attempt(() => addLibrary()) }, "Add a library…");

/** The library of someone else: one downloads from it, and nothing is ever sent there. */
function renderGuest({ known, view, error }: NonNullable<typeof guest>) {
  const { link, name } = known;
  const tiles = (view?.images ?? []).map((image) => {
    const { path, here } = image, get = () => downloadImage(link, view!.id, path, here?.isOld), title = fileTitle(path), mine = here && shelf!.images.find((i) => i.path === here.file);
    // What is here is looked at from here.
    const look = async () => {
      if (mine && !here!.isOld) return lookAtImage(mine);
      if (await choose(image.name, [{ label: here ? "Get the new version" : "Download to my library", value: true }],
        h("div", { className: "found" }, smallPicture(view!.id, image), h("div", {},
          h("p", {}, h("strong", {}, image.world || "No lorebook"), image.world && `, ${countOf(image.cards, "card")}`), image.creator && h("p", {}, `By ${image.creator}`),
          h("p", {}, image.scenario || "No scenario."), image.tags && h("p", { className: "hint" }, `Tags: ${image.tags.join(", ")}`), image.language !== undefined && h("p", { className: "hint" }, `Language: ${languageName(image.language)}`), h("p", { className: "hint" }, `${Math.max(1, Math.round(image.size / 1000))} kB`))),
        h("p", { className: "hint" }, "From your library, you can then import it into a world."))) await get();
    };
    return imageTile(image, { picture: smallPicture(view!.id, image), look },
      !here ? imageTool("↓ Download", `Download ${title} to my library`, get)
        : here.isOld ? imageTool("↑ New version", `${title}: get the new version. The one in your library goes to the trash can`, get, "changed")
        : h("span", { className: "same" }, "✓ In my library"));
  });
  const { search, chips, none } = searchOf(tiles);
  showInLibrary([
    h("div", { className: "library-tools" }, h("h2", {}, view ? `${name}: ${countOf(view.images.length, "image")}` : name), libraryPicker(), search, addLibraryButton(),
      shelf!.isHere && !known.isOfficial && h("button", { onclick: () => void attempt(() => removeLibrary(known)) }, "Remove from the list…")),
    h("p", { className: "hint" }, "The library of someone else. What you download goes to yours, on this computer. ", h("a", { href: link, target: "_blank", rel: "noreferrer" }, "See it on GitHub")),
    error !== undefined ? h("div", { className: "banner" }, h("p", {}, error), h("button", { onclick: () => void attempt(() => loadGuest(known)) }, "Try again")) : !view && h("p", { role: "status" }, "Reading this library…"),
    chips, tiles.length > 0 && byWorld(tiles, "h3", view?.pages, (_, web) => (view?.pages ?? []).filter((p) => p.web === web && p.source !== undefined).map((p) => h("div", { className: "world-page" }, "The whole world", imageTool("↓ Import", `Get your own copy of ${p.name}, with all its files, to change as you like`, () => getOne(link, p.source!))))), none,
    view?.community && communityOf(view.community),
  ], search);
}

/** The libraries of other authors, which the official one knows. Each stays in the repo of its author. */
function communityOf(others: KnownLibrary[]) {
  const { libraries, isHere } = shelf!;
  return h("section", { className: "library-group others" }, h("h3", {}, `Community (${others.length})`),
    h("p", { className: "hint" }, "Libraries that their authors keep in their own repos. They were looked at when they came in this list, and can change since."),
    others.length > 0 && h("ul", { className: "community" }, ...others.map(({ name, link }) => {
      const known = libraries.find((l) => l.link === link);
      return h("li", {}, h("strong", {}, name), " ", h("a", { href: link, target: "_blank", rel: "noreferrer" }, link.replace("https://github.com/", "")), " ",
        (known || isHere) && h("button", { ariaLabel: `Open ${name}`, title: known ? "" : "It also goes in your list of libraries", onclick: () => void attempt(async () => {
          shelfSearch = "";
          shelfTags = new Set();
          shelfLanguage = "";
          if (known) return loadGuest(known);
          guest = { known: await api<KnownLibrary>("libraries/add", { link, name }) };
          await loadLibrary();
        }) }, "Open"));
    })),
    isHere && h("button", { onclick: () => void attempt(proposeLibrary) }, "Propose yours…"));
}

/** For an author who has a library on GitHub already. Nothing is sent from here. */
async function proposeLibrary() {
  const link = h("input", { required: true, spellcheck: false, value: shelfGit?.visibility === "public" ? shelfGit.web ?? "" : "", placeholder: "https://github.com/name/library" }), name = h("input", { required: true, maxLength: 80 });
  let found: { link: string; name: string; rules: string[]; form: string; images: string[] } | undefined;
  await askUntilDone("Propose a library", "Continue", [
    h("p", {}, "You have a public library on GitHub, made with Lore Builder? Propose it for the Community list. Your bots stay in your repo, and you update them there."),
    field("Address of the repo", link), field("Name to show", name),
  ], async () => {
    toast("Reading it…");
    try { found = await api("libraries/propose", { link: link.value, name: name.value }); } finally { toast(""); }
  });
  if (!found) return;
  const { rules, form, images } = found, agreed = h("input", { type: "checkbox", required: true });
  if (!await choose(`Propose ${found.name}`, [{ label: "Continue", value: true }],
    h("p", {}, `${countOf(images.length, "bot")} in it: ${images.slice(0, 12).join(", ")}${images.length > 12 ? "…" : ""}`),
    h("details", { open: true }, h("summary", {}, "The rules, for every bot in it"), messageList(rules)),
    h("label", { className: "checkbox" }, agreed, "My bots follow these rules, and I have the right to share them"))) return;
  await choose(`Propose ${found.name}`, [{ label: "Close", value: undefined }], h("p", {}, "Lore Builder sends nothing by itself. You send the form, with your account on GitHub."),
    h("ol", { className: "share-steps" },
      h("li", {}, h("a", { className: "button", href: form, target: "_blank", rel: "noreferrer" }, "Open the form on GitHub"), h("p", { className: "hint" }, "It is already filled in. Sign in there if it asks, then click Create.")),
      h("li", {}, "The answer comes there, and GitHub tells you by email.")));
}

function renderShelf({ images, others, missing, trashed, repo, isHere, folder, libraries }: LibraryPage) {
  const git = repo ? shelfGit : undefined, away = git?.others.images ?? [], tool = imageTool;
  const mine = images.filter((i) => i.isOurs), added = images.filter((i) => !i.isOurs);
  /** What tells an image from another one of the same bot and world, in the same group. */
  const difference = (image: Stored, group: Stored[]) => {
    const twins = group.filter((i) => i !== image && i.name === image.name && i.world === image.world), { worldFolder, updatedAt } = image;
    return !twins.length ? "" : worldFolder !== undefined && !twins.some((i) => i.worldFolder === worldFolder) ? `World in the folder “${worldFolder}”` : `Updated ${dateAndTime(updatedAt)}`;
  };
  /** The state of a bot covers the source of its world, if it is on git. */
  const sourceOf = (image: Stored) => (image.isOurs && image.bot ? git?.sources.find((s) => s.root === image.bot!.root) : undefined);
  const stateOf = (image: Stored) => {
    const there = git?.images[image.path], source = sourceOf(image);
    return !there ? "new" : !there.isSame || source?.state === "behind" ? "behind" : source?.state === "other" ? "other" : "same";
  };
  const tilesOf = (group: Stored[]) => group.map((image) => {
    const there = git?.images[image.path], name = fileTitle(image.path), source = sourceOf(image), at = stateOf(image);
    const { origin } = image, from = origin && (libraries.find((l) => l.link === origin.link)?.name ?? origin.link.replace("https://github.com/", "")), news = shelfNews[image.path];
    return imageTile(image, { picture: pictureAt(storedUrl(image)), status: `Last updated on ${dateAndTime(image.updatedAt)}`, note: [there && source && "With its world", there && source?.problem, image.hasOther && "Your version", from !== undefined && `From ${from}`, difference(image, group)].filter(Boolean).join(" · "), look: () => lookAtImage(image) },
      news && tool("↑ New version", `${name}: its library has a new version. The one here goes to the trash can`, () => downloadImage(news.link, news.id, news.path, true), "changed"),
      git && (!there ? image.isOurs ? sendTool(`image ${image.path}`, "+ Publish", `${name}: not on git. Publish it`, () => publishImage(image)) : !origin && sendTool(`image ${image.path}`, "Publish…", `${name}: it does not come from your worlds. Publish it anyway`, () => publishImage(image), "quiet")
        : at === "same" ? image.isOurs && image.bot ? sendTool(`image ${image.path}`, "✓ On git", `${name}: on git, and the same. Include the source of its world, or take it off git`, () => publishImage(image), "same")
          : tool("✓ On git", `${name}: on git, and the same. Take it off git`, () => takeOffGit(image, there), "same")
        : at === "other" ? sendTool(`image ${image.path}`, "Compare…", `${name}: the source of its world on git is not the one that this computer sent last`, () => publishImage(image), "changed")
        : sendTool(`image ${image.path}`, "↑ Update", `${name}: the one on git is not up to date. Publish it again`, () => publishImage(image), "changed")),
      image.isOurs && image.bot && tool("Share…", `Propose ${name} for the official library`, () => shareImage(image), git ? "wide" : ""),
      tool(downloadIcon(), `Download ${name}, for SillyTavern or JanitorAI`, () => (image.bot ? exportBot(image.bot.file, image.bot.root) : downloadStored(image)), "end"),
      tool(trashIcon(), `Remove ${name} from the library`, () => removeImage(image)));
  });
  // The page of a world is under its name, with the bots that have no image here. A world with a page is there even without any image.
  const pages = git?.pages ?? [], nameOf = (root: string) => mine.find((i) => i.bot?.root === root)?.world ?? missing.find((m) => m.root === root)?.world ?? pages.find((p) => p.root === root)?.name;
  const worldOfPage = (page: LibraryGit["pages"][number]) => (page.root === undefined ? page.name : nameOf(page.root)!);
  const isShown = (root: string) => mine.some((i) => i.bot?.root === root) || pages.some((p) => p.root === root) || (git?.sources ?? []).some((s) => s.root === root);
  const absent = missing.filter((m) => isShown(m.root)).map((m) => emptyTile(m.world, m.name, "Not in your library", tool("+ Add", `Add ${m.name}, of ${m.world}, to the library`, () => addMissing(m))));
  const empty = (isHere: boolean, shown: { world: string }[]) => [...pages.filter((p) => (p.root !== undefined) === isHere).map(worldOfPage), ...sources.filter((s) => (s.root !== undefined) === isHere).map(worldOfSource)].filter((w, i, all) => all.indexOf(w) === i && !shown.some((t) => t.world === w))
    .map((world) => emptyTile(world, "No image", isHere ? "This world has no bot in your library" : "No bot of it is on git"));
  const sources = git?.sources ?? [];
  const worldOfSource = ({ root, name }: LibrarySource) => (root === undefined ? name : nameOf(root) ?? name);
  const pagesUnder = (isHere: boolean) => (world: string) => [
    ...pages.filter((p) => (p.root !== undefined) === isHere && worldOfPage(p) === world).map((page) => pageLine(page, git!.web)),
    ...sources.filter((s) => (s.root !== undefined) === isHere && worldOfSource(s) === world && !mine.some((i) => i.bot && i.bot.root === s.root)).map((s) => sourceLine(s, git!.web)),
  ];
  const ours = [...tilesOf(mine), ...absent], awayTiles = away.map((image) => imageTile(image, { picture: pictureAt(remoteUrl(git!.others.id, image)), isAway: true, status: image.publishedAt === undefined ? "" : `Published on ${dateAndTime(image.publishedAt)}`, look: () => lookInside(remoteUrl(git!.others.id, image)) },
      tool("↓ Copy here", `${image.path}: only on git. Copy it to this computer`, () => copyHere([image])),
      tool(trashIcon(), `Take ${image.path} off git`, () => takeOffGit(image, image))));
  const groups = [
    { title: "Your bots", hint: "Made from your worlds. Each one follows its bot and its world. Click one to open or export its bot.", tiles: [...ours, ...empty(true, ours)], under: pagesUnder(true) },
    { title: "From others", hint: "Downloaded, or added by hand. Click one to import it into a world.", tiles: tilesOf(added) },
    { title: "Only on git", hint: "In your repo, and not on this computer.", under: pagesUnder(false), tiles: [...awayTiles, ...empty(false, awayTiles)] },
  ].filter((g) => g.tiles.length), tiles = groups.flatMap((g) => g.tiles);
  const { search, chips, none } = searchOf(tiles);
  const fresh = images.filter((i) => git && i.isOurs && !git.images[i.path]).length, changed = images.filter((i) => ["behind", "other"].includes(stateOf(i))).length;
  const parts: Child[] = [
    h("div", { className: "library-tools" }, h("h2", {}, `My library: ${countOf(images.length, "image")}`), libraryPicker(),
      search, addLibraryButton(),
      isHere && h("button", { onclick: () => void attempt(() => api("tool/folder", { of: "library" })) }, "Open the folder"),
      trashed > 0 && h("button", { onclick: openTrashFromShelf }, `Trash can (${trashed})`)),
    h("p", {}, "Your finished bots, ready to play or share."),
    h("p", { className: "hint" }, "Each image holds a character, often with its whole world. They stay on this computer. Drop here the PNG that someone sent you, or put it in the folder."),
    ...(!isHere || !repo ? [] // git is an extra: without it, nothing here speaks of it
      : shelfError ? [h("div", { className: "banner" }, h("p", {}, `Your images are here, but the repo cannot be read. ${shelfError}`), h("button", { onclick: () => void attempt(loadLibrary) }, "Try again"), h("button", { onclick: () => void attempt(() => openSettings("Git")) }, "Settings"))]
      : !git ? [h("p", { role: "status" }, "Looking at what is on git…")]
      : [h("p", {}, h("strong", {}, visibilityLabel(git.visibility)), ` · ${git.repo} `, git.web !== undefined && h("a", { href: git.web, target: "_blank", rel: "noreferrer" }, "Open"),
        ` · ${[fresh && `${fresh} not on git`, changed && `${changed} changed since`, away.length && `${away.length} only on git`].filter(Boolean).join(", ") || "all of them are there"}`),
      ...(git.moves.length ? [h("div", { className: "banner" }, h("p", {}, "Your repo still has a folder for each bot. Now, each world has one, with all its bots, so that people find the right file."), h("button", { onclick: () => void attempt(async () => { await putInOrder(git); }) }, "See what moves…"))] : []),
      ...(git.isBehind ? [h("div", { className: "banner" }, h("p", {}, "The page of the repo and its list of images are not up to date."), h("button", { onclick: () => void attempt(updateList) }, "Update them"))] : []),
      ...(away.length > 1 ? [h("div", {}, h("button", { onclick: () => void attempt(() => copyHere(away)) }, `Copy the ${away.length} that are only on git here`))] : [])]),
    chips,
    missingLine(missing.filter((m) => !isShown(m.root))),
    ...groups.map((g) => h("section", { className: "library-group" }, h("h3", {}, `${g.title} (${g.tiles.filter((t) => !t.isEmpty).length})`), h("p", { className: "hint" }, g.hint), byWorld(g.tiles, "h4", [], g.under))),
    !tiles.length && h("p", { className: "empty" }, "No image yet. A bot goes here when you save it."),
    none,
    others.length > 0 && h("details", {}, h("summary", {}, `${countOf(others.length, "other image")} in the folder, without a character that can be read`), messageList(others)),
    h("div", { className: "path" }, folder),
  ];
  showInLibrary(parts, search);
}

const pictureAt = (src: string) => h("img", { src, alt: "", loading: "lazy" });

/** Each world has a folder in the repo. Shows what is elsewhere, and moves it. False if someone did not want to: nothing else can be sent before. */
async function putInOrder(git?: LibraryGit): Promise<boolean> {
  if (!git) {
    toast("Looking at what is on git…");
    try { git = await api<LibraryGit>("library/git", {}); } finally { toast(""); }
  }
  const { moves, movesId, signer, visibility, repo } = git, title = "Give each world its own folder";
  if (!moves.length) return true;
  const bots = moves.filter((m) => /\.png$/i.test(m.to) && /\/bots\/[^/]+$/.test(m.to));
  if (!await choose(title, [{ label: "Move them", value: true }],
    h("p", {}, h("strong", {}, visibilityLabel(visibility)), ` · ${repo}`),
    h("p", {}, "In your repo, each world now has one folder: its bots are in “bots”, the pictures of its page in “images”, and its README shows them all. Before, each bot had a folder at the root."),
    h("p", {}, `${countOf(moves.length, "file")} will move${bots.length ? `, with ${countOf(bots.length, "bot")} among them` : ""}:`),
    h("div", { className: "report moves" }, messageList(moves.map((m) => `${m.from} → ${m.to}`))),
    h("p", { className: "hint" }, "Nothing is lost: what you added or changed yourself is kept, and the move is a single change in the repo. Your files on this computer stay as they are. A link that you gave to one of these files no longer works."))) return false;
  if (!await signed(title, signer, async () => { toast("Moving them…"); await api("library/arrange", { id: movesId }); return true; })) return false;
  if (libraryOpen) await loadLibrary();
  toast("Each world has its own folder in the repo");
  return true;
}

/** After an earlier version of the tool published, which knows nothing of the list. */
async function updateList() {
  const done = await signed("Update the page of the repo", shelfGit!.signer, async () => { toast("Updating it…"); await api("library/refresh", {}); return true; });
  if (done) await loadLibrary();
}

const visibilityLabel = (visibility: LibraryPlan["visibility"]) => visibility === "public" ? "🌍 Public" : visibility === "private" ? "🔒 Private" : "❔ Public or private: check it on its site";

/** Like a file dropped on the page. */
async function lookInside(url: string, copies?: BotAt[]) {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json()).error);
  await importCharacter(await res.blob(), copies);
}

async function addToLibrary(files: File[]) {
  let added = 0, name = "";
  try {
    for (const file of files) {
      if (file.size > MAX_FILE) throw new Error(`${file.name} is too large, the limit is 14 MB.`);
      const done = await api<{ file: string; isNew: boolean }>("library/add", { name: file.name, data: await base64Of(file) });
      name = fileTitle(done.file);
      if (done.isNew) added++;
    }
  } finally { await loadLibrary(); }
  toast(added === 1 ? "The image was added to your library" : added ? `${added} images were added to your library` : files.length === 1 ? `Already there, as ${name}` : "They are already there");
}

async function copyHere(images: Remote[]) {
  const { id } = shelfGit!.others;
  try { for (const { path } of images) await api("library/copy", { id, path }); }
  finally { await loadLibrary(); }
  toast(images.length === 1 ? `${fileTitle(images[0]!.path)} is on this computer too` : `${images.length} images are on this computer too`);
}

/** Puts the image of a bot, with its world inside, in the library. Nothing is sent. */
async function putInLibrary(root: string, bot: string, withOff = false) {
  const { file } = await api<{ file: string }>("library/save", { file: bot, withOff }, undefined, root);
  await loadLibrary();
  return fileTitle(file);
}

/** The image of a bot of this computer leads to it. The one of someone else can be imported. */
async function lookAtImage(image: Stored) {
  const { bot } = image;
  if (!bot) return lookInside(storedUrl(image), image.copies);
  const { off, isWithOff } = await api<BotExportOptions>("bot/export/options", { file: bot.file }, undefined, bot.root);
  const withOff = h("input", { type: "checkbox", checked: isWithOff });
  withOff.onchange = () => void attempt(async () => {
    try { toast(`${await putInLibrary(bot.root, bot.file, withOff.checked)} is up to date, ${withOff.checked ? "with" : "without"} them`); }
    catch (e) { withOff.checked = !withOff.checked; throw e; }
  });
  const how = await choose<"open" | "export" | "import">(image.name, [{ label: "Open the bot", value: "open" }, { label: "Export bot…", value: "export" }],
    h("div", { className: "found" }, pictureAt(storedUrl(image)), h("div", {},
      h("p", {}, h("strong", {}, image.world || "No lorebook"), image.world && `, ${countOf(image.cards, "card")}`),
      h("p", {}, image.scenario || "No scenario."), image.tags && h("p", { className: "hint" }, `Tags: ${image.tags.join(", ")}`), image.language !== undefined && h("p", { className: "hint" }, `Language: ${languageName(image.language)}`),
      h("p", { className: "hint" }, `Your bot. This image follows it. Last updated on ${dateAndTime(image.updatedAt)}.`))),
    h("details", { open: isWithOff }, h("summary", {}, "More options"),
      (off > 0 || isWithOff) && h("label", { className: "checkbox" }, withOff, `Keep the drafts and the cards that are off in this image (${off})`),
      h("p", { className: "hint" }, "The bot is already on this computer. To have it twice, or in another world:"),
      h("button", { type: "button", onclick: () => { dismiss(); void attempt(() => lookInside(storedUrl(shelf?.images.find((i) => i.path === image.path) ?? image))); } }, "Import a copy…")));
  if (how === "export") return exportBot(bot.file, bot.root);
  if (how === "open") await openBotOf(bot);
}

/** Opens a bot from the library, in its world. */
async function openBotOf({ root, file }: BotAt) {
  if (!worldOpen() || state.root !== root) return location.assign(`./?world=${encodeURIComponent(root)}&bot=${encodeURIComponent(file)}`);
  closeLibrary();
  await refresh();
  selectBot(file);
}

/** The bots that are not in the library, each with a button that puts it there. */
const addMissing = async ({ root, bot }: Pick<LibraryPage["missing"][number], "root" | "bot">) => toast(`${await putInLibrary(root, bot)} is in your library`);
/** For the worlds that the library does not show. */
function missingLine(missing: LibraryPage["missing"]): Child {
  if (!missing.length) return undefined;
  const rows = missing.map(({ root, world, bot, name }) => h("span", { className: "missing" }, `${name}, of ${world}`,
    h("button", { ariaLabel: `Add ${name}, of ${world}, to the library`, onclick: () => void attempt(() => addMissing({ root, bot })) }, "Add")));
  return missing.length < 4 ? h("p", { className: "hint" }, "Not in your library: ", ...rows)
    : h("details", {}, h("summary", { className: "hint" }, `${missing.length} of your bots are not in your library`), h("p", { className: "hint" }, ...rows));
}

const historyNote = (visibility: LibraryPlan["visibility"]) => h("p", { className: "hint" }, `The repo keeps it in its history${visibility === "private" ? "" : ", where others can still find it"}.`);

/** Runs a change of the repo, after the name and email of who signs it if git does not know them. Undefined if the user cancels. */
async function signed<T>(title: string, signer: Signer | undefined, run: () => Promise<T>): Promise<T | undefined> {
  let message = "", isSigning = !signer;
  for (;;) {
    if (isSigning) {
      const fields = signerFields(signer ?? { name: "", email: "" });
      if (!await ask(title, "Sign with these", h("p", {}, "Who signs the changes? The readers of the repo see it."), message !== "" && h("p", { className: "form-error", role: "alert" }, message), ...fields.content)) return undefined;
      try { await api("tool/git", fields.values()); } catch (e) { message = (e as Error).message; continue; }
    }
    try { return await run(); }
    catch (e) {
      if (!(e instanceof ApiError && e.reason === "email")) throw e;
      message = e.message;
      isSigning = true;
    } finally { toast(""); }
  }
}

/** The image that a repo has under this id, after its files moved. */
const onGitNow = (id: string) => [...Object.values(shelfGit?.images ?? {}), ...(shelfGit?.others.images ?? [])].find((i) => i.id === id);

/** It is no longer shown there, before git is read again. */
function forgetOnGit(path: string) {
  if (!shelfGit) return;
  shelfGit.others.images = shelfGit.others.images.filter((i) => i.path !== path);
  for (const [file, there] of Object.entries(shelfGit.images)) if (there.path === path) delete shelfGit.images[file];
}

async function takeOffGit(image: LibraryImage, { path, id }: { path: string; id: string }): Promise<void> {
  if (shelfGit!.moves.length) {
    const file = shelf!.images.find((i) => i === image)?.path;
    if (!await putInOrder(shelfGit)) return;
    const there = onGitNow(id), now = file === undefined ? there as LibraryImage | undefined : shelf!.images.find((i) => i.path === file);
    return there && now ? takeOffGit(now, there) : undefined;
  }
  const { visibility, signer } = shelfGit!, title = `Take off git: ${fileTitle(path)}`, isHere = shelf!.images.some((i) => i === image);
  if (!await choose(title, [{ label: "Take off git", value: true, className: "remove" }],
    h("p", {}, isHere ? "The image leaves the repo. It stays in your library, on this computer." : "The image leaves the repo. It is not on this computer: copy it here first if you want to keep it."),
    historyNote(visibility))) return;
  const done = await signed(title, signer, async () => { toast("Taking it off git…"); await api("library/take-off", { path, id }); return true; });
  if (!done) return;
  forgetOnGit(path);
  await loadLibrary();
  toast(`${fileTitle(path)} is no longer on git`);
}

async function takePageOff({ folder, name, id, root }: LibraryGit["pages"][number]): Promise<void> {
  if (shelfGit!.moves.length) {
    const page = await putInOrder(shelfGit) && shelfGit?.pages.find((p) => p.name === name && p.root === root);
    return page ? takePageOff(page) : undefined;
  }
  const { visibility, signer } = shelfGit!, title = `Take off git: the page of ${name}`;
  if (!await choose(title, [{ label: "Take off git", value: true, className: "remove" }],
    h("p", {}, "The page leaves the repo, with its pictures. The world and its choices for the page stay as they are."), historyNote(visibility))) return;
  if (!await signed(title, signer, async () => { toast("Taking it off git…"); await api("library/page/take-off", { folder, id }); return true; })) return;
  await loadLibrary();
  toast(`The page of ${name} is no longer on git`);
}

async function takeSourceOff({ folder, name, id, root }: LibrarySource): Promise<void> {
  if (shelfGit!.moves.length) {
    const source = await putInOrder(shelfGit) && shelfGit?.sources.find((s) => s.name === name && s.root === root);
    return source ? takeSourceOff(source) : undefined;
  }
  const { visibility, signer } = shelfGit!, title = `Take off git: the source of ${name}`;
  if (!await choose(title, [{ label: "Take off git", value: true, className: "remove" }],
    h("p", {}, root === undefined ? "All the files of this world leave the repo. It is not on this computer: import it first if you want to keep it." : "All the files of this world leave the repo. The world stays as it is on this computer."),
    h("p", {}, "Its bots and its page stay on git."), historyNote(visibility))) return;
  if (!await signed(title, signer, async () => { toast("Taking it off git…"); await api("library/source/take-off", { folder, id }); return true; })) return;
  await loadLibrary();
  toast(`The source of ${name} is no longer on git`);
}

/** Makes a world on this computer from its source on git. */
async function importSource({ folder, name, files, size, root }: LibrarySource) {
  if (!await choose(`Import world: ${name}`, [{ label: "Import", value: true }],
    h("p", {}, `You get the whole world, with its bots and its images: ${countOf(files, "file")}, ${sizeText(size)}.`),
    root !== undefined && h("p", {}, "It goes to a new folder. The one that is here stays as it is."))) return;
  toast("Getting the whole world…");
  let got: Got;
  try { got = await api<Got>("library/source/get", { folder }); } finally { toast(""); }
  if ("root" in got) openInPage(got.root);
}

/** A choice for the windows that publish a bot or a page: the source of the world goes along. Ticked once it is on git. */
function sourceTick(root: string | undefined) {
  const there = shelfGit?.sources.find((s) => s.root === root);
  if (root === undefined || !shelfGit) return undefined;
  const box = h("input", { type: "checkbox", checked: there !== undefined && there.state !== "other" });
  return { box, line: h("label", { className: "checkbox" }, box, "Include the world’s source: all its files, for a full import") };
}

/** What the source of a world shows to others, and what can stay out of it. */
function sourceDetails({ files, size, changes, isOther, draftCount, notesCount, drafts, notes, toDrafts }: SourcePart, visibility: LibraryPlan["visibility"], root: string, change: (next: SourceOptions) => void): Child[] {
  const reader = visibility === "public" ? "Anyone" : "If this repo is public, anyone";
  const tick = (label: string, checked: boolean, next: (on: boolean) => SourceOptions) => {
    const box = h("input", { type: "checkbox", checked });
    box.onchange = () => change(next(box.checked));
    return h("label", { className: "checkbox" }, box, label);
  };
  return [
    visibility !== "private" && h("p", { className: "banner" }, `${reader} can read all the files of the world, secrets included. They stay in the history of the repo, even if you take them off later. Without the source, people still get your bots, to play.`),
    isOther && h("p", { className: "banner" }, "The source on git is not the one that this computer sent or got last. Another computer may have sent it. If you replace it, its changes only stay in the history of the repo. To keep both, import it first: it goes to a new folder."),
    (draftCount > 0 || notesCount > 0) && h("div", { className: "row" },
      draftCount > 0 && tick(`With the drafts (${draftCount})`, drafts, (on) => ({ drafts: on })),
      notesCount > 0 && tick(`With the private notes (${notesCount})`, notes, (on) => ({ notes: on }))),
    toDrafts.length > 0 && h("div", { className: "banner" }, h("p", {}, "These cards have a link to a draft. The draft does not go there, but the words of the link and the name of its file do. To keep them for you, tick “Only for me” on the link:"), messageList(toDrafts)),
    size > 1_000_000_000 && h("p", { className: "hint" }, "This is a lot for a repo: GitHub advises to stay under 1 GB."),
    changes.length > 0 && h("details", { open: changes.length <= 12 }, h("summary", {}, `Files of the source that change: ${changes.length}. In all: ${files}, ${sizeText(size)}`), h("ul", {}, ...changes.map((c) => h("li", { title: c.path }, root === worldRoot ? fileLabel(c.path) : c.path, " ", h("span", { className: "mark" }, CHANGE_LABELS[c.kind]))))),
    changes.length > 0 && h("p", { className: "hint" }, "It only goes one way: a change made on git does not come back here by itself. The trash can, the backups, the earlier versions and the exports are not sent."),
  ];
}

/** Shows what goes out, then sends all the files of a world to the repo of the library. `isAlong`: only asks if there is something to choose. */
async function publishSource(root: string, name: string, isAlong = false, known?: LibrarySource) {
  const title = `Publish source: ${name}`;
  let message = "", options: SourceOptions = {};
  if (!await putInOrder(libraryOpen ? shelfGit : undefined)) return;
  for (;;) {
    toast("Looking at what goes out…");
    let plan: SourcePlan;
    try { plan = await api("library/source/plan", { root, options }); } finally { toast(""); }
    const { visibility, repo, web, folder, was, kind, files, size, signer, isOther } = plan, isDone = kind === "same" && was === undefined;
    if (isAlong && isDone) return;
    let again = false;
    const there = known ?? shelfGit?.sources.find((s) => s.root === root);
    const answer = isAlong && plan.isUsual && !isOther && message === "" ? true : await choose<boolean | "get">(title, isDone ? [{ label: "Close", value: false }]
      : [{ label: isOther ? "Replace it" : "Publish", value: true, ...(isOther && { className: "remove" }) }, ...(isOther && there ? [{ label: "Import the one on git…", value: "get" as const }] : [])],
      message !== "" && h("p", { className: "form-error", role: "alert" }, message),
      h("p", {}, h("strong", {}, visibilityLabel(visibility)), ` · ${repo} `, web !== undefined && h("a", { href: web, target: "_blank", rel: "noreferrer" }, "Open")),
      h("p", {}, "All the files of the world: its cards, its images, its bots and its page. With them, you or someone else can have the whole world back in Lore Builder."),
      h("p", {}, isDone ? "It is already on git, as it is now: " : "On git afterwards: ", h("strong", {}, `${countOf(files, "file")}, ${sizeText(size)}`), `, in ${folder}/source`),
      was !== undefined && h("p", {}, `The folder of the world was ${was}. It gets its new name, with everything in it.`),
      ...sourceDetails(plan, visibility, root, (next) => { options = { ...options, ...next }; again = true; dismiss(); }),
      !isDone && signer !== undefined && h("p", {}, "Signed ", h("strong", {}, `${signer.name} <${signer.email}>`)));
    if (again) continue;
    if (answer === "get") return importSource(there!);
    if (!answer) return;
    try {
      return await whileSending(`source ${root}`, async () => {
        const done = await signed(title, signer, async () => { toast(size > 20_000_000 ? "Publishing… With many images, it can take a few minutes." : "Publishing…"); await api("library/source/publish", { root, options, id: plan.id }); return true; });
        if (!done) return;
        if (libraryOpen) await loadLibrary();
        if (worldsOpen) await loadWorlds(true);
        return toast(`The source of ${name} is on git`);
      });
    } catch (e) { message = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message; }
  }
}

/** Shows what goes out, then sends the page of a world to the repo of the library. */
async function publishPage(root: string, name: string) {
  const title = `Publish page: ${name}`;
  let message = "";
  if (!await putInOrder(libraryOpen ? shelfGit : undefined)) return;
  const source = libraryOpen ? sourceTick(root) : undefined;
  for (;;) {
    toast("Looking at what goes out…");
    let plan: PagePlan;
    try { plan = await api("library/page/plan", { root }); } finally { toast(""); }
    const { visibility, repo, web, folder, was, kind, changes, readme, gallery, images, signer } = plan, isDone = kind === "same" && was === undefined;
    const answer = await choose(title, isDone ? [{ label: "Close", value: false }] : [{ label: "Publish", value: true }],
      message !== "" && h("p", { className: "form-error", role: "alert" }, message),
      h("p", {}, h("strong", {}, visibilityLabel(visibility)), ` · ${repo} `, web !== undefined && h("a", { href: web, target: "_blank", rel: "noreferrer" }, "Open")),
      h("p", {}, isDone ? "It is already on git, as it is now." : kind === "added" ? "Its folder there, new: " : "Its folder there: ", !isDone && h("strong", {}, folder)),
      was !== undefined && h("p", {}, `It leaves ${was}, with everything in it.`),
      changes.length > 0 && messageList(changes.map((c) => `${c.path} (${c.kind})`)),
      readme === "theirs" && h("p", { className: "banner" }, "You wrote or changed the README.md of this folder. It stays as it is, so the page does not change there. Remove it from the repo to have the automatic one back."),
      images > 0 ? h("p", { className: "banner" }, `The page only shows what you chose, but this repo also has ${countOf(images, "image")} of this world. ${images === 1 ? "It holds" : "They hold"} its cards: ${visibility === "private" ? "whoever has access" : visibility === "public" ? "anyone" : "if the repo is public, anyone"} can read them there, secrets included.`)
        : h("p", { className: "hint" }, "Only the page and its pictures go out, not the cards."),
      !isDone && visibility !== "private" && h("p", { className: "hint" }, "The page stays in the history of the repo, even if you take it off later."),
      !isDone && h("p", { className: "hint" }, gallery === "ours" ? "In the gallery of the repo, the name of the world will lead to this page." : "The repo has a README.md that you wrote or changed at its root. It stays as it is, so add a link to the page there yourself."),
      !isDone && source?.line,
      !isDone && signer !== undefined && h("p", {}, "Signed ", h("strong", {}, `${signer.name} <${signer.email}>`)));
    if (!answer) return;
    try {
      return await whileSending(`page ${root}`, async () => {
        const done = await signed(title, signer, async () => { toast("Publishing…"); await api("library/page/publish", { root, id: plan.id }); return true; });
        if (!done) return;
        if (source?.box.checked) await publishSource(root, name, true);
        if (libraryOpen) await loadLibrary();
        return toast(`The page of ${name} is on git`);
      });
    } catch (e) { message = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message; }
  }
}

async function removeImage(image: Stored): Promise<void> {
  const there = shelfGit?.images[image.path], name = fileTitle(image.path), title = `Remove image: ${name}`, alsoGit = h("input", { type: "checkbox" });
  if (!await choose(title, [{ label: "Remove", value: true, className: "remove" }],
    h("p", {}, "It goes to the trash can, where you can restore it. Your worlds do not change."),
    there && h("label", { className: "checkbox" }, alsoGit, "Also take it off git"), there && historyNote(shelfGit!.visibility),
    Boolean(shelf!.repo) && !shelfGit && h("p", { className: "hint" }, "What is on git is not known now, so it does not change there."))) return;
  if (there && alsoGit.checked) {
    if (shelfGit!.moves.length) {
      const now = await putInOrder(shelfGit) && shelf!.images.find((i) => i.path === image.path);
      return now ? removeImage(now) : undefined; // asked again, now that it is at its place
    }
    const done = await signed(title, shelfGit!.signer, async () => { toast("Taking it off git…"); await api("library/take-off", there); return true; });
    if (!done) return;
    forgetOnGit(there.path);
  }
  await api("library/remove", { file: image.path });
  await loadLibrary();
  toast(`${name} is in the trash can${there && alsoGit.checked ? ", and no longer on git" : ""}`);
}

/** Shows what goes out and the rules, then saves the image and leads to the form of GitHub. Nothing is sent from here. */
async function shareImage(image: Stored) {
  const { inside, size, tags, language, missing, rules, form, limit } = await api<Share & { limit: number }>("library/share", { file: image.path }), isTooLarge = size > limit, title = `Share ${image.name}`;
  const agreed = h("input", { type: "checkbox", required: true });
  if (!await choose(title, [isTooLarge ? { label: "Close", value: false } : { label: "Continue", value: true }],
    h("p", {}, "Propose this bot for the official library, where everyone can find it. Each proposal is read by a person before it is added, so it can take some time."),
    h("div", { className: "found" }, h("img", { src: storedUrl(image), alt: `Image of ${image.name}` }), h("div", {},
      h("p", {}, h("strong", {}, image.name), inside.world !== undefined && `, of the world ${inside.world}, with ${countOf(inside.cards.length, "card")}`),
      h("p", { className: "hint" }, [tags.length ? `Tags: ${tags.join(", ")}` : "", language !== undefined ? `Language: ${language}` : ""].filter(Boolean).join(" · ")),
      inside.cards.length > 0 && h("details", {}, h("summary", {}, "See the cards"), messageList(inside.cards.map((c) => c.name + (c.isOff ? " (draft or off)" : "")))),
      inside.persona !== "" && h("details", {}, h("summary", {}, "The recommended persona is inside too"), h("pre", {}, inside.persona)))),
    isTooLarge && h("p", { className: "form-error", role: "alert" }, `GitHub only takes an image of up to ${limit / 1_000_000} MB, and this one has ${(size / 1_000_000).toFixed(1)} MB. Give the bot a smaller picture first.`),
    !isTooLarge && missing.length > 0 && h("div", {}, h("p", {}, "You may want to complete this first:"), messageList(missing)),
    !isTooLarge && h("p", { className: "banner" }, "Everyone can take this image and read everything inside. Once it is sent, others may keep a copy, even if you ask to remove it."),
    !isTooLarge && h("details", { open: true }, h("summary", {}, "The rules of the official library"), messageList(rules)),
    !isTooLarge && h("label", { className: "checkbox" }, agreed, "This bot follows these rules, and I have the right to share it"))) return;
  const save = h("button", { type: "button", onclick: () => void attempt(async () => {
    const res = await fetch(storedUrl(image));
    if (!res.ok) throw new Error((await res.json()).error);
    downloadFile(`${fileTitle(image.path)}.png`, new Uint8Array(await res.arrayBuffer()), "image/png");
    saved.textContent = `Saved as ${fileTitle(image.path)}.png, where your browser puts its downloads.`;
  }) }, "Save the image"), saved = h("small", { role: "status" });
  await choose(title, [{ label: "Close", value: undefined }], h("p", {}, "Lore Builder sends nothing by itself. You send the form, with your account on GitHub, which is free."),
    h("ol", { className: "share-steps" },
      h("li", {}, save, " ", saved),
      h("li", {}, h("a", { className: "button", href: form, target: "_blank", rel: "noreferrer" }, "Open the form on GitHub"), h("p", { className: "hint" }, "It is already filled in. Sign in there if it asks.")),
      h("li", {}, "Drop the image at the top of the form, wait until it becomes a link, and click Create."),
      h("li", {}, "The answer comes there, and GitHub tells you by email.")));
}

/** Shows what goes out, then sends an image of the library to its repo. */
async function publishImage(image: Stored) {
  const title = `Publish image: ${fileTitle(image.path)}`, { path: file } = image;
  let message = "", isSigning = false;
  if (!await putInOrder(shelfGit)) return;
  // The source belongs to the world: once it is on git, each of its bots takes it along.
  const root = image.isOurs ? image.bot?.root : undefined, there = shelfGit?.images[file], source = root === undefined ? undefined : shelfGit?.sources.find((s) => s.root === root);
  let isIncluded = source !== undefined && source.problem === undefined && (source.state !== "other" || there?.isSame === true), isLeftOut = false, options: SourceOptions = {};
  for (;;) {
    toast("Looking at what goes out…");
    let plan: LibraryPlan & { inside: CharacterView };
    try { plan = await api("library/plan", { file, ...(isIncluded && { source: options }) }); }
    catch (e) {
      if (!isIncluded) throw e;
      isIncluded = false; // the bot can still go alone
      message = `The source of the world cannot go along. ${(e as Error).message}`;
      continue;
    } finally { toast(""); }
    const { visibility, kind, path, was, folderWas, signer, inside, web, repo, size } = plan;
    let again = false;
    const reload = () => { again = true; dismiss(); };
    const fields = signerFields(signer ?? { name: "", email: "" }), why = h("p", { className: "form-error", role: "alert" });
    const saveSigner = () => void (async () => {
      try { await api("tool/git", fields.values()); } catch (e) { why.textContent = (e as Error).message; return; }
      isSigning = false;
      message = "";
      reload();
    })();
    const isBotDone = kind === "same" && !was, isDone = isBotDone && (!plan.source || plan.source.kind === "same"), canSend = !isDone && !(isSigning || !signer);
    const include = h("input", { type: "checkbox", checked: isIncluded });
    include.onchange = () => { isIncluded = include.checked; isLeftOut = source !== undefined && !isIncluded; message = ""; reload(); };
    const answer = await choose<boolean | "off" | "source off" | "get">(title, [
      canSend ? { label: plan.source?.isOther ? "Replace it" : "Publish", value: true, ...(plan.source?.isOther && { className: "remove" }) }
        : isDone && isLeftOut ? { label: "Take the source off git…", value: "source off" as const, className: "remove" } : { label: "Close", value: false },
      ...(plan.source?.isOther && source ? [{ label: "Import the one on git…", value: "get" as const }] : []),
      ...(there ? [{ label: source ? "Take the bot off git…" : "Take off git…", value: "off" as const }] : [])],
      message !== "" && h("p", { className: "form-error", role: "alert" }, message),
      h("p", {}, h("strong", {}, visibilityLabel(visibility)), ` · ${repo} `, web !== undefined && h("a", { href: web, target: "_blank", rel: "noreferrer" }, "Open")),
      visibility !== "private" && h("p", { className: "banner" }, `${visibility === "public" ? "Anyone" : "If this repo is public, anyone"} can take this image and read everything inside. It stays in the history of the repo, even if you remove it later. Only publish an image that you have the right to share.`),
      !image.isOurs && h("p", { className: "banner" }, "This file does not come from one of your worlds on this computer. If it comes from someone else, ask them before you publish it."),
      h("div", { className: "found" }, h("img", { src: storedUrl(image), alt: `Image of ${image.name}` }), h("div", {},
        h("p", {}, h("strong", {}, path)),
        h("p", {}, isBotDone ? "The bot is already on git, as it is now." : kind === "added" ? "New on git." : kind === "same" ? "The same image, in a new place." : "Replaces the version that is on git."),
        folderWas !== undefined ? h("p", {}, `The folder of its world was ${folderWas}. It gets its new name, with everything in it.`) : was !== undefined && h("p", {}, `It leaves ${was}.`),
        h("p", { className: "hint" }, `${Math.max(1, Math.round(size / 1000))} kB`))),
      root !== undefined && h("fieldset", { className: "with-source" }, h("legend", {}, h("label", { className: "checkbox" }, include, "Include the world’s source")),
        h("p", { className: "hint" }, `The image is there to play. The source is ${image.world}, with all its files: with it, you or someone else can open the whole world in Lore Builder.${isIncluded ? " All the bots of this world share this choice." : ""}`),
        ...(plan.source ? [plan.source.kind === "same" && h("p", {}, "It is already on git, as it is now."), ...sourceDetails(plan.source, visibility, root, (next) => { options = { ...options, ...next }; reload(); })] : []),
        isLeftOut && h("p", {}, "It is on git now. If you leave it out, you can then take it off git.")),
      h("p", {}, inside.world !== undefined ? `Inside: the bot, and the world ${inside.world} with ${countOf(inside.cards.length, "card")}.`
        : inside.cards.length ? `Inside: the character, and a lorebook of ${countOf(inside.cards.length, "card")}.` : "Inside: the character, without a lorebook."),
      inside.cards.length > 0 && h("details", {}, h("summary", {}, "See the cards"), messageList(inside.cards.map((c) => c.name + (c.isOff ? " (draft or off)" : "")))),
      inside.persona !== "" && h("details", { open: true }, h("summary", {}, "The recommended persona is inside too"), h("pre", {}, inside.persona)),
      inside.notes !== "" && h("details", {}, h("summary", {}, "Creator’s notes"), h("pre", {}, inside.notes)),
      !isDone && h("p", { className: "hint" }, plan.gallery === "ours" ? "README.md, at the root of the repo, shows all its images. The folder of each world has one too. They follow by themselves."
        : "The repo has a README.md that you wrote or changed there. It stays as it is, so it does not show the new images."),
      !isDone && (canSend
        ? h("p", {}, "Signed ", h("strong", {}, `${signer!.name} <${signer!.email}>`), " ", h("button", { type: "button", onclick: () => { isSigning = true; reload(); } }, "Change…"))
        : h("fieldset", {}, h("legend", {}, "Who signs the changes"), why, ...fields.content, h("button", { type: "button", onclick: saveSigner }, "Sign with these"))));
    if (again) continue;
    if (answer === "off") return takeOffGit(image, there!);
    if (answer === "source off") return takeSourceOff(source!);
    if (answer === "get") return importSource(source!);
    if (!answer) return isDone ? loadLibrary() : undefined;
    toast((plan.source?.size ?? 0) > 20_000_000 ? "Publishing… With many images, it can take a few minutes." : "Publishing…");
    try {
      return await whileSending(`image ${file}`, async () => {
        await api("library/publish", { file, id: plan.id, ...(isIncluded && { source: options }) });
        await loadLibrary();
        const left = isLeftOut && shelfGit?.sources.find((s) => s.root === root);
        if (left) return takeSourceOff(left);
        return toast(`${fileTitle(path)} is on git`);
      });
    } catch (e) {
      toast("");
      message = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message;
      isSigning = e instanceof ApiError && e.reason === "email";
    }
  }
}

const base64Of = (file: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result).split(",")[1] ?? "");
  reader.onerror = () => fail(new Error("This file cannot be read."));
  reader.readAsDataURL(file);
});

/** The most that can be sent to the server, once written in base64. */
const MAX_FILE = 14_000_000;

/** Asks the browser for the file of a character, or of a lorebook. */
function pickCharacter() {
  const input = h("input", { type: "file", accept: ".png,.json,.charx,image/png,application/json", hidden: true });
  input.onchange = () => void attempt(async () => { const file = input.files?.[0]; input.value = ""; if (file) await importCharacter(file); });
  return input;
}

async function importImage() {
  const input = pickCharacter();
  await ask("Import from an image", "Close",
    h("p", {}, "Choose the PNG of a character: one that Lore Builder or SillyTavern exported, or that you got from someone. A .charx file works too, and so does a lorebook of SillyTavern (World Info, a JSON file). Nothing is added before you see what is inside."),
    h("p", { className: "hint" }, "You can also drop the file anywhere on this page. It must be the original file: many sites and chat apps remove what is hidden in an image."),
    input, h("div", {}, h("button", { type: "button", onclick: () => input.click() }, "Choose a file…")));
}

/** Shows what is inside a World Info file of SillyTavern, then asks where it goes. False if the user cancels. */
async function importWorldInfo(data: unknown, name: string): Promise<boolean> {
  let isDone = false;
  const found = await api<WorldInfoView>("world-info/look", { data, name, root: state.root }), { cards } = found;
  const drafts = cards.filter((c) => c.isDraft), off = cards.filter((c) => c.isOff && !c.isDraft).length, twins = cards.filter((c) => c.isTwin).length, fresh = cards.length - twins;
  const many = countOf(cards.length, "card"), kept = Object.entries(found.kept).sort(([, a], [, b]) => b - a);
  const skip = h("input", { type: "checkbox", checked: true });
  const place = (label: string, note: string) => {
    const radio = h("input", { type: "radio", name: "place", required: true });
    return { radio, element: h("label", { className: "place" }, radio, h("span", {}, label, h("small", {}, note))) };
  };
  const here = worldOpen() ? place(`${state.name}, the open world`, "The cards are added after yours. Nothing that is there changes.") : undefined;
  const newOne = place(`A new world, ${found.name}`, `With ${many}, in its own folder.`), places = here ? [here, newOne] : [newOne];
  const twinOption = here && twins > 0 && h("label", { className: "checkbox" }, skip, `Leave out the cards that ${state.name} already has, by their name: ${twins} of ${cards.length}`);
  // A world that already has most of these cards is where they come from.
  (here && (twins * 2 >= cards.length || state.cards.length < 2) ? here : newOne).radio.checked = true;
  const update = () => { if (twinOption) twinOption.hidden = !here!.radio.checked; };
  for (const p of places) p.radio.onchange = update;
  update();
  await askUntilDone(`Import lorebook: ${found.name}`, "Import", [
    h("p", {}, `A lorebook of SillyTavern, with ${many}${off ? `, ${off} of them off` : ""}. It has no tree: the cards arrive in the inbox, at the bottom of the tree. Drag each one to its section.`),
    h("details", {}, h("summary", {}, `See the ${many}`), messageList(cards.map((c) => c.name + (c.isDraft ? " (draft)" : c.isOff ? " (off)" : "") + (c.isTwin ? ", also in this world" : "")))),
    drafts.length > 0 && h("p", {}, `${countOf(drafts.length, "card")} without a key ${drafts.length === 1 ? "goes" : "go"} to the drafts, since nothing can trigger ${drafts.length === 1 ? "it" : "them"}: ${listed(drafts.length > 8 ? [...drafts.slice(0, 7).map((c) => c.name), `${drafts.length - 7} others`] : drafts.map((c) => c.name))}.`),
    found.regex > 0 && h("p", {}, `${countOf(found.regex, "card")} ${found.regex === 1 ? "has a key that is" : "have keys that are"} a regular expression. SillyTavern understands ${found.regex === 1 ? "it" : "them"}, the simulator here does not.`),
    kept.length > 0 && h("details", {}, h("summary", {}, "Some settings only exist in SillyTavern"),
      h("p", {}, "They have no effect here or on JanitorAI. The cards keep them, and they go back when you export to SillyTavern."), messageList(kept.map(([k, n]) => `${k}: ${countOf(n, "card")}`))),
    h("p", { className: "hint" }, "If the entries trigger each other in SillyTavern, tick the box for that when you export back."),
    h("fieldset", { className: "places" }, h("legend", {}, "Where should it go?"), ...places.map((p) => p.element)),
    twinOption,
  ], async () => {
    if (!here?.radio.checked) openInPage((await api<{ root: string }>("world-info/world", { data, name })).root);
    else {
      if (skip.checked && twins && !fresh) throw new Error("All these cards are already in this world. Untick the box to add them again.");
      const added = await api<{ cards: number }>("world-info/add", { data, skipTwins: twins > 0 && skip.checked });
      closeLibrary();
      await refresh();
      showTab("world");
      toast(`${countOf(added.cards, "card")} added, in the inbox${drafts.length ? " and the drafts" : ""}, at the bottom of the tree.`);
    }
    isDone = true;
  });
  return isDone;
}

const isMarkdown = (path: string) => /\.md$/i.test(path) && !/(^|\/)(\.|__MACOSX)/.test(path);

/** Reads the notes of a folder, of a zip, or given one by one. The other files are not read. */
async function readNoteFiles(files: File[]): Promise<NoteFile[]> {
  const found: NoteFile[] = [];
  for (const file of files) {
    const path = file.webkitRelativePath || file.name;
    if (/\.zip$/i.test(file.name) && !file.webkitRelativePath) found.push(...await readZip(file, isMarkdown));
    else if (isMarkdown(path)) found.push({ path, text: await file.text() });
  }
  if (!found.length) throw new Error("There is no Markdown note here: files that end in .md.");
  if (found.reduce((sum, f) => sum + f.text.length, 0) > 12_000_000) throw new Error("These notes are too large to read at once. Choose a smaller folder.");
  return found;
}

/** Markdown notes, such as a vault of Obsidian. Shows the cards they would make, then makes those that are ticked. */
async function importNotes(files?: File[]) {
  let notes = files && await readNoteFiles(files);
  if (!notes) {
    const error = h("p", { className: "form-error", role: "alert" });
    const picker = (label: string, input: HTMLInputElement) => {
      input.onchange = () => void (async () => {
        try { error.textContent = ""; notes = await readNoteFiles([...input.files!]); dismiss(); }
        catch (e) { error.textContent = (e as Error).message; }
        input.value = "";
      })();
      return [input, h("button", { type: "button", onclick: () => input.click() }, label)];
    };
    await ask("Import notes", "Close",
      h("p", {}, "Turn Markdown notes into cards: a vault of Obsidian, a folder of notes, or a few files. You see the cards before anything is added, and your notes do not change."),
      error,
      h("div", { className: "actions" }, ...picker("Choose a folder…", h("input", { type: "file", webkitdirectory: true, hidden: true })), ...picker("Choose files or a zip…", h("input", { type: "file", accept: ".md,.zip", multiple: true, hidden: true }))),
      h("p", { className: "hint" }, "For a folder, your browser asks to “upload” it. It only goes to Lore Builder, on your computer."));
    if (!notes) return;
  }
  const request: NotesRequest & { places: Record<string, string>; ticks: Record<string, boolean> } = { files: notes, places: {}, ticks: {} };
  let found = await api<NotesView>("notes/look", request);
  const isOn = (item: NoteItem) => request.ticks[item.path] ?? item.isOn;
  const body = h("div"), summary = h("p", {}), much = h("p", { className: "banner", hidden: true }, "This is a lot for one lorebook: the more cards there are, the more of them come up at the same time in a chat. You can start with those that your story needs, and import the others later.");
  const count = () => {
    const all = found.items.filter((i) => !i.isFolder), on = all.filter(isOn).length;
    summary.textContent = `${on} of ${countOf(all.length, "note")} ${on === 1 ? "becomes a card" : "become cards"}`;
    much.hidden = on <= 100;
  };
  const WHY = { twin: "already in this world", empty: "no text", index: "about its folder" };
  const boxes = new Map<string, HTMLInputElement>();
  const show = () => {
    const inside = new Map<string, NoteItem[]>(), top = new Map<string, NoteItem[]>();
    for (const item of found.items) {
      const [map, key] = !item.parent ? [top, item.place] as const : "item" in item.parent ? [inside, item.parent.item] as const : [top, `in ${item.parent.card}`] as const;
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    boxes.clear();
    const row = (item: NoteItem): HTMLElement => {
      const children = inside.get(item.path) ?? [], icon = item.type || item.place !== INBOX ? sectionType(item.type ?? item.place).icon : "📄";
      const box = h("input", { type: "checkbox", checked: isOn(item), ariaLabel: `Import ${item.name}`, onchange: () => { request.ticks[item.path] = box.checked; count(); } });
      if (!item.isFolder) boxes.set(item.path, box);
      const marks = [item.why && WHY[item.why], item.notes && "private notes", item.tokens > state.maxTokens && `~${item.tokens} tokens`].filter((m) => typeof m === "string" && m !== "") as string[];
      return h("li", {},
        item.isFolder ? h("div", { className: "note" }, `${icon} ${item.name} `, h("span", { className: "mark" }, item.twin ? "already in this world" : "folder, a card without a text"))
          : h("div", { className: "note" }, box, h("details", {}, h("summary", {}, `${icon} ${item.name} `, ...marks.map((m) => h("span", { className: "mark" }, m))),
            h("p", { className: "hint" }, `${item.path} · Keys: ${item.keys.join(", ")}`), item.summary !== "" && h("p", {}, item.summary),
            h("pre", {}, item.text || "No text."), item.notes !== "" && h("p", { className: "hint" }, "🔒 Private notes, only for you:"), item.notes !== "" && h("pre", {}, item.notes))),
        children.length > 0 && h("ul", {}, ...children.map(row)));
    };
    const choices = [{ value: INBOX, label: "Inbox, to be sorted" }, ...SECTIONS.map((s) => ({ value: s.dir, label: `${s.icon} ${s.label}` })), { value: "skip", label: "Leave out" }];
    const label = (key: string) => key.startsWith("in ") ? `Inside ${nameAt(key.slice(3))}` : key === INBOX ? "Inbox, to be sorted" : sectionType(key).label;
    const setAll = (on: boolean) => { for (const [path, box] of boxes) request.ticks[path] = box.checked = on; count(); };
    body.replaceChildren(h("div", { className: "note-import" },
      h("fieldset", {}, h("legend", {}, "Where each folder goes"), h("div", { className: "folders" }, ...found.folders.map(({ folder, place, count }) => {
        const select = h("select", {}, ...choices.map((c) => h("option", { value: c.value }, c.label)));
        select.value = place;
        select.onchange = () => void attempt(async () => { request.places[folder] = select.value; found = await api<NotesView>("notes/look", request); show(); });
        return h("label", {}, h("span", {}, folder || "Notes in no folder", " ", h("span", { className: "mark" }, String(count))), select);
      })), h("p", { className: "hint" }, "A note that says its own type, in its properties or its tags, follows it. The folders inside become cards that hold the others.")),
      found.damaged.length > 0 && h("div", {}, h("p", {}, "The properties at the top of these notes cannot be read. They go to the private notes of their card:"), messageList(found.damaged)),
      h("div", { className: "actions" }, summary, h("button", { type: "button", onclick: () => setAll(true) }, "Tick all"), h("button", { type: "button", onclick: () => setAll(false) }, "None")), much,
      h("div", { className: "note-tree" }, ...[...top].sort(([a], [b]) => Number(a === INBOX) - Number(b === INBOX)).flatMap(([key, items]) => [h("h3", {}, label(key)), h("ul", {}, ...items.map(row))])),
      h("p", { className: "hint" }, "Click a note to see its card. Links become plain names. Comments, and the properties that have no place in a card, go to its private notes. Pictures are left out.")));
    count();
  };
  show();
  await askUntilDone("Import notes", "Import", [body], async () => {
    const added = await api<{ cards: number; toSort: number }>("notes/add", request);
    await refresh();
    showTab("world");
    toast(`${countOf(added.cards, "card")} added${added.toSort ? `, ${added.toSort} of them in the inbox, at the bottom of the tree` : ""}. Your world was backed up before.`);
  });
}

/** What the server needs of a .charx: its card, and its main picture as a PNG. */
async function openCharx(file: File) {
  const { card, image, left } = await readCharx(file), data = await base64Of(card);
  if (!image) return { data, left };
  // A PNG stays as it is, so that a copy of a bot is known to be the same.
  const isPng = (await image.slice(0, 4).text()).endsWith("PNG");
  let png = "";
  try { png = isPng && image.size < 6_000_000 ? await base64Of(image) : await toPng(image); } catch { /* the character is worth more than its picture */ }
  return { data, left, ...(png && { image: png }) };
}

/** Shows what is inside the file of a character, then asks where it goes. False if the user cancels. */
async function importCharacter(file: Blob, mine: BotAt[] = []): Promise<boolean> {
  let isDone = false;
  const charx = file instanceof File && isCharx(file.name) ? await openCharx(file) : undefined;
  if ((charx ? charx.data.length + (charx.image?.length ?? 0) : file.size) > MAX_FILE) throw new Error("This file is too large, the limit is 14 MB.");
  if (file.type === "application/json" || (file instanceof File && /\.json$/i.test(file.name))) {
    let json: unknown;
    try { json = JSON.parse((await file.text()).replace(/^\uFEFF/, "")); } catch { /* the error comes below */ }
    if (entriesOf(json)) return importWorldInfo(json, file instanceof File ? file.name : "");
  }
  const data = charx?.data ?? await base64Of(file), sent = { data, ...(charx?.image && { image: charx.image }) }, found = await api<CharacterView & { copies: KnownCopy[] }>("character/look", sent);
  const { name, world, cards, copies } = found, off = cards.filter((c) => c.isOff).length, many = countOf(cards.length, "card");
  const image = charx ? charx.image : file.type === "image/png" || data.startsWith("iVBOR") ? data : undefined;

  const flat = h("input", { type: "checkbox" }), lore = h("input", { type: "checkbox" });
  const place = (label: string, note: string, go: () => Promise<void>) => {
    const radio = h("input", { type: "radio", name: "place", required: true });
    return { radio, go, element: h("label", { className: "place" }, radio, h("span", {}, label, h("small", {}, note))) };
  };
  const addTo = (root: string, withLore: boolean) => api<Added>("character/add", { ...sent, lore: withLore, flat: flat.checked }, undefined, root);
  const here = copies.find((c) => c.root === state.root), differ = (c: KnownCopy) =>
    `The same world as in this file${c.differences ? `, but ${countOf(c.differences, "card")} of the file ${c.differences === 1 ? "is" : "are"} missing or different there, and will stay so` : ", with the same cards"}. Only the bot is added.${c.hasBot ? " There is already a bot of this name: it is kept, next to this one." : ""}`;
  const places = [
    ...(!worldOpen() ? [] : [place(`${state.name}, the open world`, here ? differ(here) : cards.length ? "The bot and, if you want, its cards. Nothing that is there changes." : "The bot is added. Nothing that is there changes.", async () => {
      const added = await addTo(state.root, lore.checked);
      closeLibrary();
      await refresh();
      selectBot(added.file);
      toast(`${name} was added${added.cards ? `, with ${countOf(added.cards, "card")}` : ""}.`);
      if (added.twins.length) await ask("Some cards now have a twin", "OK",
        h("p", {}, "The world already had a card of the same name. Nothing was replaced: compare them, and remove the one you do not want."), messageList(added.twins));
    })]),
    ...copies.filter((c) => c !== here).map((c) => place(`${c.name}, already on this computer`, `${differ(c)} ${c.root}`, async () => { await addTo(c.root, false); openInPage(c.root); })),
    place(`A new world${world ? `, ${world}` : ""}`, copies.length ? "Another copy of it, in its own folder." : cards.length ? `With the bot and ${many}.` : "With only the bot in it.",
      async () => openInPage((await api<{ root: string }>("character/world", { ...sent, flat: flat.checked })).root)),
  ];
  (copies.length ? places[here || !worldOpen() ? 0 : 1]! : places.at(-1)!).radio.checked = true;
  const loreOption = worldOpen() && !here && cards.length > 0 && h("label", { className: "checkbox" }, lore, `Also add its ${many} to ${state.name}`);
  const update = () => { if (loreOption) loreOption.hidden = !places[0]!.radio.checked; };
  lore.checked = loreOption !== false;
  for (const p of places) p.radio.onchange = update;
  update();

  await askUntilDone(`Import ${name}`, "Import", [
    mine.length > 0 && h("div", { className: "banner known" }, h("p", {}, "You already have this bot. What you change there makes your own version, next to this image."),
      ...mine.map((bot) => h("button", { type: "button", title: bot.root, onclick: () => { dismiss(); void attempt(() => openBotOf(bot)); } }, mine.length === 1 ? "Open your copy" : `Open the one in ${bot.root.split(/[\\/]/).at(-1)}`))),
    h("div", { className: "found" },
      image && h("img", { src: `data:image/png;base64,${image}`, alt: `Image of ${name}` }),
      h("div", {},
        found.creator && h("p", { className: "hint" }, `By ${found.creator}`),
        h("p", { className: "excerpt" }, found.description || "This character has no description."),
        h("p", {}, world ? `Inside: the world ${world}, with ${many} in their tree${off ? `, ${off} of them off or drafts` : ""}.`
          : cards.length ? `Inside: a lorebook of ${many}, without a tree. They arrive in the inbox, to be sorted.` : "There is no lorebook inside."))),
    charx !== undefined && charx.left > 0 && h("p", { className: "hint" }, `The other pictures of this file (${charx.left}) stay out: a bot has one image here.`),
    found.problem && h("p", { className: "form-error" }, `${found.problem} Its flat lorebook can still be used.`),
    cards.length > 0 && h("details", {}, h("summary", {}, `See the ${many}`), messageList(cards.map((c) => c.name + (c.isOff ? " (off)" : "")))),
    found.persona && h("details", {}, h("summary", {}, "Recommended persona"), h("pre", {}, found.persona)),
    found.notes && h("details", {}, h("summary", {}, "Notes of its creator"), h("pre", {}, found.notes)),
    found.scripts.length > 0 && h("p", { className: "form-error" }, `These cards have a script, which JanitorAI would run. Read it before you export them: ${found.scripts.join(", ")}`),
    found.isStale && h("div", {}, h("p", {}, "The lorebook of this file was changed outside Lore Builder, so it no longer matches the world inside. The world keeps the tree, as it was before that change."),
      h("label", { className: "checkbox" }, flat, `Use the changed lorebook instead: ${found.flat.length} entries, without the tree`)),
    h("fieldset", { className: "places" }, h("legend", {}, "Where should it go?"), ...places.map((p) => p.element)),
    loreOption,
  ], async () => { await places.find((p) => p.radio.checked)!.go(); isDone = true; });
  return isDone;
}

/** A list of languages where another one can be typed. `value` is empty for Auto. */
function languageInput(label: string, now = "") {
  const OTHER = "other…", known = LANGUAGES.includes(now) || !now ? LANGUAGES : [now, ...LANGUAGES];
  const list = h("select", {}, h("option", { value: "" }, "Auto"), ...known.map((l) => h("option", { value: l }, l)), h("option", { value: OTHER }, "Other…"));
  const typed = h("input", { placeholder: "Its name, such as Swedish", ariaLabel: "Other language", hidden: true });
  list.value = now;
  list.onchange = () => {
    typed.hidden = list.value !== OTHER;
    typed.required = !typed.hidden;
    if (!typed.hidden) typed.focus();
  };
  return {
    element: h("div", { className: "field" }, field(label, list), typed),
    value: () => (list.value === OTHER ? typed.value.trim() : list.value),
    disable: (off: boolean) => { list.disabled = typed.disabled = off; },
  };
}

async function worldSettings() {
  const name = h("input", { required: true, value: state.name });
  const limit = h("input", { type: "number", min: "1", value: String(state.ownMaxTokens ?? ""), placeholder: `${state.defaultMaxTokens}, the limit of Settings` });
  const repo = h("input", { value: state.git.ownRepo, spellcheck: false, placeholder: state.git.ownRepo ? "" : state.git.repo || "https://github.com/name/repo" });
  const generic = h("textarea", { rows: 3, value: state.genericKeys.join(", ") });
  const language = languageInput("Language AI writes in", state.language);
  await askUntilDone("World settings", "Save", [
    field("World name (its World card keeps its own name)", name),
    field("Limit for a card, in tokens. Empty: the one of Settings", limit),
    field("Words too common to be a key, separated by commas", generic),
    h("div", { className: "field" }, language.element, h("p", { className: "hint" }, "Choose the one you chat in: the keys only work in that language. Auto follows the text of the card, or else what you ask, then the world.")),
    state.ai.canSetUp && field("Its own git repo, to publish it alone. Empty: the one of Settings", repo),
  ], async () => {
    const genericKeys = [...new Set(generic.value.split(",").map((k) => k.trim()).filter(Boolean))];
    if (state.ai.canSetUp) await api("publish/repo", { repo: repo.value });
    await api("settings", { name: name.value, maxTokens: limit.value === "" ? null : limit.valueAsNumber, genericKeys, language: language.value() });
    await refresh();
  });
}

/** Asks what to do with unsaved cards, which a copy of the world would not contain. False if the user cancels. */
async function settleUnsaved(without: string, why = "A backup is a copy of what is saved. These changes are not:"): Promise<boolean> {
  if (!drafts.size && !botDrafts.size) return true;
  const unsaved = () => [...[...drafts.keys()].map(nameAt), ...[...botDrafts.keys()].map((f) => { const bot = botAt(f); return bot ? botName(bot) : f; })];
  const answer = await choose("Some changes are not saved", [{ label: "Save them first", value: "save" }, { label: without, value: "skip" }],
    h("p", {}, why), messageList(unsaved()));
  if (answer === "save") {
    for (const path of [...drafts.keys()]) await save(path);
    for (const file of [...botDrafts.keys()]) await saveBot(file);
    if (drafts.size || botDrafts.size) throw new Error(`Nothing was done, this could not be saved: ${unsaved().join(", ")}`);
  }
  return answer !== undefined;
}

async function backUpWorld() {
  if (!await settleUnsaved("Back up without them")) return;
  const { folder } = await api<{ folder: string }>("backup", {});
  await ask("Backup saved", "OK",
    h("p", {}, "The whole world was copied, with its bots, its settings and its trash can. The copy is in:"), h("div", { className: "path" }, folder),
    h("p", {}, "To go back to it, use Backup, then Load backup…, in the menu of the world."));
}

async function restoreWorld() {
  const backups = await api<Backup[]>("backups", {});
  const date = (b: Backup) => new Date(b.madeAt).toLocaleString(undefined, { dateStyle: "full", timeStyle: "medium" });
  let chosen: Backup | undefined;
  await ask("Load a backup", "Close",
    h("p", {}, backups.length ? "Choose the version to go back to:" : "No backup yet. Make one with Backup, then Save backup, in the menu of the world."),
    h("div", { className: "report" }, ...backups.map((b) => h("button", { type: "button", className: "recent", onclick: () => { chosen = b; dismiss(); } },
      date(b), h("small", {}, countOf(b.cards, "card"))))));
  if (!chosen || !await settleUnsaved("Lose these changes")) return;
  if (!await ask("Load this backup?", "Load",
    h("p", {}, `The world and its bots go back to how they were on ${date(chosen)}, with ${countOf(chosen.cards, "card")}. The world as it is now is backed up first, so you can come back to it. JanitorAI does not change until you paste a new export there.`))) return;
  const { folder } = await api<{ folder: string }>("backup/restore", { name: chosen.name });
  drafts.clear();
  botDrafts.clear();
  openPath = openBot = undefined;
  trashOpen = false;
  const { backup } = await api<State>("state?opening"); // converts a copy made by an earlier version
  await refresh();
  renderEditor();
  await ask("Backup loaded", "OK", h("p", {}, "The world as it was just before is in:"), h("div", { className: "path" }, folder),
    backup !== undefined && h("p", {}, "This backup came from an earlier version of Lore Builder, so its cards were converted. The backup itself did not change."));
}

/** Stops following the changes made on disk. */
let stopWatching = () => {};

/** The open world, or one of the page My worlds. */
async function deleteWorld(world?: { root: string; name: string; cards: number; bots: number }) {
  const isOpen = worldOpen() && (!world || world.root === state.root), { name, root, cards, bots } = world ?? { ...state, cards: state.cards.length, bots: state.bots.length };
  const isOnGit = !isOpen || state.git.repo || state.git.ownRepo || state.git.library, unsaved = isOpen ? drafts.size + botDrafts.size : 0, images = (await api<LibraryPage>("library")).images.filter((i) => i.bot?.root === root), alsoImages = h("input", { type: "checkbox" });
  await askUntilDone(`Delete world: ${name}`, "Delete", [
    h("p", {}, h("strong", {}, name), `, with ${countOf(cards, "card")} and ${countOf(bots, "bot")}, goes to the trash can. You can restore it from there.`),
    unsaved > 0 && h("p", { className: "banner" }, "The changes you have not saved are lost."),
    images.length > 0 && h("label", { className: "checkbox" }, alsoImages, `Also remove ${images.length === 1 ? "its image" : `its ${images.length} images`} from my library`),
    images.length > 0 && h("p", { className: "hint" }, `Otherwise, ${images.length > 3 ? "they" : images.map((i) => i.name).join(", ")} ${images.length === 1 ? "stays" : "stay"} there. An image can hold the cards of the world too.`),
    h("p", { className: "hint" }, `What is on JanitorAI${isOnGit ? ", in SillyTavern or on git" : " or in SillyTavern"} does not change.`),
  ], async () => {
    const { leftovers } = await api<{ leftovers: boolean }>("world/delete", { name }, undefined, root);
    if (alsoImages.checked) for (const { path } of images) await api("library/remove", { file: path });
    const left = [leftovers && h("p", {}, "The former folder had other files, which were not touched:"), leftovers && h("div", { className: "path" }, root)];
    if (!isOpen) {
      await loadWorlds();
      toast(`${name} is in the trash can`);
      if (leftovers) await ask("World deleted", "OK", ...left);
      return;
    }
    stopWatching();
    drafts.clear();
    botDrafts.clear();
    await ask("World deleted", "OK",
      h("p", {}, `${name} is in the trash can${alsoImages.checked ? `, and so ${images.length === 1 ? "is its image" : "are its images"}` : ""}. You can restore ${alsoImages.checked ? "them" : "it"} from there: it is in the Worlds menu.`),
      ...left);
    location.assign(worldsOpen ? "./?view=worlds" : "./");
  }, "remove");
}

/** The trash can when no world is open: only the worlds and the images of the library are in it. */
async function worldTrash() {
  const { deleted, deletedImages } = await api<Home>("home"), all = deleted.length + deletedImages.length, hasSome = all > 0;
  await choose("Trash can", [{ label: "Close", value: false }],
    !hasSome && h("p", {}, "The trash can is empty."),
    // The bar takes the place of the buttons at the end. Close has the focus at first: Enter must not go to the red button.
    hasSome && h("div", { className: "trash-bar" }, h("span", {}, countOf(all, "item")),
      h("button", { type: "button", className: "remove", onclick: () => void attempt(empty) }, "Empty trash can"), h("button", { autofocus: true }, "Close")),
    hasSome && h("p", { className: "hint" }, "The cards and bots that you removed are in the trash can of their world: open it to see them."),
    ...deleted.map(trashedWorld), ...deletedImages.map(trashedImage));
  async function empty() {
    if (!await emptyTrash(deleted, deletedImages)) return;
    if (libraryOpen) await loadLibrary();
    else if (worldsOpen) await loadWorlds();
    else await showHome();
  }
}

const countOf = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Two worlds can have the same name: the folder then tells them apart. */
function folderNote(world: WorldInfo, all: WorldInfo[]): string {
  const folder = (w: WorldInfo) => w.root.split(/[\\/]/).pop()!, twins = all.filter((w) => w.root !== world.root && w.name === world.name);
  return !twins.length ? "" : twins.some((w) => folder(w) === folder(world)) ? world.root : `In the folder ${folder(world)}`;
}

function menuItem(label: string, action: () => unknown, note = "") {
  return h("button", {
    onclick: (e: Event) => { (e.currentTarget as HTMLElement).closest<HTMLElement>(".menu")!.hidePopover(); void attempt(async () => { await action(); }); },
  }, h("span", {}, label, note && h("small", {}, note)));
}

/** Opens under its button instead of beside it: the same on a phone, and with a keyboard. */
function submenu(label: string, ...items: HTMLElement[]): HTMLElement[] {
  const content = h("div", { className: "submenu", hidden: true }, ...items), arrow = h("span", { ariaHidden: "true" }, "▸");
  const button = h("button", { ariaExpanded: "false", onclick: () => {
    content.hidden = !content.hidden;
    button.ariaExpanded = String(!content.hidden);
    arrow.textContent = content.hidden ? "▸" : "▾";
  } }, h("span", {}, label), arrow);
  return [button, content];
}

function openTrash() {
  if (document.body.classList.contains("in-settings")) closeSettings();
  if (libraryOpen || worldsOpen || !worldOpen()) openTrashFromShelf();
  else showTrash();
}

function renderWorldsMenu({ recent, deleted, deletedImages }: Pick<Home, "recent" | "deleted" | "deletedImages">) {
  const removed = deleted.length + deletedImages.length;
  const others = recent.filter((w) => w.root !== state.root);
  $("worlds-menu").replaceChildren(
    menuItem("New world…", () => newWorld()), menuItem("Try a demo…", tryDemo), menuItem("My worlds…", openMyWorlds),
    ...(others.length ? submenu("Recent worlds", ...others.map((w) => menuItem(w.name, () => openInPage(w.root), folderNote(w, recent)))) : []),
    menuItem("Get a world from a link…", getWorld),
    h("hr"),
    menuItem(`Trash can${removed && !worldOpen() ? ` (${removed})` : ""}`, openTrash),
    ...(worldOpen() ? [menuItem("Close current world", closeWorld)] : []));
}

function renderLibraryMenu() {
  $("library-menu").replaceChildren(menuItem("My library…", openMyLibrary), menuItem("Import from an image…", importImage));
}

function renderWorldMenu() {
  const publish = menuItem("Publish…", publishWorld);
  publish.classList.toggle("dimmed", !state.git.repo || !state.ai.canSetUp);
  const learn = menuItem("Learn from a chat…", () => learnFromChat());
  learn.classList.toggle("dimmed", !state.ai.ready);
  $("world-menu").replaceChildren(menuItem("World settings…", worldSettings), menuItem("World check-up…", () => worldCheckup()), menuItem("Map of the world…", worldMap), menuItem("Duplicate this world…", duplicateWorld), h("hr"),
    menuItem("Import notes…", () => importNotes()), learn, h("hr"), menuItem("Page of the world…", worldPage), publish, h("hr"),
    ...submenu("Backup", menuItem("Save backup", backUpWorld), menuItem("Load backup…", restoreWorld)), h("hr"), menuItem("Delete this world…", deleteWorld));
}

/** What the menus show, as of the last time one was opened. */
let lastHome: Pick<Home, "recent" | "deleted" | "deletedImages"> = { recent: [], deleted: [], deletedImages: [] };
const MENU_CONTENT: Record<string, () => void> = {
  "worlds-menu": () => renderWorldsMenu(lastHome), "library-menu": renderLibraryMenu, "world-menu": renderWorldMenu,
};

for (const menu of document.querySelectorAll<HTMLElement>(".menu")) {
  const button = document.querySelector<HTMLElement>(`[popovertarget="${menu.id}"]`)!;
  const onScreen = () => [...menu.querySelectorAll<HTMLElement>("button, a")].filter((b) => !b.closest("[hidden]"));
  menu.addEventListener("beforetoggle", (e) => {
    if ((e as ToggleEvent).newState !== "open") return;
    MENU_CONTENT[menu.id]?.();
    void attempt(async () => {
      const home = await api<Home>("home");
      if (JSON.stringify(home) === JSON.stringify(lastHome)) return;
      lastHome = home;
      const at = onScreen().indexOf(document.activeElement as HTMLElement);
      MENU_CONTENT[menu.id]?.();
      if (at >= 0) onScreen()[at]?.focus();
    });
    const { left, bottom } = button.getBoundingClientRect(), space = document.documentElement.clientWidth, width = menu.classList.contains("checks") ? Math.min(400, space - 16) : 290;
    menu.style.top = `${bottom + 4}px`;
    menu.style.left = `${Math.max(8, Math.min(left, space - width - 8))}px`;
  });
  const move = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    if (!menu.matches(":popover-open")) menu.showPopover();
    const items = onScreen(), at = items.indexOf(document.activeElement as HTMLElement);
    items[at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length]?.focus();
  };
  button.addEventListener("keydown", move);
  menu.addEventListener("keydown", move);
}

$("open-settings").onclick = () => void attempt(() => openSettings());

$("about").onclick = () => {
  $("help-menu").hidePopover();
  const link = (href: string, text: string) => h("a", { href, target: "_blank", rel: "noreferrer" }, text);
  void ask("About Lore Builder", "Close",
    h("p", {}, `Version ${$("about").dataset.version}`),
    h("p", {}, "A free tool to write lorebooks and bots for JanitorAI and SillyTavern. It is not affiliated with either of them."),
    h("p", {}, "By ", link("https://github.com/vmorsiani", "Vincent Morsiani"), ", under the Beerware license."),
    h("p", {}, link("https://github.com/lore-toolbox/lore-builder", "github.com/lore-toolbox/lore-builder")));
};

const UPDATES_HINT = "It asks GitHub for the number of the latest version. Nothing about you or your worlds is sent, and nothing is installed by itself.";

async function checkUpdates() {
  const { version, found, isAutomatic, isGit } = await api<UpdateView>("updates", {});
  showNewVersion(found);
  const box = h("input", { type: "checkbox", checked: isAutomatic });
  box.onchange = () => void attempt(async () => {
    try { await api("tool/updates", { isOn: box.checked }); } catch (e) { box.checked = !box.checked; throw e; }
  });
  await ask("Check for updates", "Close",
    h("p", {}, found.isNew ? `Version ${found.latest} is out. You have version ${version}.` : `You have version ${version}, and there is nothing newer.`),
    found.isNew && h("p", {}, h("a", { href: found.web, target: "_blank", rel: "noreferrer" }, isGit ? "See what changed" : "See what changed, and download it")),
    found.isNew && h("p", { className: "hint" }, isGit ? "You got Lore Builder with git. To update: stop it, run git pull then npm install in its folder, and start it again." : "Extract the new zip, and start it. Your worlds are not in the folder of Lore Builder: they stay as they are."),
    h("label", { className: "checkbox" }, box, "Look by itself when Lore Builder starts, at most once a day"),
    h("p", { className: "hint" }, UPDATES_HINT));
}
$("updates").onclick = () => { $("help-menu").hidePopover(); void attempt(checkUpdates); };

function showNewVersion({ isNew, latest }: { isNew: boolean; latest: string }) {
  $("updates").textContent = isNew ? `Version ${latest} is out…` : "Check for updates…";
  document.querySelector("[popovertarget=help-menu]")!.textContent = isNew ? "Help •" : "Help";
  if (!isNew) $("new-version").hidden = true;
}

/** Without a click: a line that stays until it is closed, and does not come back for the same version. */
async function lookForNewVersion() {
  const { found } = await api<NewVersion>("tool/updates/today", {});
  if (!found) return;
  showNewVersion(found);
  if (!found.isNew || found.isClosed) return;
  const close = () => { $("new-version").hidden = true; void attempt(() => api("tool/updates/close", { latest: found.latest })); };
  $("new-version").replaceChildren(h("span", {}, `Version ${found.latest} of Lore Builder is out.`),
    h("a", { href: found.web, target: "_blank", rel: "noreferrer" }, "What’s new, and download"),
    h("button", { className: "icon", title: "Close", ariaLabel: "Close", onclick: close }, "✕"));
  $("new-version").hidden = false;
}

const worldOpen = () => state.root !== "";

/** A window with one button for each way to go on. */
async function chooseWay(title: string, about: string, ways: { label: string; note: string; go: () => unknown }[]) {
  await choose(title, [{ label: "Close", value: undefined }], h("p", {}, about),
    h("div", { className: "ways" }, ...ways.map(({ label, note, go }, i) =>
      h("button", { type: "button", className: "recent", autofocus: i === 0, onclick: () => { dismiss(); void attempt(async () => { await go(); }); } }, label, h("small", {}, note)))));
}

/** From the start screen. What needs a world first makes one, then goes on there. */
function chooseImport() {
  const image = pickCharacter();
  return chooseWay("Import", "Where does it come from? You see what is inside before anything is added.", [
    { label: "A link", note: "A world, or a library of images, that someone published on GitHub.", go: getWorld },
    { label: "An image", note: "The PNG or the .charx of a character, often with its world inside. It must be the original file.", go: () => image.click() },
    { label: "A lorebook of SillyTavern", note: "The JSON file of a World Info.", go: () => image.click() },
    { label: "A lorebook of JanitorAI", note: "Its JSON. You first give a name to the new world.", go: () => newWorld("janitor") },
    { label: "Notes", note: "A vault of Obsidian, or any Markdown files. You first give a name to the new world.", go: () => newWorld("notes") },
  ]);
}

const chooseDemo = (demos: Home["demos"]) => chooseWay("Try a demo", "You get your own copy, in your folder of worlds: change anything.",
  demos.map(({ id, name, about }) => ({ label: name, note: `${about.charAt(0).toUpperCase()}${about.slice(1)}.`, go: () => loadDemo(id) })));
const tryDemo = async () => chooseDemo((await api<Home>("home")).demos);

/** The others are a click away, so that the start screen needs no scrolling. */
const SHOWN_WORLDS = 3;

/** Tells a copy started with --folder from the usual one: they look the same otherwise. */
function showApart(folder?: string) {
  $("apart").hidden = !folder;
  $("apart").textContent = folder ? `Separate copy: ${folder.split(/[\\/]/).at(-1)}` : "";
  $("apart").title = folder ? `${folder}\nIt has its own worlds, library and settings.` : "";
}

async function showHome() {
  document.body.classList.add("no-world");
  if (!libraryOpen && !worldsOpen) document.title = "Lore Builder";
  const { recent, worlds, deleted, deletedImages, images, demos, apart } = await api<Home>("home");
  showApart(apart);
  const world = (w: WorldInfo) => h("button", { className: "recent", title: w.root, onclick: () => openInPage(w.root) }, w.name, h("small", {}, `${editedOn(w)} · ${w.root}`));
  $("home").replaceChildren(...[
    h("h2", {}, "Lore Builder"),
    h("p", {}, "Write your lorebook card by card, for JanitorAI or SillyTavern. Your worlds stay in folders on your computer."),
    h("button", { className: "primary big", onclick: () => void attempt(() => newWorld()) }, "Create new world"),
    worlds ? h("button", { className: "big", onclick: () => void attempt(openMyWorlds) }, "My worlds", h("small", {}, `${countOf(worlds, "world")} on this computer, to open, duplicate or delete.`))
      : h("button", { className: "big", onclick: () => void attempt(openWorld) }, "Open existing world"),
    h("button", { className: "big", onclick: () => void attempt(chooseImport) }, "Import…",
      h("small", {}, "From a link, an image, a lorebook, or your notes.")),
    ...(images ? [h("button", { className: "big", onclick: () => void attempt(openMyLibrary) }, "Open my library",
      h("small", {}, `${countOf(images, "image")} on this computer, each with what it holds.`))] : []),
    h("button", { className: "big", onclick: () => void attempt(() => chooseDemo(demos)) }, "Try a demo…",
      h("small", {}, "A small finished world, to look around.")),
    ...(recent.length ? [h("h3", {}, "Recent worlds")] : []),
    ...recent.slice(0, SHOWN_WORLDS).map(world),
    ...(deleted.length + deletedImages.length ? [h("button", { onclick: () => void attempt(worldTrash) }, `Trash can (${deleted.length + deletedImages.length})`)] : []),
  ].filter((e) => e as unknown !== false));
  $("home").hidden = false;
}

// --- Publishing with git ---

const CHANGE_LABELS: Record<Change["kind"], string> = { added: "new", changed: "changed", removed: "removed" };
/** What a file of the world is called in the page. */
function fileLabel(path: string): string {
  if (path === "world.yaml") return "World settings";
  if (path === "page/page.yaml") return "Page of the world";
  if (path.startsWith("notes/")) { const about = cardAt(path.slice("notes/".length)); return `Private notes${about ? ` of ${nameOf(about)}` : `: ${path}`}`; }
  if (path.startsWith("card-images/")) { const about = cardAt(path.slice("card-images/".length).replace(/\.\w+$/, ".md")); return `Image${about ? ` of ${nameOf(about)}` : `: ${path}`}`; }
  if (path.startsWith("page/")) return `Picture of the page: ${path.replace(/^.*\//, "")}`;
  const card = cardAt(path.replace(/^world\//, "")), bot = botAt(path.replace(/^bots\/(.*)\.(yaml|png)$/, "$1.yaml"));
  if (path.startsWith("world/") && card) return `${iconOf(card)} ${nameOf(card)}`;
  return bot && path.startsWith("bots/") ? `${botName(bot)} (${path.endsWith(".png") ? "image of the bot" : "bot"})` : path;
}

/** The two fields for who signs what is published. */
function signerFields(signer: Signer, fallback?: Signer) {
  const name = h("input", { value: signer.name, autocomplete: "name", placeholder: fallback?.name || "Your name" });
  const email = h("input", { type: "email", value: signer.email, autocomplete: "email", spellcheck: false, placeholder: fallback?.email || "you@example.com" });
  const about = h("p", { className: "hint" }, "Every reader of the repo sees them, also in its history. GitHub gives you an address that hides yours, such as 123+name@users.noreply.github.com. ",
    h("a", { href: "https://github.com/settings/emails", target: "_blank", rel: "noreferrer" }, "Find it in your GitHub settings"));
  return { content: [h("div", { className: "row" }, field("Name", name), field("Email", email)), about], values: () => ({ name: name.value, email: email.value }), email };
}

/** From its menu, or from My worlds, where it is often not the open one. */
async function publishWorld({ root, name }: { root: string; name: string } = state) {
  const isOpen = worldOpen() && root === state.root, label = (path: string) => (isOpen ? fileLabel(path) : path), ofIt = <T>(path: string, body: unknown) => api<T>(path, body, undefined, root);
  if (isOpen && !state.ai.canSetUp) return void await ask("Publish", "OK", h("p", {}, document.body.dataset.guest ?? "A world can only be published from the computer that runs Lore Builder."));
  if (isOpen && !state.git.repo) {
    const where = await choose("Publish", [{ label: "Choose a repo", value: "settings" }, { label: "One only for this world", value: "world" }, { label: "Not now", value: "" }],
      h("p", {}, "Send this world to a git repo, for example on GitHub, to keep a copy elsewhere or to share it."),
      h("p", {}, "This is for those who know git a little: it must be installed on this computer, and you create the repo yourself."));
    if (where === "settings") await openSettings("Git");
    if (where === "world") await worldSettings();
    return;
  }
  if (isOpen && !await settleUnsaved("Go on without them", "Only what is saved is published. These changes are not:")) return;

  let options: PublishOptions = {}, plan: PublishPlan | undefined, looks = 0, isRefusedEmail = false;
  const error = h("p", { className: "form-error", role: "alert" }), body = h("div", { className: "publish" });
  const note = h("input", { placeholder: `Update ${name}` });
  const submit = () => $("dialog").querySelector<HTMLButtonElement>("button.push")!;
  const list = (title: string, changes: Change[]) => changes.length > 0 && h("details", { open: true }, h("summary", {}, `${title}: ${countOf(changes.length, "file")}`),
    h("ul", {}, ...changes.map((c) => h("li", { title: c.path }, label(c.path), " ", h("span", { className: "mark" }, CHANGE_LABELS[c.kind])))));
  const look = async (next: PublishOptions = {}) => {
    const turn = ++looks;
    options = { ...options, ...next };
    plan = undefined;
    submit().disabled = true;
    for (const el of body.querySelectorAll("input")) el.disabled = true;
    if (!body.childElementCount) body.replaceChildren(h("p", {}, "Looking at the repo…"));
    try {
      const found = await ofIt<PublishPlan>("publish/plan", options);
      if (turn === looks && body.isConnected) show(found);
    } catch (e) {
      if (turn !== looks || !body.isConnected) return;
      error.textContent = (e as Error).message;
      body.replaceChildren(isOpen ? h("div", { className: "path" }, state.git.repo) : "", h("button", { type: "button", onclick: () => { error.textContent = ""; body.replaceChildren(); void look({ folder: undefined }); } }, "Try again"));
    }
  };
  const tick = (label: string, checked: boolean, onchange: (on: boolean) => void) => {
    const box = h("input", { type: "checkbox", checked });
    box.onchange = () => onchange(box.checked);
    return h("label", { className: "checkbox" }, box, label);
  };
  const show = (found: PublishPlan) => {
    plan = found;
    const { repo, web, folder, isNew, visibility, signer, conflicts, outgoing, incoming, replaces } = found;
    const folderInput = h("input", { value: folder, spellcheck: false });
    folderInput.onchange = () => { error.textContent = ""; void look({ folder: folderInput.value }); };
    let accepted = !replaces, isSigning = false;
    const button = submit(), ready = () => { button.disabled = !accepted || isSigning || conflicts.length > 0 || (!outgoing.length && !incoming.length && !isNew); };
    button.textContent = replaces ? "Replace it" : !outgoing.length && incoming.length ? "Get the changes" : "Publish";
    const icon = visibility === "public" ? "🌍 Public" : visibility === "private" ? "🔒 Private" : "❔ Public or private: check it on its site";
    const signed = h("div", { className: "signer" });
    const editSigner = () => {
      const { content, values, email } = signerFields(signer ?? { name: "", email: "" });
      const why = h("p", { className: "form-error", role: "alert" }, isRefusedEmail ? error.textContent! : "");
      if (isRefusedEmail) error.textContent = "";
      const saveSigner = () => void (async () => {
        try { await api("tool/git", values()); }
        catch (e) { why.textContent = (e as Error).message; return; }
        isRefusedEmail = false;
        await look();
      })();
      isSigning = true;
      ready();
      signed.replaceChildren(h("fieldset", {}, h("legend", {}, "Who signs the changes"), why, ...content, h("button", { type: "button", onclick: saveSigner }, "Sign with these")));
      if (isRefusedEmail) { email.focus(); email.select(); }
    };
    if (signer) signed.append(h("p", {}, "Signed ", h("strong", {}, `${signer.name} <${signer.email}>`), " ", h("button", { type: "button", onclick: editSigner }, "Change…")),
      h("p", { className: "hint" }, "Every reader of the repo sees this name and this email."));
    const nothing = !outgoing.length && !incoming.length && !conflicts.length;
    body.replaceChildren(h("div", {},
      h("p", {}, h("strong", {}, icon), ` · ${repo}`, web !== undefined && " ", web !== undefined && h("a", { href: web, target: "_blank", rel: "noreferrer" }, "Open")),
      visibility === "public" && h("p", { className: "banner" }, "Anyone can read what you publish here. What was published once stays in the history of the repo, even if you remove it later."),
      folder !== "" && (isNew ? field("Folder in the repo", folderInput) : h("p", { className: "hint" }, `In the folder ${folder}`)),
      replaces && h("div", { className: "banner" }, h("p", {}, `The repo already has a world ${folder ? `in the folder ${folder}` : "there"}, which was not published from here. Publishing replaces it with this one. The former one stays in the history of the repo.`),
        tick("Replace it", false, (on) => { accepted = on; ready(); })),
      (found.botCount > 0 || found.draftCount > 0 || found.notesCount > 0) && h("div", { className: "row" },
        found.botCount > 0 && tick(`With the bots (${found.botCount})`, found.bots, (on) => void look({ bots: on })),
        found.draftCount > 0 && tick(`With the drafts (${found.draftCount})`, found.drafts, (on) => void look({ drafts: on })),
        found.notesCount > 0 && tick(`With the private notes (${found.notesCount})`, found.notes, (on) => void look({ notes: on }))),
      found.toDrafts.length > 0 && h("div", { className: "banner" }, h("p", {}, "These cards have a link to a draft. The draft does not go there, but the words of the link and the name of its file do. To keep them for you, tick “Only for me” on the link:"), messageList(found.toDrafts)),
      found.notesCount > 0 && found.notes && visibility !== "private" && h("p", { className: "banner" }, "Your private notes and the links that are only for you go with it: anyone who can open the repo can read them."),
      conflicts.length > 0 && h("div", { className: "banner" },
        h("p", {}, "These files changed both here and in the repo, and cannot be put together. Nothing was sent, and nothing changes here:"),
        messageList(conflicts.map(label)),
        h("p", {}, "Make the same change on one side, or send yours: the version of the repo then stays only in its history."),
        h("button", { type: "button", onclick: () => void look({ keepMine: true }) }, "Take mine for these files")),
      nothing && h("p", {}, "Everything is already there."),
      found.readme === "ours" && h("p", { className: "hint" }, "README.md is made from the page of the world. The page leaves out what you did not choose, but the cards are published too: anyone who can open the repo can read their secrets."),
      found.readme === "incomplete" && h("p", { className: "hint" }, "README.md stays as it is: the page of the world has a card or a bot that is not here. Open World, Page of the world to see which."),
      found.readme === "theirs" && h("p", { className: "hint" }, "The repo has a README.md that you wrote or changed there. It stays as it is. To have the page of the world in its place, remove it there first."),
      list("Goes to the repo", outgoing), list("Comes from the repo, changed there since", incoming),
      incoming.length > 0 && h("p", { className: "hint" }, "Your world is backed up before it changes."),
      outgoing.length > 0 && field("What changed, for the history (optional)", note),
      outgoing.length > 0 && signed,
      h("p", { className: "hint" }, `Not sent: the trash can, the backups and the exports${!found.bots && found.botCount ? ", nor the bots" : ""}${!found.drafts && found.draftCount ? ", nor the drafts" : ""}${!found.notes && found.notesCount ? ", nor the private notes" : ""}.`)));
    ready();
    if (outgoing.length && (!signer || isRefusedEmail)) editSigner();
  };
  for (;;) {
    const answer = choose(`Publish ${name}`, [{ label: "Publish", value: true }], error, body);
    void look();
    if (!await answer) return void looks++;
    const sent = plan;
    if (!sent) continue;
    toast("Publishing…");
    try {
      return await whileSending(`world ${root}`, async () => {
        const { folder, bots, drafts, notes } = sent;
        const done = await ofIt<PublishResult>("publish", { options: { ...(folder && { folder }), bots, drafts, notes, ...(options.keepMine && { keepMine: true }) }, id: sent.id, note: note.value });
        if (done.received && isOpen) { await refresh(); renderEditor(); }
        if (worldsOpen) await loadWorlds(true);
        return toast([done.sent && `${countOf(done.sent, "file")} sent`, done.received && `${countOf(done.received, "file")} received`].filter(Boolean).join(", ") || "Everything is already there");
      }, sent.outgoing.length || !sent.incoming.length ? "Publishing…" : "Getting the changes…");
    } catch (e) {
      error.textContent = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message;
      isRefusedEmail = e instanceof ApiError && e.reason === "email";
    }
  }
}

// --- The page of the world ---

/** Enough for a map that one can read, and small enough for a page. */
const MAX_PICTURE = 1600;
async function toJpeg(file: File, most = MAX_PICTURE, quality = 0.88): Promise<string> {
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); }
  catch { throw new Error(`${file.name} is not an image that can be read. Use a PNG, a JPEG or a WebP.`); }
  const scale = Math.min(1, most / image.width, most / image.height);
  const canvas = h("canvas", { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) }), context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; // a JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL("image/jpeg", quality).split(",")[1]!;
}

const isSecret = (path: string) => [path, ...ancestorsOf(path)].some((p) => { const card = cardAt(p); return card !== undefined && tagsOf(card).some((t) => sameTag(t, "secret")); });

/** A page for readers, made of what the author chooses. The choices are saved as they are made. */
async function worldPage() {
  if (!await settleUnsaved("Go on without them", "Only what is saved can go on the page. These changes cannot:")) return;
  let { choices, hash } = await api<PageView>("page", {});
  const source: PageSource = {
    name: state.name,
    cards: state.cards.map((c) => ({ path: c.path, name: nameOf(c), summary: String(value(c, "summary") ?? ""), label: typeOf(tagsOf(c)).label })),
    bots: state.bots.map((b) => ({ file: b.file, name: botName(b), notes: botText(b, "creator_notes"), hasImage: b.image !== undefined })),
  };
  const error = h("p", { className: "form-error", role: "alert" }), form = h("div", { className: "page-form" }), view = h("div", { className: "page-view" });

  let timer = 0, isChanged = false, saving = Promise.resolve();
  const saveNow = () => {
    clearTimeout(timer);
    return saving = saving.then(async () => {
      if (!isChanged) return;
      isChanged = false;
      try { ({ hash } = await api<PageView>("page/save", { hash, choices })); error.textContent = ""; }
      catch (e) { isChanged = true; error.textContent = `Not saved: ${e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message}`; }
    });
  };
  const show = () => {
    const html = toHtml(pageBlocks(choices, source), {
      missing: "show", address: ({ file, bot }) => file !== undefined ? pictureUrl(file) : bot !== undefined ? imageUrl(botAt(bot)!) : undefined,
    });
    // Its text is escaped, and this document runs no script.
    const { body } = new DOMParser().parseFromString(html, "text/html");
    for (const a of body.querySelectorAll("a")) Object.assign(a, { target: "_blank", rel: "noreferrer" });
    // Made again here: the online demo has no server, and gives the address itself.
    for (const img of body.querySelectorAll("img")) img.replaceWith(h("img", { src: img.getAttribute("src")!, alt: img.alt }));
    view.replaceChildren(...body.childNodes);
  };
  const changed = () => { isChanged = true; clearTimeout(timer); timer = window.setTimeout(() => void saveNow(), 500); show(); };
  /** Draws the form again, and gives the focus back to the button that was used. */
  const redraw = (focus = "") => { changed(); render(); if (focus) form.querySelector<HTMLElement>(`[data-key="${CSS.escape(focus)}"]`)?.focus(); };
  const button = (label: string, key: string, onclick: () => unknown, props: Partial<HTMLButtonElement> = {}) => {
    const b = h("button", { type: "button", onclick: () => void attempt(async () => { await onclick(); }), ...props }, label);
    b.dataset.key = key;
    return b;
  };

  const pictureField = (key: string, name: string, now: Picture | undefined, set: (next: Picture | undefined) => void, own?: string, ofCard?: CardView): HTMLElement => {
    const input = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/*", hidden: true });
    const change = async (next: Picture | undefined) => {
      set(next);
      redraw(`${key} choose`);
      if (typeof now !== "string") return;
      await saveNow(); // first, so that the page never names a file that is gone
      if (!isChanged) await api("page/picture/remove", { file: now });
    };
    input.onchange = () => void attempt(async () => {
      const chosen = input.files?.[0];
      if (chosen) await add(chosen);
    });
    const add = async (file: File) => change((await api<{ file: string }>("page/picture/add", { name, jpeg: await toJpeg(file) })).file);
    // A copy, as large as a page needs: another image on the card later could give something away.
    const takeOwn = async (card: CardView) => add(new File([await (await fetch(cardImageUrl(card))).blob()], `The image of ${name}`));
    const shown = typeof now === "string" ? pictureUrl(now) : now ? own : undefined;
    return h("div", { className: "page-picture" },
      shown !== undefined && h("img", { src: shown, alt: "" }),
      now === true && shown === undefined && h("span", { className: "hint" }, "A text keeps its place."),
      button(shown !== undefined ? "Another picture…" : now ? "Choose the picture…" : "Add a picture…", `${key} choose`, () => input.click()),
      ofCard?.image !== undefined && typeof now !== "string" && button("Its own image", `${key} own`, () => takeOwn(ofCard)),
      now === undefined ? button(own !== undefined ? "Its own image" : "Only keep its place", `${key} place`, () => change(true)) : button("Without", `${key} without`, () => change(undefined)),
      input);
  };
  const box = (text: string, rows: number, placeholder: string, set: (text: string) => void) => {
    const area = h("textarea", { value: text, rows, placeholder });
    area.oninput = () => { set(area.value); changed(); };
    return area;
  };
  const move = <T>(list: T[], from: number, to: number) => { const next = [...list]; [next[from], next[to]] = [next[to]!, next[from]!]; return next; };
  const arrows = (key: string, name: string, at: number, count: number, go: (to: number) => void) => [
    button("↑", `${key} up`, () => { go(at - 1); redraw(`${key} ${at === 1 ? "down" : "up"}`); }, { className: "icon", disabled: at === 0, ariaLabel: `Move ${name} up`, title: "Move up" }),
    button("↓", `${key} down`, () => { go(at + 1); redraw(`${key} ${at === count - 2 ? "up" : "down"}`); }, { className: "icon", disabled: at === count - 1, ariaLabel: `Move ${name} down`, title: "Move down" }),
  ];
  const keyOf = (item: PageItem) => item.bot !== undefined ? `bot ${item.bot}` : `card ${item.card}`;
  const drop = async (item: PageItem) => {
    choices.items = choices.items.filter((i) => i !== item);
    redraw();
    if (typeof item.picture !== "string") return;
    await saveNow();
    if (!isChanged) await api("page/picture/remove", { file: item.picture });
  };
  /** The text of a card or a bot, to start from. */
  const textFor = (item: PageItem) => {
    const bot = botAt(item.bot), card = cardAt(item.card);
    return bot ? forReaders(botText(bot, "description"), botName(bot)) : card ? forReaders(withoutEmptyHeadings(card.body)) : "";
  };
  const fromCard = (key: string, text: string, isEmpty: boolean, set: (text: string) => void) => isEmpty && text !== ""
    && button(key.startsWith("bot") ? "Start from its description" : "Start from the text of the card", `${key} text`, () => { set(text); redraw(); toast("This text was written for the AI. Read it again, and take out what a reader should not know."); });

  let isPicking = !choices.items.length;
  const picker = () => {
    const tick = (item: PageItem, label: string) => {
      const there = choices.items.find((i) => keyOf(i) === keyOf(item)), input = h("input", { type: "checkbox", checked: there !== undefined });
      input.dataset.key = `pick ${keyOf(item)}`;
      input.onchange = () => void attempt(async () => {
        if (there) await drop(there);
        else { choices.items = [...choices.items, { ...item, ...(item.bot !== undefined && { picture: true }) }]; redraw(); }
        form.querySelector<HTMLElement>(`[data-key="${CSS.escape(`pick ${keyOf(item)}`)}"]`)?.focus();
      });
      return h("label", { className: "checkbox" }, input, label);
    };
    const cards = state.cards.filter((c) => c.path !== WORLD_CARD), isKept = (c: CardView) => isDraft(c.path) || isOff(c) || isSecret(c.path);
    const list = (some: CardView[]) => {
      const groups = new Map<string, CardView[]>();
      for (const c of [...some].sort((a, b) => typeOf(tagsOf(a)).rank - typeOf(tagsOf(b)).rank || nameOf(a).localeCompare(nameOf(b)))) groups.set(typeOf(tagsOf(c)).label, [...groups.get(typeOf(tagsOf(c)).label) ?? [], c]);
      return [...groups].map(([label, of]) => h("fieldset", {}, h("legend", {}, label), ...of.map((c) => tick({ card: c.path }, `${iconOf(c)} ${nameOf(c)}`))));
    };
    const kept = cards.filter(isKept), open = cards.filter((c) => !isKept(c));
    const details = h("details", { open: isPicking }, h("summary", {}, "Choose what goes on the page"),
      h("div", { className: "page-pick" },
        state.bots.length > 0 && h("fieldset", {}, h("legend", {}, "Bots"), ...state.bots.map((b) => tick({ bot: b.file }, `💬 ${botName(b)}`))),
        ...list(open),
        kept.length > 0 && h("details", { open: kept.some((c) => choices.items.some((i) => i.card === c.path)) }, h("summary", {}, `Secrets, drafts and cards that are off (${kept.length})`),
          h("p", { className: "hint" }, "Readers would see them."), ...list(kept))));
    details.ontoggle = () => { isPicking = details.open; };
    return details;
  };

  const render = () => {
    const title = h("input", { value: choices.title ?? "", placeholder: state.name });
    title.oninput = () => { choices.title = title.value; changed(); };
    const world = cardAt(WORLD_CARD), start = world ? forReaders(withoutEmptyHeadings(world.body)) : "";
    const headings = headingsOf(choices, source), gone = choices.items.filter((i) => !resolve(i, source));
    const inGroup = (heading: string) => choices.items.filter((i) => resolve(i, source)?.heading === heading);
    const tick = (label: string, checked: boolean, set: (on: boolean) => void) => { const input = h("input", { type: "checkbox", checked }); input.onchange = () => { set(input.checked); changed(); }; return h("label", { className: "checkbox" }, input, label); };
    form.replaceChildren(
      field("Title", title),
      h("div", { className: "field" }, h("label", {}, "Introduction"),
        box(choices.intro ?? "", 4, "What a reader should know first", (text) => { choices.intro = text; }),
        fromCard("card", start, !choices.intro?.trim(), (text) => { choices.intro = text; })),
      h("div", { className: "field" }, h("span", {}, "Map, or another picture of the world"), pictureField("map", `map ${state.name}`, choices.picture, (next) => { choices.picture = next; })),
      picker(),
      ...headings.map((heading, at) => {
        const group = inGroup(heading), name = h("input", { value: choices.headings?.[heading] ?? "", placeholder: heading, ariaLabel: `Heading: ${heading}` });
        name.oninput = () => { choices.headings = { ...choices.headings, [heading]: name.value }; changed(); };
        return h("section", {},
          h("div", { className: "with-button" }, name, ...arrows(`group ${heading}`, heading, at, headings.length, (to) => { choices.items = [...move(headings, at, to).flatMap(inGroup), ...gone]; })),
          ...group.map((item, n) => {
            const key = keyOf(item), { name: itemName, usual } = resolve(item, source)!, bot = botAt(item.bot);
            const swap = (to: number) => { choices.items = move(choices.items, choices.items.indexOf(item), choices.items.indexOf(group[to]!)); };
            return h("div", { className: "page-item" },
              h("div", { className: "with-button" }, h("strong", {}, itemName), ...arrows(key, itemName, n, group.length, swap),
                button("✕", `${key} drop`, () => drop(item), { className: "icon", title: "Take it off the page", ariaLabel: `Take ${itemName} off the page` })),
              box(item.text ?? "", 3, usual || "A few words for the readers", (text) => { item.text = text; }),
              fromCard(key, textFor(item), !item.text?.trim(), (text) => { item.text = text; }),
              pictureField(key, itemName, item.picture, (next) => { item.picture = next; }, bot?.image !== undefined ? imageUrl(bot) : undefined, cardAt(item.card)));
          }));
      }),
      ...gone.map((item) => h("p", { className: "hint" }, `No longer in the world, so not on the page: ${item.card ?? item.bot} `, button("Forget it", keyOf(item), () => drop(item)))),
      tick("With a link to Lore Builder at the bottom", !choices.noCredit, (on) => { choices.noCredit = !on; }),
      ...(state.git.repo !== "" ? [tick("Make it the README of this world on git, at the next Publish", choices.readme === true, (on) => { choices.readme = on; })] : []));
  };

  const copy = async (what: "HTML" | "Markdown") => {
    await saveNow();
    const blocks = pageBlocks(choices, source), count = blocks.filter((b) => b.kind === "picture").length;
    if (await copyText((what === "HTML" ? toHtml : toMarkdown)(blocks, TO_ADD), `the ${what}`)) toast(`The ${what} is copied.${count ? ` Add ${count === 1 ? "the picture" : `the ${count} pictures`} on the site, in place of each [Image: …].` : ""}`);
  };
  const download = async () => {
    await saveNow();
    if (isChanged) return;
    downloadFile(pageFileName(state.name), (await api<{ html: string }>("page/file", {})).html, "text/html");
    const missing = pageBlocks(choices, source).filter((b) => b.kind === "picture" && b.file === undefined && b.bot === undefined).length;
    toast(`The page is downloaded, with its pictures inside.${missing ? ` ${countOf(missing, "picture")} to add still: ${missing === 1 ? "its place does" : "their places do"} not show there.` : ""}`);
  };

  render();
  show();
  form.onkeydown = (e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }; // it would close the window
  const dialog = $<HTMLDialogElement>("dialog");
  dialog.classList.add("wide");
  let isPublishing = false;
  await choose("Page of the world", [{ label: "Close", value: true }],
    h("p", { className: "hint" }, "A page that presents your world to readers. Only what you choose goes on it. Your choices are saved as you make them."), error,
    h("div", { className: "page-maker" }, form, view),
    h("div", { className: "actions" }, button("Copy the HTML", "html", () => copy("HTML")), button("Copy the Markdown", "markdown", () => copy("Markdown")), button("Download the page", "file", download),
      state.git.library !== "" && state.ai.canSetUp && button("Publish to my library…", "publish", () => { isPublishing = true; dismiss(); })));
  dialog.classList.remove("wide");
  await saveNow();
  if (isChanged) toast(error.textContent ?? "");
  else if (isPublishing) await publishPage(state.root, state.name);
}

// --- The map of the world ---

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>, ...children: (Node | string)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, v] of Object.entries(attributes)) el.setAttribute(name, String(v));
  el.append(...children);
  return el;
}

/** The cards as balls, with a line between two when one names the other. Only to look at: a click opens the card. */
async function worldMap() {
  const cards = state.cards.filter((c) => c.path !== WORLD_CARD), at = new Map(cards.map((c, i) => [c.path, i])), find = nameFinder();
  if (!cards.length) return toast("This world has no card yet.");
  const named = cards.map((c) => find(textsOf(c)).flatMap((path) => { const i = at.get(path); return i === undefined || path === c.path ? [] : [i]; }));
  const naming = cards.map(() => [] as number[]);
  named.forEach((to, i) => to.forEach((j) => naming[j]!.push(i)));
  const parents = cards.map((c) => at.get(parentOf(c.path) ?? ""));
  // First the links that are written, then one line for two cards that name each other. A dashed one from a card to those inside it.
  const links = cards.map((c) => [...linksIn(c), ...secretLinksOf(c)].flatMap((l) => { const j = at.get(l.to); return j === undefined || l.to === c.path ? [] : [{ j, text: l.text.trim() }]; }));
  const lines: (Pull & { isInside: boolean; words?: string[] })[] = [];
  links.forEach((of, i) => of.forEach(({ j, text }) => {
    const line = lines.find((l) => (l.a === i && l.b === j) || (l.a === j && l.b === i));
    const words = `${nameOf(cards[i]!)} → ${nameOf(cards[j]!)}${text && `: ${text}`}`;
    if (!line) lines.push({ a: i, b: j, pull: 1, isInside: false, words: [words] });
    else line.words!.push(words);
  }));
  const isLinked = new Set(lines.flatMap(({ a, b }) => [`${a} ${b}`, `${b} ${a}`]));
  lines.push(...named.flatMap((to, i) => to.filter((j) => (i < j || !named[j]!.includes(i)) && !isLinked.has(`${i} ${j}`)).map((j) => ({ a: i, b: j, pull: 1, isInside: false }))));
  const joined = new Set(lines.flatMap(({ a, b }) => [`${a} ${b}`, `${b} ${a}`]));
  parents.forEach((p, i) => { if (p !== undefined && !joined.has(`${p} ${i}`)) lines.push({ a: p, b: i, pull: 0.6, isInside: true }); });

  const points = layOut(cards.length, lines), names = cards.map(nameOf), sizes = naming.map((n) => 13 + Math.min(13, 3 * Math.sqrt(n.length)));
  const near = cards.map((_, i) => new Set([i])), byWeight = cards.map((_, i) => i).sort((i, j) => naming[j]!.length - naming[i]!.length);
  for (const { a, b } of lines) { near[a]!.add(b); near[b]!.add(a); }
  const open = (i: number) => { dismiss(); select(cards[i]!.path); };

  const strokes = lines.map(({ isInside, words }) => svg("line", { class: isInside ? "inside" : words ? "written" : "" }));
  // The words of a link are under the map, when one points at it or at one of its cards. A wide line that nobody sees makes it easy to point at.
  const said = h("div", { className: "map-words" }), tell = (words: string[]) => said.replaceChildren(...words.map((w) => h("p", {}, w)));
  const wide = lines.map(({ words }, i) => {
    if (!words) return undefined;
    const line = svg("line", { class: "wide-line" });
    line.onpointerenter = () => { if (drag?.isMoving) return; strokes[i]!.classList.add("near"); tell(words); };
    line.onpointerleave = () => { strokes[i]!.classList.remove("near"); tell([]); };
    return line;
  });
  const balls = cards.map((c, i) => {
    const type = typeOf(tagsOf(c)), circle = svg("circle", {}), icon = svg("text", { class: "icon-of" }, type.icon), label = svg("text", { class: "name" }, names[i]!);
    circle.style.setProperty("--hue", String(type.rank * 47 % 360));
    const g = svg("g", { class: `ball${isEnabled(c) && !offBy(c.path) ? "" : " off"}${c.path === openPath ? " open" : ""}` }, svg("title", {}, names[i]!), circle, icon, label);
    g.onpointerenter = () => show(i);
    g.onpointerleave = () => show();
    return { g, circle, icon, label };
  });
  const picture = svg("svg", { class: "map", role: "img", "aria-label": `${countOf(cards.length, "card")} and what links them. The same is in the list below.` }, ...strokes, ...wide.flatMap((l) => l ?? []), ...balls.map((b) => b.g));

  /** Of the names, once they are on the screen. */
  const widths: number[] = [];
  let zoom = 1, left = 0, top = 0, pointed: number | undefined;
  /** Puts everything in its place. The names keep their size, and one that would cover another is left out. */
  const draw = () => {
    const { width, height } = picture.getBoundingClientRect(), taken: [number, number, number, number][] = [], scale = Math.min(1.6, Math.max(0.45, Math.sqrt(zoom)));
    const place = points.map(({ x, y }) => ({ x: x * zoom + left, y: y * zoom + top }));
    lines.forEach(({ a, b }, i) => { const p = place[a]!, q = place[b]!; for (const [k, v] of Object.entries({ x1: p.x, y1: p.y, x2: q.x, y2: q.y })) { strokes[i]!.setAttribute(k, v.toFixed(1)); wide[i]?.setAttribute(k, v.toFixed(1)); } });
    const first = pointed === undefined ? [] : [pointed, ...near[pointed]!];
    for (const i of new Set([...first, ...byWeight])) {
      const { g, circle, icon, label } = balls[i]!, { x, y } = place[i]!, r = sizes[i]! * scale, half = (widths[i] ||= label.getComputedTextLength()) / 2 + 3;
      g.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      circle.setAttribute("r", r.toFixed(1));
      icon.style.fontSize = `${r.toFixed(1)}px`;
      label.setAttribute("y", (r + 13).toFixed(1));
      const box: typeof taken[number] = [x - half, y + r + 2, x + half, y + r + 17], isSeen = x > 0 && x < width && y > 0 && y < height;
      // The names of the cards that count most may go over a ball, the others not.
      const coversBall = byWeight.indexOf(i) > 11 && !first.includes(i) && place.some((p, j) => j !== i && Math.abs(p.x - x) < half + 4 && p.y > box[1] - 4 && p.y < box[3] + 4);
      const isFree = isSeen && !coversBall && (i === pointed || !taken.some((t) => t[0] < box[2] && box[0] < t[2] && t[1] < box[3] && box[1] < t[3]));
      if (isFree) taken.push(box);
      label.style.display = isFree ? "" : "none";
    }
  };
  const show = (i?: number) => {
    if (drag?.isMoving) return;
    pointed = i;
    picture.classList.toggle("pointing", i !== undefined);
    balls.forEach(({ g }, j) => g.classList.toggle("near", i !== undefined && near[i]!.has(j)));
    lines.forEach(({ a, b }, j) => strokes[j]!.classList.toggle("near", a === i || b === i));
    tell(lines.flatMap(({ a, b, words }) => (words && (a === i || b === i) ? words : [])));
    draw();
  };
  const fit = () => {
    const { width, height } = picture.getBoundingClientRect(), xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    zoom = Math.min(1.5, Math.max(40, width - 110) / (x2 - x1 || 1), Math.max(40, height - 80) / (y2 - y1 || 1));
    left = width / 2 - (x1 + x2) / 2 * zoom;
    top = height / 2 - (y1 + y2) / 2 * zoom - 6;
    draw();
  };
  const zoomBy = (by: number, x = picture.clientWidth / 2, y = picture.clientHeight / 2) => {
    const next = Math.min(4, Math.max(0.05, zoom * by));
    left = x - (x - left) * next / zoom;
    top = y - (y - top) * next / zoom;
    zoom = next;
    draw();
  };
  let drag: { x: number; y: number; isMoving: boolean; ball?: number } | undefined;
  picture.addEventListener("wheel", (e) => { e.preventDefault(); const r = picture.getBoundingClientRect(); zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX - r.x, e.clientY - r.y); }, { passive: false });
  picture.onpointerdown = (e) => {
    if (e.button) return;
    const ball = balls.findIndex((b) => b.g.contains(e.target as Node));
    drag = { x: e.clientX, y: e.clientY, isMoving: false, ...(ball >= 0 && { ball }) };
    picture.setPointerCapture(e.pointerId);
  };
  picture.onpointermove = (e) => {
    if (!drag) return;
    const x = e.clientX - drag.x, y = e.clientY - drag.y;
    if (!drag.isMoving && Math.hypot(x, y) < 5) return;
    Object.assign(drag, { x: e.clientX, y: e.clientY, isMoving: true });
    left += x;
    top += y;
    draw();
  };
  picture.onpointerup = () => { const { isMoving, ball } = drag ?? {}; drag = undefined; if (!isMoving && ball !== undefined) open(ball); };
  picture.onpointercancel = () => { drag = undefined; };

  const button = (i: number) => h("button", { type: "button", className: "link", onclick: () => open(i) }, `${iconOf(cards[i]!)} ${names[i]}`);
  const alone = near.flatMap((n, i) => (n.size === 1 ? [i] : [])), unnamed = naming.flatMap((n, i) => (n.length ? [] : [i])).length;
  const tool = (text: string, label: string, onclick: () => void) => h("button", { type: "button", title: label, ariaLabel: label, onclick }, text);
  const dialog = $<HTMLDialogElement>("dialog");
  dialog.classList.add("wide", "with-map");
  const closed = choose("Map of the world", [{ label: "Close", value: true }],
    h("p", { className: "hint" }, "A thick line between two cards: a link that you wrote, point at it to read it. A thin line: one names the other. A dashed line: one is inside the other. The more cards name it, the bigger the ball. Click one to open its card."),
    h("div", { className: "map-frame" }, picture, said, h("div", { className: "map-tools" }, tool("+", "Closer", () => zoomBy(1.4)), tool("−", "Further", () => zoomBy(1 / 1.4)), tool("⤢", "See all", fit))),
    h("p", { className: "hint" }, `${countOf(cards.length, "card")}. ${unnamed ? `${unnamed} of them ${unnamed > 1 ? "are" : "is"} named by no other card.` : "Each one is named by another."}${alone.length ? ` ${alone.length} without any line ${alone.length > 1 ? "are" : "is"} at the bottom.` : ""}`),
    h("details", {}, h("summary", {}, "The same as a list"), h("ul", { className: "map-list" }, ...cards.map((_, i) => h("li", {}, button(i),
      ...(named[i]!.length ? [" names ", ...named[i]!.flatMap((j, n) => [n ? ", " : "", button(j)])] : [" names no other card"]), naming[i]!.length ? "" : ", and none names it", ...links[i]!.flatMap(({ j, text }) => [". Link to ", button(j), text && `: ${text}`]))))));
  fit();
  const watch = new ResizeObserver(() => fit());
  watch.observe(picture);
  await closed;
  watch.disconnect();
  dialog.classList.remove("wide", "with-map");
}

// --- Writing with AI ---

/** Whether AI is set up. If not, says what it would do here, and how to set it up. */
async function hasAi(title: string, what: string): Promise<boolean> {
  if (state.ai.ready) return true;
  const about = h("p", {}, `${what} It needs an API key from an AI provider, or a model on your own computer.`);
  if (!state.ai.canSetUp) await ask(title, "OK", about, h("p", {}, document.body.dataset.guest ?? "Set it up on the computer that runs Lore Builder: File, then Settings, then AI."));
  else if (await choose(title, [{ label: "Set up AI", value: true }, { label: "Not now", value: false }], about)) await openSettings("AI");
  return false;
}

/** Asks for a text, shows it next to the current one, and puts it in the form if the user takes it. Nothing is saved. */
async function writeWithAi(card: CardView) {
  if (!await hasAi("Write with AI", "Describe your idea in one sentence, and AI drafts the card for you.")) return;
  const { path } = card, text = bodyOf(card), isEmpty = !withoutEmptyHeadings(text).trim();
  // As with "Insert sections": those of its type that it does not have yet are written too.
  const hasSections = path !== WORLD_CARD && headingsToFill(text, tagsOf(card)).length > 0, toSort = hasSections && beforeHeadings(text) !== "";
  const organize = h("input", { type: "checkbox", checked: hasSections }), language = languageInput("Language", state.language);
  const draft = drafts.get(path), edit = draft && { fields: draft.fields, body: draft.body };
  let idea: HTMLTextAreaElement | undefined;
  const contextNow = () => api<AiContext>("ai/context", { path, edit, idea: idea?.value, sections: organize.checked });
  const context = await contextNow();
  dismiss();

  const dialog = $<HTMLDialogElement>("dialog"), error = h("p", { className: "form-error", role: "alert" });
  const box = h("textarea", { rows: 2, required: !toSort, autofocus: true, value: isEmpty ? String(value(card, "summary") ?? "") : "",
    placeholder: isEmpty ? "A retired smuggler who now teaches children to swim" : toSort ? "Optional: shorter, and give them a secret" : "Shorter, and give them a secret" });
  const sent = h("pre", {}, context.text), sentSize = h("summary"), showSent = ({ names, mentioned, text: all, tokens }: AiContext) => {
    sent.textContent = all;
    sentSize.textContent = `Sent to your AI provider: what you write above, ${mentioned.length ? "" : "and "}${listed(names)}${mentioned.length ? `, and a few words on ${listed(mentioned)}` : ""} (~${tokens} tokens)`;
  };
  showSent(context);
  idea = box;
  // A card that the request names goes along too.
  let ideaTimer = 0;
  box.oninput = () => {
    clearTimeout(ideaTimer);
    ideaTimer = window.setTimeout(() => void attempt(async () => { if (box.isConnected) showSent(await contextNow()); }), 400);
  };
  organize.onchange = () => {
    box.required = !(toSort && organize.checked); // sorting the text is a request by itself
    if (toSort) box.placeholder = `${box.required ? "S" : "Optional: s"}horter, and give them a secret`;
    void attempt(async () => showSent(await contextNow()));
  };
  const suggestion = h("textarea", { id: "suggestion", rows: 12 }), size = h("span", { className: "mark" }), note = h("p", { className: "hint" });
  const countSize = () => { size.textContent = `~${tokensOf(suggestion.value)} tokens${tokensOf(suggestion.value) > state.maxTokens ? `, over the limit of ${state.maxTokens}` : ""}`; };
  suggestion.oninput = countSize;
  const versions = h("div", { className: "versions", hidden: true },
    h("div", { className: "version" }, h("div", { className: "bot-label" }, h("span", { className: "name" }, "Now")), h("pre", {}, text.trim() || "(empty)")),
    h("div", { className: "version" }, h("div", { className: "bot-label" }, h("label", { htmlFor: suggestion.id }, "Suggestion, which you can edit"), size), suggestion));
  const write = h("button", { className: "primary push" }, "Write"), use = h("button", { type: "button", className: "primary push", hidden: true }, "Use this");
  const cancel = h("button", { type: "button" }, "Cancel");
  // What goes with the text. Only what is ticked is taken, and it stays there for another try.
  const extras = h("fieldset", { className: "extras", hidden: true });
  const ticked = (kind: string) => [...extras.querySelectorAll<HTMLInputElement>(`input[name=${kind}]:checked`)];
  const extra = (kind: string, text: string, warning?: string) => h("label", { className: "checkbox" }, h("input", { type: "checkbox", name: kind, value: text }), text,
    warning && h("span", { className: "warning" }, `⚠ ${warning}`));
  const showExtras = ({ summary, keys }: Suggestion) => {
    const kept = (kind: string) => ticked(kind).map((input) => input.parentElement!), oldSummary = kept("summary"), oldKeys = kept("key");
    const had = new Set(ticked("key").map((input) => input.value.toLowerCase()));
    const summaries = oldSummary.length ? oldSummary : summary && isListed(current(card)) ? [extra("summary", summary)] : [];
    const words = [...oldKeys, ...keys.filter((k) => !had.has(k.key.toLowerCase())).map((k) => extra("key", k.key, k.warning))], now = value(current(card), "summary");
    extras.replaceChildren(h("legend", {}, "Tick what you also want"),
      ...(summaries.length ? [h("div", {}, h("span", { className: "name" }, "Short description"), ...summaries, now ? h("p", { className: "hint" }, `It replaces: ${String(now)}`) : "")] : []),
      ...(words.length ? [h("div", {}, h("span", { className: "name" }, "New keys, added to those of the card"), ...words)] : []));
    extras.hidden = !summaries.length && !words.length;
  };
  let running: AbortController | undefined;

  const close = () => { running?.abort(); dismiss = () => {}; dialog.classList.remove("wide"); dialog.close(); };
  dismiss = close;
  // Escape stops the request first, and does not throw away a suggestion that was paid for.
  dialog.oncancel = (e) => { e.preventDefault(); if (running) running.abort(); else if (versions.hidden) close(); };
  cancel.onclick = () => { if (running) running.abort(); else close(); };
  use.onclick = () => {
    const now = cardAt(path);
    if (!now) { error.textContent = "This card is no longer there. Copy the suggestion if you want to keep it."; return; }
    const [summary] = ticked("summary"), keys = ((value(now, "keys") as unknown[] | null) ?? []).map(String);
    const added = ticked("key").map((input) => input.value).filter((k) => !keys.some((old) => old.toLowerCase() === k.toLowerCase()));
    close();
    if (summary) change(now, "summary", summary.value);
    if (added.length) change(now, "keys", [...keys, ...added]);
    changeBody(now, suggestion.value.trim());
    if (openPath === path) renderEditor();
    toast("It is in the card, not saved yet. Save to keep it, or Revert to go back.");
  };
  const show = () => {
    const busy = running !== undefined, again = !versions.hidden;
    box.disabled = organize.disabled = suggestion.disabled = extras.disabled = write.disabled = use.disabled = busy;
    language.disable(busy);
    write.textContent = busy ? "Writing…" : again ? "Try again" : "Write";
    write.className = again ? "" : "primary push";
    use.hidden = !again;
    cancel.textContent = busy ? "Stop" : "Cancel";
  };
  const send = async () => {
    const mine = running = new AbortController();
    error.textContent = note.textContent = "";
    show();
    try {
      const result = await api<Suggestion>("ai/suggest", { path, edit, idea: box.value, sections: organize.checked, language: language.value() }, mine.signal);
      suggestion.value = result.text;
      versions.hidden = false;
      dialog.classList.add("wide");
      note.textContent = result.cut ? "The answer was cut before its end. Try again, or finish it yourself."
        : result.outside ? "The model left some text outside the sections. Try again, or move it yourself."
        : result.missing.length ? `The model wrote nothing for ${listed(result.missing)}. Try again, or add it yourself.` : "";
      showExtras(result);
      countSize();
    } catch (e) {
      if (!mine.signal.aborted) error.textContent = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message;
    }
    running = undefined;
    show();
  };
  dialog.replaceChildren(h("form", { onsubmit: (e: Event) => { e.preventDefault(); void send(); } },
    helpLink("ai.html#write-a-card"), h("h2", {}, `Write ${nameOf(card)} with AI`),
    field(isEmpty ? "Your idea" : "What to change", box),
    hasSections && h("label", { className: "checkbox" }, organize, "Organize into sections"),
    language.element,
    h("details", {}, sentSize, sent),
    versions, extras, note, error,
    h("div", { className: "actions" }, use, write, cancel)));
  dialog.showModal();
}

/** The same for a field of a bot. */
async function writeBotWithAi(file: string, key: string, label: string) {
  if (!await hasAi("Write with AI", "Describe how the chat starts in one sentence, and AI drafts it for you.")) return;
  const bot = botAt(file);
  if (!bot) return;
  const now = botText(bot, key).trim(), hasDescription = botText(bot, "description").trim() !== "", fields = botDrafts.get(file)?.fields, dialog = $<HTMLDialogElement>("dialog");
  const box = h("textarea", { rows: 2, required: now !== "" || !hasDescription, autofocus: true,
    placeholder: now ? "Shorter, and it starts at night" : `${hasDescription ? "Optional: t" : "T"}hey meet on the last ferry, in the fog` });
  const contextNow = () => api<AiContext>("ai/bot/context", { file, field: key, fields, idea: box.value });
  const sent = h("pre"), sentSize = h("summary"), showSent = ({ names, mentioned, text, tokens }: AiContext) => {
    sent.textContent = text;
    sentSize.textContent = `Sent to your AI provider: what you write above, ${mentioned.length ? "" : "and "}${listed(names)}${mentioned.length ? `, and a few words on ${listed(mentioned)}` : ""} (~${tokens} tokens)`;
  };
  showSent(await contextNow());
  dismiss();
  let ideaTimer = 0;
  box.oninput = () => {
    clearTimeout(ideaTimer);
    ideaTimer = window.setTimeout(() => void attempt(async () => { if (box.isConnected) showSent(await contextNow()); }), 400);
  };
  const error = h("p", { className: "form-error", role: "alert" }), note = h("p", { className: "hint" }), language = languageInput("Language", state.language);
  const suggestion = h("textarea", { id: "suggestion", rows: 12 }), size = h("span", { className: "mark" }), countSize = () => { size.textContent = `~${tokensOf(suggestion.value)} tokens`; };
  suggestion.oninput = countSize;
  const versions = h("div", { className: "versions", hidden: true },
    h("div", { className: "version" }, h("div", { className: "bot-label" }, h("span", { className: "name" }, "Now")), h("pre", {}, now || "(empty)")),
    h("div", { className: "version" }, h("div", { className: "bot-label" }, h("label", { htmlFor: suggestion.id }, "Suggestion, which you can edit"), size), suggestion));
  const write = h("button"), use = h("button", { type: "button", className: "primary push" }, "Use this"), cancel = h("button", { type: "button" });
  let running: AbortController | undefined;
  const show = () => {
    const busy = running !== undefined, again = !versions.hidden;
    box.disabled = suggestion.disabled = write.disabled = use.disabled = busy;
    language.disable(busy);
    write.textContent = busy ? "Writing…" : again ? "Try again" : "Write";
    write.className = again ? "" : "primary push";
    use.hidden = !again;
    cancel.textContent = busy ? "Stop" : "Cancel";
  };
  const close = () => { running?.abort(); dismiss = () => {}; dialog.classList.remove("wide"); dialog.close(); };
  dismiss = close;
  // As for a card: Escape does not throw away a suggestion that was paid for.
  dialog.oncancel = (e) => { e.preventDefault(); if (running) running.abort(); else if (versions.hidden) close(); };
  cancel.onclick = () => { if (running) running.abort(); else close(); };
  use.onclick = () => {
    if (!botAt(file)) { error.textContent = "This bot is no longer there. Copy the suggestion if you want to keep it."; return; }
    close();
    changeBot(file, key, suggestion.value.trim());
    if (openBot === file) renderEditor();
    toast("It is in the bot, not saved yet. Save to keep it, or Revert to go back.");
  };
  const send = async () => {
    const mine = running = new AbortController();
    error.textContent = note.textContent = "";
    show();
    try {
      const result = await api<BotSuggestion>("ai/bot/suggest", { file, field: key, fields, idea: box.value, language: language.value() }, mine.signal);
      suggestion.value = result.text;
      versions.hidden = false;
      dialog.classList.add("wide");
      note.textContent = result.cut ? "The answer was cut before its end. Try again, or finish it yourself." : "";
      countSize();
    } catch (e) {
      if (!mine.signal.aborted) error.textContent = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message;
    }
    running = undefined;
    show();
  };
  show();
  dialog.replaceChildren(h("form", { onsubmit: (e: Event) => { e.preventDefault(); void send(); } },
    helpLink("ai.html#start-a-chat"), h("h2", {}, `${label} of ${botName(bot)}, with AI`),
    field(now ? "What to change" : "Your idea", box), language.element,
    h("details", {}, sentSize, sent), versions, note, error,
    h("div", { className: "actions" }, use, write, cancel)));
  dialog.showModal();
}

// --- Learn from a chat ---

/** Reads a chat of SillyTavern with AI, or shows the proposals that wait for an answer. */
/** Without a file, it opens the proposals that wait, unless `isNew`. */
async function learnFromChat(file?: File, isNew = false) {
  if (!worldOpen()) throw new Error("This is a chat. Open the world it takes place in first, then drop it again.");
  if (!file && !isNew) {
    const waiting = await api<Proposals>("learn/proposals", {});
    if (waiting.open.length || waiting.stories.length || waiting.refused.length || waiting.hasLog) return showProposals(waiting);
  }
  if (!await hasAi("Learn from a chat", "AI reads a chat of SillyTavern, and proposes what your world should remember of it: new people and places, promises, what changed.")) return;
  if (!file) return chooseChat();
  if (file.size > MAX_FILE * 4) throw new Error("This chat is too large.");
  const chat = readChat(await file.text(), file.name);
  if (!chat) throw new Error("This is not a chat of SillyTavern in the JSONL format.");
  await readWithAi(chat);
}

/** The chat that was read last, until the page is closed: its text is not kept anywhere. */
let lastChat: { root: string; chat: Chat } | undefined;

async function chooseChat() {
  const input = h("input", { type: "file", accept: ".jsonl", hidden: true });
  input.onchange = () => void attempt(async () => { const file = input.files?.[0]; if (file) await learnFromChat(file); });
  await ask("Learn from a chat", "Close",
    h("p", {}, `AI reads a chat that takes place in ${state.name}, and proposes what the world should remember of it. You accept, change or refuse each proposal.`),
    h("p", {}, "In SillyTavern, open the menu at the bottom left, then Manage chat files. Next to the chat, click the icon to export it as JSONL."),
    h("p", { className: "hint" }, "You can also drop the file on this page. Nothing is sent before you see how much."),
    input, h("div", { className: "row" }, h("button", { type: "button", onclick: () => input.click() }, "Choose a file…"),
      state.hasExampleChat && h("button", { type: "button", onclick: () => void attempt(async () => {
        const { name, text } = await api<{ name: string; text: string }>("chat/example", {});
        await learnFromChat(new File([text], name));
      }) }, "Read the example chat…")));
}

const about = (n: number) => (n < 1000 ? n : Math.round(n / 100) * 100).toLocaleString();

/** Says what goes to the provider, then reads the chat part by part. */
async function readWithAi(chat: Chat) {
  dismiss();
  // Only what is read goes to the server: not the other versions of each message.
  const look = (from?: number) => api<LearnView>("learn/look", { chat, from, language: language.value(), replace: replace.checked });
  const replace = h("input", { type: "checkbox", checked: true }), replaceText = h("span"), replaceLine = h("label", { className: "checkbox" }, replace, replaceText);
  const whole = h("button", { type: "button", onclick: () => { from.value = "1"; again(); } }, "Read it all again");
  const language = languageInput("Language of the proposals", state.language);
  let view = await look();
  lastChat = { root: state.root, chat };
  const dialog = $<HTMLDialogElement>("dialog"), error = h("p", { className: "form-error", role: "alert" }), note = h("p", { role: "status" });
  const from = h("input", { type: "number", min: "1", max: String(view.messages), value: String(Math.min(view.from, view.messages)) });
  const size = h("p"), sent = h("pre"), read = h("button", { className: "primary push" }, "Read"), cancel = h("button", { type: "button" }, "Cancel");
  let running: AbortController | undefined, isNew = view.parts.length > 0, added = 0, small = 0, story = false;
  /** Set once the proposals are shown while the rest is read. */
  let behind: Reading | undefined, isOver = false;
  const see = h("button", { type: "button", hidden: true, onclick: () => {
    const mine = running;
    if (mine) {
      behind = { status: [note, error], stop: () => mine.abort(), isDone: () => isOver };
      running = undefined; // closing this window must not stop it
      note.textContent += BEHIND;
    }
    close();
    void attempt(async () => showProposals(undefined, behind));
  } }, "See the proposals");
  const show = () => {
    const busy = running !== undefined, total = view.parts.reduce((sum, p) => sum + p.tokens, 0);
    size.textContent = !isNew ? "You already read this chat to its end. To read some of it again, choose from which message."
      : `About ${about(total)} tokens will go to ${view.host}, in ${countOf(view.parts.length, "request")}, for the model ${view.model}. Its answers are added to that.`;
    sent.textContent = view.first;
    replaceLine.hidden = !isNew || !(view.waiting || view.refused);
    const old = [view.waiting && `${view.waiting} waiting`, view.refused && `${view.refused} refused`].filter(Boolean).join(" and ");
    replaceText.textContent = `Start afresh: forget the proposals that these messages gave before (${old})`;
    whole.hidden = !view.readUpTo || from.value === "1";
    from.disabled = replace.disabled = whole.disabled = busy;
    language.disable(busy);
    read.disabled = busy || !isNew;
    see.hidden = !added && !small && !story;
    see.textContent = busy ? "See the first ones" : "See the proposals";
    cancel.textContent = busy ? "Stop" : added || small || story ? "Close" : "Cancel";
  };
  let timer = 0;
  const again = () => {
    clearTimeout(timer);
    read.disabled = true;
    timer = window.setTimeout(() => void attempt(async () => {
      if (!from.checkValidity() || !dialog.contains(from)) return;
      view = await look(from.valueAsNumber || undefined);
      isNew = true;
      show();
    }), 400);
  };
  from.oninput = again;
  replace.onchange = again;
  language.element.addEventListener("change", again);
  const close = () => { running?.abort(); dismiss = () => {}; dialog.close(); };
  dismiss = close;
  dialog.oncancel = (e) => { e.preventDefault(); if (running) running.abort(); else close(); };
  cancel.onclick = () => { if (running) running.abort(); else close(); };
  const start = async () => {
    const mine = running = new AbortController(), parts = view.parts, isReplacing = replace.checked && view.waiting + view.refused > 0;
    let cut = 0, done = 0;
    error.textContent = "";
    show();
    try {
      for (const part of parts) {
        note.textContent = `Reading messages ${part.from} to ${part.to} of ${view.messages}…${parts.length > 1 ? ` Part ${done + 1} of ${parts.length}.` : ""}${behind ? BEHIND : added ? ` ${countOf(added, "proposal")} so far.` : ""}`;
        const result = await api<{ added: number; small: number; story: boolean; cut: boolean }>("learn/read", { chat, from: part.from, to: part.to, language: language.value(), replace: isReplacing && done === 0 }, mine.signal);
        added += result.added;
        small += result.small;
        story ||= result.story;
        cut += Number(result.cut);
        done++;
        if (behind) behind.onPart?.(); else show();
      }
    } catch (e) {
      if (!mine.signal.aborted) error.textContent = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message;
    }
    if (behind) {
      isOver = true;
      behind.onPart?.();
      note.textContent = done === parts.length ? `The chat is read to its end.${cut ? " An answer was cut before its end: some facts can be missing." : ""}`
        : `Read up to message ${parts[done - 1]!.to}. To go on, read this chat again: it starts after it.`;
      return;
    }
    running = undefined;
    if (!dialog.contains(note)) return; // another window took the place of this one
    if (done === parts.length && (added || small || story) && !cut) { close(); return showProposals(); }
    note.textContent = [done < parts.length ? `Read up to message ${done ? parts[done - 1]!.to : view.from - 1}. What was read is kept, and the next time starts after it.` : added || small || story ? "" : "Nothing lasting was found in these messages.",
      cut ? "An answer was cut before its end: some facts can be missing." : "", added ? `${countOf(added, "proposal")} to look at.` : small ? "Only small details were found." : ""].filter(Boolean).join(" ");
    if (done) { view = await look(); from.value = String(Math.min(view.from, view.messages)); isNew = view.parts.length > 0; }
    show();
  };
  show();
  const fresh = view.messages - view.readUpTo;
  dialog.replaceChildren(h("form", { onsubmit: (e: Event) => { e.preventDefault(); if (!read.disabled) void attempt(start); } },
    helpLink("chats.html"), h("h2", {}, `Learn from a chat: ${chat.name}`),
    h("p", {}, `${countOf(view.messages, "message")}${view.others.length ? `, with ${listed(view.others.slice(0, 6))}` : ""}.${view.readUpTo && fresh ? ` You read it up to message ${view.readUpTo}: ${fresh} ${fresh === 1 ? "is" : "are"} new.` : ""}${view.hidden ? ` ${countOf(view.hidden, "more message")} hidden in SillyTavern ${view.hidden === 1 ? "is" : "are"} left out.` : ""}`),
    view.bots.length > 0 && h("p", { className: "hint" }, `What concerns ${listed(view.bots)} is proposed for the bot, not for a card.`),
    field("Read from message", from), h("div", {}, whole), language.element, replaceLine, size,
    h("details", {}, h("summary", {}, "See what is sent first"), sent),
    h("p", { className: "hint" }, "The text of the chat goes to your AI provider. Nothing is written in your world before you accept it."),
    note, error,
    h("div", { className: "actions" }, read, see, cancel)));
  dialog.showModal();
}

/** The parts of a text around what changed. */
const aroundChanges = (pieces: Piece[]) => pieces.map((p, i) => {
  const { length } = p.text, first = i === 0, last = i === pieces.length - 1, KEEP = 160;
  if (p.changed || length <= KEEP * (first || last ? 1 : 2) + 20) return p;
  return { ...p, text: `${first ? "" : p.text.slice(0, KEEP).replace(/\S*$/, "")}…${last ? "" : p.text.slice(-KEEP).replace(/^\S*\s/, "")}` };
});

const BEHIND = " Closing this window stops it, and what was read is kept.";
/** A chat that is still read while its first proposals are shown. */
interface Reading { status: HTMLElement[]; stop: () => void; isDone: () => boolean; onPart?: () => void }

/** The proposals that wait for an answer. Each one is written, or put aside, as soon as it is answered. */
async function showProposals(given?: Proposals, reading?: Reading) {
  let now = given ?? await api<Proposals>("learn/proposals", {});
  const list = h("div", { className: "proposals" }), forms = new Map<string, { version: string; element: HTMLElement }>();
  // Enter in a field must not close the window.
  list.onkeydown = (e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); };
  const formOf = (p: ProposalView) => {
    const version = `${p.kind}:${p.hash}`, known = forms.get(p.id);
    if (known?.version === version) return known.element;
    // The card changed: the comparison is made again, and what was typed stays.
    const element = proposalForm(p, known?.element.querySelector("textarea")?.value, (next) => { now = next; render(); });
    forms.set(p.id, { version, element });
    return element;
  };
  /** What to open once this window is closed. */
  let next: (() => Promise<void>) | undefined;
  const leaveTo = (then: () => Promise<void>) => { next = then; dismiss(); };
  const last = lastChat?.root === state.root ? lastChat.chat : undefined;
  const bar = h("div", { className: "learn-bar" });
  const hasAny = () => now.open.length > 0 || now.refused.length > 0 || now.stories.length > 0 || now.hasLog;
  const sharing = (): HTMLElement[] => [
    h("p", {}, "This file helps to find out why the proposals are not good. It has all of them, the answers of the AI and the model you use. Your key and the folders of your computer are not in it, and {{user}} takes the place of your name."),
    h("p", { className: "warning" }, "⚠ It quotes your chat. If the chat is private, do not post this file in public."),
    h("div", { className: "actions" }, h("button", { type: "button", className: "primary", onclick: () => void attempt(async () => {
      downloadFile(proposalsFile(state.name, new Date().toISOString().slice(0, 10)), JSON.stringify(await api<object>("learn/export", {}), null, 2));
      bar.replaceChildren(...usual());
    }) }, "Download"), h("button", { type: "button", onclick: () => bar.replaceChildren(...usual()) }, "Cancel")),
  ];
  const usual = (): HTMLElement[] => [
    h("p", { hidden: !now.chats.length }, `From ${now.chats.map((c) => `${c.name}${c.upTo ? `, read up to message ${c.upTo}` : ""}`).join("; ")}.`),
    h("div", { className: "actions" }, h("button", { type: "button", onclick: () => leaveTo(() => learnFromChat(undefined, true)) }, "Read a chat…"),
      last && h("button", { type: "button", title: last.name, onclick: () => leaveTo(() => readWithAi(last)) }, "Read the same chat again…"),
      state.debug && hasAny() && h("button", { type: "button", onclick: () => bar.replaceChildren(...sharing()) }, "Export as JSON…"),
      hasAny() && h("button", { type: "button", disabled: reading?.isDone() === false, onclick: () => bar.replaceChildren(...asking()) }, "Reset…")),
  ];
  const asking = (): HTMLElement[] => [
    h("p", {}, "Forget everything about the chats of this world: the proposals that wait, the refused ones, the stories, and up to where each chat was read? Your cards and bots do not change, nor what you accepted."),
    h("div", { className: "actions" }, h("button", { type: "button", className: "danger", onclick: () => void attempt(async () => { now = await api<Proposals>("learn/reset", {}); render(); }) }, "Reset"),
      h("button", { type: "button", onclick: () => bar.replaceChildren(...usual()) }, "Keep them")),
  ];
  const render = () => {
    bar.replaceChildren(...usual());
    const small = now.open.filter((p) => p.isSmall), main = now.open.filter((p) => !p.isSmall), world = main.filter((p) => !p.isYou), you = main.filter((p) => p.isYou), wasOpen = (name: string) => list.querySelector<HTMLDetailsElement>(`details.${name}`)?.open === true;
    const [youOpen, smallOpen, storyOpen, refusedOpen] = [wasOpen("you"), wasOpen("small"), wasOpen("story"), wasOpen("refused")];
    list.replaceChildren(...[
      !now.open.length && h("p", { className: "empty" }, "No proposal waits for an answer."),
      now.open.length > 0 && !main.length && h("p", { className: "empty" }, "Nothing important is left. The small details are below."),
      ...world.map(formOf),
      now.stories.length > 0 && h("details", { className: "story", open: storyOpen }, h("summary", {}, "Happened in this story"),
        h("p", { className: "hint" }, "This was not true before the chat started, so it stays out of your world: every new chat would begin after it. To go on with the same story in a new chat, copy it into the Author's Note of that chat."),
        ...now.stories.map((s) => h("section", { className: "proposal" }, h("h3", {}, s.name), h("pre", {}, s.text), h("div", { className: "actions" },
          h("button", { type: "button", ariaLabel: `Copy the story of ${s.name}`, onclick: () => void attempt(async () => { if (await copyText(s.text, "the story")) toast("Copied"); }) }, "Copy"),
          h("button", { type: "button", ariaLabel: `Forget the story of ${s.name}`, onclick: () => void attempt(async () => { now = await api<Proposals>("learn/forget", { key: s.key }); render(); }) }, "Forget"))))),
      you.length > 0 && h("details", { className: "you", open: youOpen }, h("summary", {}, `About you: ${you.length}`),
        h("p", { className: "hint" }, "These say something about {{user}}, the player. Accept them only if they are true from the start, and whoever you play."), ...you.map(formOf)),
      small.length > 0 && h("details", { className: "small", open: smallOpen }, h("summary", {}, `Small details: ${small.length}`),
        h("p", { className: "hint" }, "The AI finds that these matter little. Leaving them out keeps your cards short."), ...small.map(formOf)),
      now.refused.length > 0 && h("details", { className: "refused", open: refusedOpen }, h("summary", {}, `Refused: ${now.refused.length}. They are not proposed again`),
        ...now.refused.map((p) => h("div", { className: "trashed" }, h("div", {}, p.name, h("small", {}, p.text)),
          h("button", { type: "button", ariaLabel: `Put back the proposal for ${p.name}`, onclick: () => void attempt(async () => { now = await api<Proposals>("learn/refuse", { id: p.id, undo: true }); render(); }) }, "Put back")))),
    ].filter((c) => c !== false));
  };
  render();
  if (reading) reading.onPart = () => void attempt(async () => {
    now = await api<Proposals>("learn/proposals", {});
    // One may be typing in a proposal, or looking at one further down.
    const typing = document.activeElement, dialog = $("dialog"), top = dialog.scrollTop;
    render();
    if (typing instanceof HTMLElement && list.contains(typing)) typing.focus({ preventScroll: true });
    dialog.scrollTop = top;
  });
  const answer = choose("Proposals from your chats", [{ label: "Close", value: false }], bar,
    h("p", { className: "hint" }, "Accept writes at once in the world. What you do not answer waits here: World menu, then Learn from a chat."),
    ...(reading?.status ?? []), list);
  const dialog = $<HTMLDialogElement>("dialog");
  dialog.classList.add("wide");
  await answer;
  reading?.stop();
  dialog.classList.remove("wide");
  await next?.();
}

function proposalForm(p: ProposalView, typed: string | undefined, done: (next: Proposals) => void): HTMLElement {
  const text = h("textarea", { rows: 3, value: typed ?? p.text, ariaLabel: `What to write for ${p.name}` }), error = h("p", { className: "form-error", role: "alert" });
  const isNew = p.kind === "new", name = h("input", { value: p.name }), keys = h("input", { value: p.keys.join(", ") }), summary = h("input", { value: p.summary ?? "" });
  const type = h("select", {}, ...SECTIONS.map((s) => h("option", { value: s.dir }, `${s.icon} ${s.tag.charAt(0).toUpperCase()}${s.tag.slice(1)}`)));
  type.value = p.type;
  const inside = h("select", {}, h("option", { value: "" }, "Nothing: directly in its section"),
    ...state.cards.filter((c) => c.path === p.inside || (isOfType(tagsOf(c), "location") && !isDraft(c.path))).map((c) => h("option", { value: c.path }, `${iconOf(c)} ${c.name}`)));
  inside.value = p.inside ?? "";
  const before = h("pre"), next = h("pre"), was = h("div", { className: "version" }, h("span", { className: "name" }, "Now"), before), marked = (pieces: Piece[]) => aroundChanges(pieces).map((x) => (x.changed ? h("mark", {}, x.text) : x.text));
  const compare = () => {
    const [left, right] = diffWords(p.before, placeFact(p.before, { ...(p as Fact), text: text.value }));
    was.hidden = !left.some((x) => x.changed); // only an addition: there is nothing to compare
    before.replaceChildren(...marked(left));
    next.replaceChildren(...marked(right));
  };
  if (!isNew) { text.oninput = compare; compare(); }
  const unsaved = () => (p.path !== undefined && drafts.has(p.path)) || (p.bot !== undefined && botDrafts.has(p.bot));
  const act = (action: () => Promise<Proposals>) => async () => {
    error.textContent = "";
    buttons.forEach((b) => { b.disabled = true; });
    try { done(await action()); }
    catch (e) {
      error.textContent = (e as Error).message;
      if (e instanceof ApiError && e.status === 409) toast((e as Error).message), done(await api<Proposals>("learn/proposals", {}));
    }
    buttons.forEach((b) => { b.disabled = false; });
  };
  const accept = act(async () => {
    if (unsaved()) throw new Error(`${p.name} has changes that are not saved. Close this window, save or revert them, and come back.`);
    const result = await api<Proposals & { library?: BotSaved["library"] }>("learn/accept", { id: p.id, hash: p.hash, text: text.value, ...(isNew && { name: name.value, type: type.value, inside: inside.value, keys: splitKeys(keys.value), summary: summary.value }) });
    await refresh();
    const problem = result.library?.problem;
    toast(problem ? `Written. Its image in the library could not be updated: ${problem}` : `Written: ${isNew ? name.value : p.name}`);
    return result;
  });
  const refuse = act(() => api<Proposals>("learn/refuse", { id: p.id }));
  const buttons = [h("button", { type: "button", className: "primary", ariaLabel: `Accept the proposal for ${p.name}`, onclick: () => void accept() }, "Accept"),
    h("button", { type: "button", ariaLabel: `Refuse the proposal for ${p.name}`, onclick: () => void refuse() }, "Refuse")];
  return h("section", { className: "proposal" },
    h("h3", {}, p.name, h("span", { className: "badge" }, isNew ? "new card" : p.kind === "bot" ? "bot, in its description" : "change")),
    isNew && h("div", { className: "row" }, field("Name", name), field("Type", type), field("Inside", inside)),
    text,
    !isNew && h("div", { className: "versions" },
      was, h("div", { className: "version" }, h("span", { className: "name" }, "After"), next)),
    isNew && h("div", { className: "row" }, field("Keys, separated by commas", keys), field("Short description", summary)),
    ...p.passages.map((q) => h("blockquote", {}, q.text, h("small", {}, `${q.name || "Someone"}, message ${q.message} of ${q.chat}`),
      !q.isExact && h("span", { className: "warning" }, "⚠ The AI quoted words that are not in the chat. This is the start of the message it named: check that the fact is true."))),
    p.isAnswer && h("p", { className: "warning" }, "⚠ Someone finds this out in the chat. In a card, every new chat would start with the answer known."),
    !p.passages.length && h("p", { className: "warning" }, "⚠ The AI gave no passage of the chat for this. Check that it is true."),
    error, h("div", { className: "actions" }, ...buttons));
}

// --- Try a bot ---

/** A message of the trial. `cards` are those that this message of the user brought. `before` are the answers that it replaced. */
interface Said extends TryMessage { cards?: TryCard[]; before?: string[]; cut?: boolean }
interface Trial { said: Said[]; you: string; persona: string; depth: number; chain: boolean; events: string[]; greeting: number; used: number; prompt: string }
/** The chats with the bots, until the page is closed: one can change a card, and come back to compare. */
const trials = new Map<string, Trial>();

/** The *actions* of a message in italics. */
const withActions = (text: string) => text.split(/(\*[^*\n]+\*)/).map((part) => (/^\*[^*\n]+\*$/.test(part) ? h("em", {}, part.slice(1, -1)) : part));

async function tryIt(bot: Bot) {
  const title = `Try ${botName(bot)}`;
  if (!await hasAi(title, "Chat with this bot for a moment, and see which cards each message brings.")) return;
  const { file } = bot, greetings = [bot.fields.first_mes, ...((bot.fields[GREETINGS] as unknown[] | null | undefined) ?? [])].map((t) => String(t ?? "").trim()).filter(Boolean);
  const greet = (n: number): Said[] => (greetings[n] ? [{ isUser: false, text: greetings[n] }] : []);
  const fresh = (old?: Trial): Trial => ({ you: old?.you ?? "User", persona: old?.persona ?? "", depth: old?.depth ?? 2, chain: old?.chain ?? false, events: old?.events ?? [], greeting: old?.greeting ?? 0, used: 0, prompt: "", said: greet(old?.greeting ?? 0) });
  let trial = trials.get(file) ?? fresh(), running: AbortController | undefined;
  // Before the first message, the greeting is the one of now.
  if (!trial.said.some((m) => m.isUser)) trial = fresh(trial);
  trials.set(file, trial);
  const request = (said: Said[]) => ({ file, messages: said.map(({ isUser, text }) => ({ isUser, text })), you: trial.you, persona: trial.persona, depth: trial.depth, chain: trial.chain, events: trial.events });
  const look = await api<TryView>("try/look", request(trial.said));

  const log = h("div", { className: "trial", role: "log" }), error = h("p", { className: "form-error", role: "alert" }), size = h("p", { className: "hint" }), sent = h("pre"), seen = h("details", {}, h("summary", {}, "See what was sent last"), sent);
  const box = h("textarea", { rows: 2, autofocus: true, placeholder: "Your message", ariaLabel: "Your message" });
  const send = h("button", { type: "button", className: "primary" }, "Send"), again = h("button", { type: "button", title: "Sends the same message again, with the cards and the bot as they are now" }, "Another answer"), restart = h("button", { type: "button" }, "Start again"), stop = h("button", { type: "button" }, "Stop");
  const filled = (text: string) => text.replace(/\{\{\s*char\s*\}\}/gi, () => botName(bot)).replace(/\{\{\s*user\s*\}\}/gi, () => trial.you || "User");
  // The chat hides the points, as SillyTavern does. Who writes the bot can see them below.
  const levels = levelsOf(bot.fields), shown = (text: string) => filled(levels?.points ? text.replace(/<!--[\s\S]*?-->/g, "").trimEnd() : text);
  const pointsOf = (text: string) => { const { at, count } = levels?.points ? momentIn(levels, [text]) : { at: -1, count: 0 }; return at >= 0 && h("small", {}, `${levels!.label}: ${levels!.list[at]!.name}, ${count} of ${levels!.points} points`); };
  const cardsOf = (cards: TryCard[]) => {
    const [here, blocked] = [cards.filter((c) => !c.isBlocked), cards.filter((c) => c.isBlocked)];
    const names = (list: TryCard[]) => list.flatMap((c, i) => [i ? ", " : "", h("button", { type: "button", className: "link", title: `Open this card. Called by: ${c.by}`, onclick: () => { dismiss(); select(c.path); } }, c.name), ` (${c.by})`]);
    return h("small", {}, here.length ? `Cards, ~${here.reduce((sum, c) => sum + c.tokens, 0)} tokens: ` : "No card came up.", ...names(here), ...(blocked.length ? [`. Blocked by their ${blockedBy()}: `, ...names(blocked)] : []));
  };
  const render = () => {
    const busy = running !== undefined;
    log.replaceChildren(...trial.said.map((m) => h("div", { className: m.isUser ? "said you" : "said" }, h("strong", {}, m.isUser ? trial.you || "User" : botName(bot)),
      h("div", { className: "words" }, ...withActions(shown(m.text))), !m.isUser && pointsOf(m.text), m.cut && h("small", { className: "warning" }, "⚠ This answer was cut before its end."), m.cards && cardsOf(m.cards),
      m.before && h("details", {}, h("summary", {}, `Earlier answers: ${m.before.length}`), ...m.before.map((t) => h("div", { className: "words" }, ...withActions(shown(t))))))),
      ...(busy ? [h("p", { className: "hint", role: "status" }, `${botName(bot)} is writing…`)] : []));
    log.scrollTop = log.scrollHeight;
    for (const el of [box, send, restart, ...[settings, happening].flatMap((part) => (part ? [...part.querySelectorAll<HTMLInputElement>("input, textarea, select, button")] : []))]) el.disabled = busy;
    again.disabled = busy;
    again.hidden = !trial.said.some((m) => m.isUser);
    again.textContent = trial.said.at(-1)?.isUser ? "Ask again" : "Another answer";
    stop.hidden = !busy;
    seen.hidden = !trial.prompt;
    sent.textContent = trial.prompt;
    size.textContent = `Goes to ${look.host}, for the model ${look.model}. ${trial.used ? `This chat used about ${about(trial.used)} tokens so far.` : `The first message sends about ${about(look.tokens)} tokens, and each one sends the whole chat again.`}`;
  };
  /** Asks for the next message of the bot, in the place of the last one if there is one. */
  const answer = async () => {
    const mine = running = new AbortController(), was = trial, last = was.said.at(-1)!, old = last.isUser ? undefined : last, said = old ? was.said.slice(0, -1) : was.said;
    error.textContent = "";
    render();
    try {
      const got = await api<TryAnswer>("try/send", request(said), mine.signal);
      said.at(-1)!.cards = got.cards;
      was.used += got.tokens + got.answered;
      was.prompt = got.prompt;
      was.said = [...said, { isUser: false, text: got.text, cut: got.cut, ...(old && { before: [...(old.before ?? []), old.text] }) }];
    } catch (e) {
      if (!mine.signal.aborted) error.textContent = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message;
    }
    running = undefined;
    render();
    box.focus();
  };
  send.onclick = () => {
    const text = box.value.trim();
    if (running || !text) return;
    trial.said = [...trial.said, { isUser: true, text }];
    box.value = "";
    void answer();
  };
  box.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send.click(); } };
  again.onclick = () => void answer();
  stop.onclick = () => running?.abort();
  restart.onclick = () => { trials.set(file, trial = fresh(trial)); error.textContent = ""; render(); box.focus(); };

  const you = h("input", { value: trial.you }), persona = h("textarea", { rows: 3, value: trial.persona }), depth = h("input", { type: "number", min: "0", max: "50", value: String(trial.depth) }), chain = h("input", { type: "checkbox", checked: trial.chain });
  const nameless = h("p", { className: "hint" }, "Without a name of yours, the bot calls you “User”."), sayName = () => { nameless.hidden = !["", "User"].includes(you.value.trim()); };
  sayName();
  you.oninput = () => { trial.you = you.value; sayName(); };
  you.onchange = render;
  persona.oninput = () => { trial.persona = persona.value; };
  depth.oninput = () => { if (depth.checkValidity() && depth.value) trial.depth = depth.valueAsNumber; };
  chain.onchange = () => { trial.chain = chain.checked; };
  const { name: playedAs, description } = personaOf(bot.fields), suggested = filledPersona(description);
  const greeting = h("select", {}, ...greetings.map((g, i) => h("option", { value: String(i) }, `${i + 1}. ${filled(g).replace(/\s+/g, " ").slice(0, 60)}`)));
  greeting.value = String(trial.greeting);
  greeting.onchange = () => { trial.greeting = Number(greeting.value); restart.click(); };
  // Also above the chat, until it is used: the section below is closed at first.
  const offer = h("p", { className: "offer", hidden: !(playedAs || suggested) || (trial.persona === suggested && (!playedAs || trial.you === playedAs)) },
    playedAs ? `This bot suggests that you play ${playedAs}. ` : "This bot suggests who you play. ", h("button", { type: "button", onclick: () => playAs() }, "Use the recommended persona"));
  const playAs = () => {
    if (playedAs) you.value = trial.you = playedAs;
    persona.value = trial.persona = suggested;
    offer.hidden = true;
    sayName();
    render();
    // Its author may have given a description only.
    if (!nameless.hidden) { settings.open = true; you.select(); }
  };
  const settings = h("details", {}, h("summary", {}, "Who you play, and how the cards come up"),
    field("Your name", you), nameless, field("What the bot knows about you", persona),
    playedAs || suggested ? h("div", {}, h("button", { type: "button", onclick: () => playAs() }, "Use the recommended persona"))
      : h("p", { className: "hint" }, "This bot has no recommended persona. You can write one in its form, then save."),
    greetings.length > 1 && field("First message. Another one starts the chat again", greeting),
    field("How many of the last messages are searched for keys. SillyTavern starts with 2", depth),
    h("label", { className: "checkbox" }, chain, "The text of a card can trigger other cards"));
  // What is saved, like the rest of this chat.
  const events = state.cards.filter((c) => isByChance({ meta: c.meta, tags: tagsOf(c) }) && isEnabled(c) && c.body.trim());
  const happening = events.length > 0 && h("details", { open: trial.events.length > 0 }, h("summary", {}, "🎲 Make an event happen"),
    h("p", { className: "hint" }, "Here, nothing comes up by chance. A ticked event goes along with each message, until you untick it."),
    ...events.map((c) => { const box = h("input", { type: "checkbox", checked: trial.events.includes(c.path), onchange: () => { trial.events = trial.events.filter((p) => p !== c.path).concat(box.checked ? [c.path] : []); } }); return h("label", { className: "checkbox" }, box, c.name); }));
  const unsaved = botDrafts.has(file) || drafts.size > 0;
  const closed = choose(title, [{ label: "Close", value: true }],
    h("p", { className: "hint" }, "An approximation: the prompt is built like the one of SillyTavern with its default settings. Your preset there, or JanitorAI, gives other answers."),
    unsaved && h("p", { className: "warning" }, "⚠ Some changes are not saved yet: this chat does not use them."),
    offer, log, box, h("div", { className: "actions" }, send, again, stop, restart), error, happening, settings, seen, size,
    h("p", { className: "hint" }, "This chat is not saved. You can close this window, change a card, save it, and come back for another answer. It is gone once you close or reload the page."));
  const dialog = $<HTMLDialogElement>("dialog");
  dialog.classList.add("wide");
  render();
  await closed;
  running?.abort();
  dialog.classList.remove("wide");
}

// --- Check-up ---

// --- Replaying a chat ---

/** The chat that was replayed last, until the page is closed. `before`: how often each card came in then, by path. */
let lastReplay: { root: string; chat: Chat; depth: number; budget: number; chain: boolean; before?: Map<string, number> } | undefined;

$("replay").onclick = () => void attempt(() => replayChat());

async function replayChat(file?: File) {
  if (!file) return lastReplay?.root === state.root ? showReplay() : chooseReplay();
  if (file.size > MAX_FILE) throw new Error("This chat is too large.");
  const chat = readChat(await file.text(), file.name);
  if (!chat) throw new Error("This is not a chat of SillyTavern in the JSONL format.");
  const { depth, budget, chain } = lastReplay ?? { depth: 2, budget: 0, chain: false };
  lastReplay = { root: state.root, chat, depth, budget, chain };
  await showReplay();
}

async function chooseReplay() {
  const input = h("input", { type: "file", accept: ".jsonl", hidden: true });
  input.onchange = () => void attempt(async () => { const file = input.files?.[0]; if (file) await replayChat(file); });
  await ask("Replay a chat", "Close",
    h("p", {}, "See which cards each reply of a real chat had with it, which ones come up too often, and which ones never do."),
    h("p", {}, "In SillyTavern, open the menu at the bottom left, then Manage chat files. Next to the chat, click the icon to export it as JSONL."),
    h("p", { className: "hint" }, "No AI is needed, and the chat stays on your computer."),
    input, h("div", { className: "row" }, h("button", { type: "button", onclick: () => input.click() }, "Choose a file…"),
      state.hasExampleChat && h("button", { type: "button", onclick: () => void attempt(async () => {
        const { name, text } = await api<{ name: string; text: string }>("chat/example", {});
        await replayChat(new File([text], name));
      }) }, "Replay the example chat")));
}

async function showReplay() {
  if (!await settleUnsaved("Go on without them", "The replay uses what is saved. These changes are not:")) return;
  const run = lastReplay!, { chat } = run, { messages } = chat;
  const error = h("p", { className: "form-error", role: "alert" }), body = h("div", { className: "replay", ariaLive: "polite" });
  const open = (path: string, name: string) => h("button", { type: "button", className: "link", title: "Open this card", onclick: () => { dismiss(); select(path); } }, name);
  const depth = h("input", { type: "number", min: "0", max: "100", value: String(run.depth) }), budget = h("input", { type: "number", min: "0", step: "100", value: run.budget ? String(run.budget) : "", placeholder: "No limit" }), chain = h("input", { type: "checkbox", checked: run.chain });
  let looks = 0;

  const show = ({ turns, cards, bot, events }: ReplayView) => {
    const count = turns.length, by = (c: ReplaySummary) => c.keys.length ? `called by ${c.keys.slice(0, 4).map(([key, n]) => `${key} (${n})`).join(", ")}${c.keys.length > 4 ? "…" : ""}` : "";
    const line = (c: ReplaySummary) => {
      const was = run.before?.get(c.path);
      return h("div", { className: "replayed" }, open(c.path, c.name),
        h("small", {}, [`${c.used} of ${count}`, was !== undefined && was !== c.used && `it was ${was}`, `~${c.tokens} tokens`, by(c), c.blocked > 0 && `blocked ${c.blocked} times by its ${blockedBy().replace("their", "its")}`, c.cut > 0 && `left out ${c.cut} times by the limit`,
          c.isPartial && "it has settings that are not played"].filter(Boolean).join(" · ")));
    };
    const always = cards.filter((c) => c.isConstant), others = cards.filter((c) => !c.isConstant), isOften = (c: ReplaySummary) => count >= 4 && c.used * 2 >= count;
    const often = others.filter(isOften), some = others.filter((c) => c.used > 0 && !isOften(c)), never = others.filter((c) => !c.used);
    const group = (title: string, of: ReplaySummary[], hint = "", isOpen = true) => of.length > 0 && h("details", { open: isOpen }, h("summary", {}, `${title} (${of.length})`), hint !== "" && h("p", { className: "hint" }, hint), ...of.map(line));
    const nameIn = (i: number) => messages[i]!.name || (messages[i]!.isUser ? "you" : "the bot");
    const cause = (call: ReplayCard["calls"][number], at: number) => call.card !== undefined ? `${call.key}, in the text of ${call.card}` : call.isName ? `${call.key}, the name of who speaks` : call.message === at ? call.key : `${call.key}, in message ${call.message! + 1}`;
    const turn = ({ message, cards: of, tokens }: ReplayTurn) => {
      const { text } = messages[message]!, start = text.length > 220 ? `${text.slice(0, 220).replace(/\s+\S*$/, "")}…` : text;
      const names = new Map(cards.map((c) => [c.path, c.name]));
      const el = h("div", { className: `said${messages[message]!.isUser ? " you" : ""}`, tabIndex: -1 }, h("strong", {}, `${message + 1}. ${nameIn(message)}`), h("div", { className: "words" }, ...withActions(start)),
        h("small", {}, of.some((c) => !c.out) ? `~${tokens} tokens: ` : "No card came up.", ...of.filter((c) => !c.out).flatMap((c, i) => [i ? "; " : "", open(c.path, names.get(c.path) ?? c.path), ` (${c.calls.map((call) => cause(call, message)).join(", ") || "always there"})`])),
        ...of.filter((c) => c.out).map((c) => h("small", { className: "warning" }, c.out === "blocked" ? `Blocked by its ${blockedBy().replace("their", "its")}: ` : "Left out by the limit: ", open(c.path, names.get(c.path) ?? c.path), ` (${c.calls.map((call) => cause(call, message)).join(", ")})`)));
      el.dataset.message = String(message);
      return el;
    };
    // A long chat is only drawn when someone asks for it.
    const all = h("details", {}, h("summary", {}, "Message by message"), h("p", { className: "hint" }, "The last message before each reply, and the cards that went along with that reply."));
    const draw = () => { if (all.childElementCount === 2) all.append(...turns.map(turn)); };
    all.ontoggle = () => { if (all.open) draw(); };
    const goToTurn = (message: number) => { draw(); all.open = true; const el = all.querySelector<HTMLElement>(`[data-message="${message}"]`); el?.scrollIntoView({ block: "center" }); el?.focus({ preventScroll: true }); };
    const heavy = turns.filter((t) => t.tokens > 0).sort((a, b) => b.tokens - a.tokens).slice(0, 3), total = turns.reduce((sum, t) => sum + t.tokens, 0);
    body.replaceChildren(
      h("p", {}, h("strong", {}, chat.name), `: ${countOf(messages.length, "message")}, ${count === 1 ? "1 reply" : `${count} replies`} of the bot.${count ? ` The cards take ~${Math.round(total / count)} tokens on average.` : ""}${bot !== undefined ? ` The own card of ${bot} is left out, as in the export of a bot.` : ""}${events.length ? ` The events by chance are left out too: ${events.join(", ")}.` : ""}`),
      ...[
        heavy.length > 0 && h("p", {}, "The heaviest: ", ...heavy.flatMap((t, i) => [i ? ", " : "", h("button", { type: "button", className: "link", onclick: () => goToTurn(t.message) }, `message ${t.message + 1}`), ` (~${t.tokens} tokens)`]), "."),
        group("Come up with at least half of the replies", often, "A common key is often the cause. Give the card more specific keys, or secondary keys, then replay the same chat."),
        group("Never came up", never, "Maybe this chat never speaks of them. If it does, add the words that it uses to their keys."),
        group("Come up now and then", some, "", !often.length && !never.length),
        group("Always there", always, "They have no need of a key.", false),
        count > 0 && all,
      ].filter((el) => el !== false));
  };
  const look = async (isSame = false) => {
    const turn = ++looks;
    error.textContent = "";
    try {
      const found = await api<ReplayView>("replay", { messages, depth: run.depth, ...(run.budget && { budget: run.budget }), chain: run.chain });
      if (turn !== looks) return;
      // With other options, the numbers cannot be compared.
      if (!isSame) delete run.before;
      show(found);
      run.before = new Map(found.cards.map((c) => [c.path, c.used]));
    } catch (e) { if (turn === looks) error.textContent = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message; }
  };
  const whole = (input: HTMLInputElement, otherwise: number) => { const n = Number(input.value); return input.value.trim() !== "" && Number.isInteger(n) && n >= 0 ? n : otherwise; };
  const changed = () => { Object.assign(run, { depth: whole(depth, 2), budget: whole(budget, 0), chain: chain.checked }); void look(); };
  for (const input of [depth, budget, chain]) input.onchange = changed;
  const dialog = $<HTMLDialogElement>("dialog");
  void look(true);
  dialog.classList.add("wide");
  const again = await choose("Replay a chat", [{ label: "Close", value: false }, { label: "Another chat…", value: true }],
    h("div", { className: "row" }, field("Messages searched for keys", depth), field("Most tokens for the cards", budget), h("label", { className: "checkbox" }, chain, "The text of a card can call others")),
    h("p", { className: "hint" }, "As in the World Info settings of SillyTavern: Scan Depth, the budget, and Recursive Scan. JanitorAI does not say how it searches, so this is an approximation. Chances, groups, delays and scripts are not played."),
    error, body);
  dialog.classList.remove("wide");
  looks++;
  if (again) await chooseReplay();
}

const goTo = (place: Source) => { if (place.bot) selectBot(place.bot); else if (place.path) select(place.path); };
const placeLabel = (place: Source) => place.bot ? `${place.name} (bot)` : place.name;

/** What is missing or no longer fits together in the whole world. It only reports. `conflict` is the contradiction to show first. */
async function worldCheckup(conflict?: string) {
  let now = await api<Checkup>("checkup", {}), plan: ConflictPlan | undefined, running: AbortController | undefined, unproven = 0, planError = "";
  if (state.ai.ready) try { plan = await api<ConflictPlan>("checkup/plan", {}); } catch (e) { planError = (e as Error).message; }
  const body = h("div", { className: "checkup" }), status = h("p", { role: "status" }), error = h("p", { className: "form-error", role: "alert" });
  const go = (place: Source) => { dismiss(); goTo(place); };
  const link = (place: Source) => h("button", { type: "button", className: "link", onclick: () => go(place) }, placeLabel(place));
  const links = (places: Source[]) => places.slice(0, 5).flatMap((p, i) => [i ? ", " : "", link(p)]).concat(places.length > 5 ? [` and ${places.length - 5} more`] : []);
  const update = (path: string, sent: unknown) => () => void attempt(async () => { now = await api<Checkup>(path, sent); render(); });
  const made = new Map<string, string>();
  const nameRow = ({ name, count, places, excerpt, type: likely }: Checkup["names"][number]) => {
    const type = h("select", { ariaLabel: `Type of ${name}`, onchange: () => ready() }, h("option", { value: "" }, "Choose a type…"), ...SECTIONS.map((s) => h("option", { value: s.dir }, `${s.icon} ${typeName(s.tag)}`)));
    type.value = likely ?? "";
    const create = h("button", { type: "button", ariaLabel: `Create a card for ${name}`, onclick: () => void attempt(async () => {
      const { path } = await api<{ path: string }>("create", { name, to: type.value } satisfies NewCard);
      made.set(name, path);
      now = await api<Checkup>("checkup", {});
      await refresh();
      render();
    }) }, "Create a card");
    const ready = () => { create.disabled = !type.value; create.title = type.value ? "" : "Choose its type first"; };
    ready();
    return h("div", { className: "trashed" },
      h("div", {}, name, h("small", {}, `${count} times, in `, ...links(places)), h("small", {}, excerpt)),
      type, create,
      h("button", { type: "button", ariaLabel: `Hide ${name}`, title: "It does not come back", onclick: update("checkup/hide", { kind: "names", name }) }, "Hide"));
  };
  const compare = async () => {
    const mine = running = new AbortController();
    let found = 0;
    error.textContent = status.textContent = "";
    unproven = 0;
    render();
    try {
      for (let i = 0; i < plan!.requests; i++) {
        status.textContent = `Comparing the cards…${plan!.requests > 1 ? ` Part ${i + 1} of ${plan!.requests}.` : ""}`;
        const result = await api<{ found: number; unproven: number; cut: boolean }>("checkup/conflicts", { request: i }, mine.signal);
        found += result.found;
        unproven += result.unproven;
        if (result.found) { now = await api<Checkup>("checkup", {}); render(); }
      }
      status.textContent = `${found ? `${countOf(found, "new contradiction")}.` : "No new contradiction was found. AI can miss some."}${unproven ? ` ${countOf(unproven, "answer")} left out: the AI quoted something that is not in the cards.` : ""}`;
    } catch (e) {
      status.textContent = mine.signal.aborted ? "Stopped. What was found is kept." : "";
      if (!mine.signal.aborted) error.textContent = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message;
    }
    running = undefined;
    render();
  };
  const render = () => {
    const never = now.cards.filter((c) => c.never), rare = now.cards.filter((c) => !c.never), { hidden } = now;
    const cardRow = (c: Checkup["cards"][number]) => h("div", { className: "trashed" }, h("div", {}, link(c), h("small", {}, c.why)),
      h("button", { type: "button", ariaLabel: `Hide ${c.name}`, title: "It does not come back", onclick: update("checkup/hide", { kind: "cards", name: c.name }) }, "Hide"));
    body.replaceChildren(...[
      h("h3", {}, "Names without a card"),
      now.script === "no capitals" ? h("p", { className: "hint" }, "Names are found by their capital, which the language of this world does not have.")
        : now.script && h("p", { className: "hint" }, "The language of this world gives a capital to many words, so only names of several words are shown."),
      now.names.length ? h("div", {}, ...now.names.map(nameRow)) : now.script !== "no capitals" && h("p", { className: "empty" }, "Every name that comes back in the texts has a card."),
      made.size > 0 && h("p", {}, "Created, still empty: ", ...links([...made].map(([name, path]) => ({ name, path })))),
      h("h3", {}, "Cards that are hard to trigger"),
      never.length > 0 && h("div", {}, h("p", { className: "warning" }, "⚠ These never come up:"), ...never.map(cardRow)),
      rare.length > 0 && h("div", {}, h("p", { className: "hint" }, "Only a hint: this is fine if you expect to say one of these words yourself."), ...rare.map(cardRow)),
      !now.cards.length && h("p", { className: "empty" }, "Every card has a key that something else in the world says."),
      h("h3", {}, "Contradictions"),
      ...now.conflicts.map((c) => h("section", { className: "proposal", id: `conflict-${c.id}` }, h("p", {}, c.why || "These two passages do not agree."),
        h("div", { className: "versions" }, ...c.sides.map((s) => h("div", { className: "version" }, link(s), h("blockquote", {}, s.quote)))),
        h("div", { className: "actions" }, h("button", { type: "button", onclick: update("checkup/settle", { id: c.id }) }, "Not a contradiction")))),
      h("p", { className: "hint" }, `AI compares the texts of your cards and bots, and shows the passages that do not agree. ${plan ? `About ${about(plan.tokens)} tokens will go to ${plan.host}, in ${countOf(plan.requests, "request")}, for the model ${plan.model}. Its answers are added to that.` : ""}`),
      planError && h("p", { className: "form-error" }, planError),
      h("div", {}, running ? h("button", { type: "button", onclick: () => running?.abort() }, "Stop")
        : h("button", { type: "button", className: state.ai.ready ? "" : "dimmed", onclick: () => void attempt(async () => { if (await hasAi("World check-up", "AI looks for the cards that contradict each other.")) await compare(); }) }, "Look for contradictions")),
      status, error,
      (hidden.names.length > 0 || hidden.cards.length > 0) && h("details", {}, h("summary", {}, `Hidden: ${hidden.names.length + hidden.cards.length}`),
        ...(["names", "cards"] as const).flatMap((kind) => hidden[kind].map((name) => h("div", { className: "trashed" }, h("div", {}, name, h("small", {}, kind === "names" ? "a name without a card" : "a card that is hard to trigger")),
          h("button", { type: "button", ariaLabel: `Show ${name} again`, onclick: update("checkup/hide", { kind, name, show: true }) }, "Show again"))))),
    ].filter((c): c is HTMLElement => c instanceof HTMLElement));
  };
  render();
  const closed = choose("World check-up", [{ label: "Close", value: true }], h("p", { className: "hint" }, "This changes nothing in your cards. What is not saved yet is not checked."), body);
  const dialog = $<HTMLDialogElement>("dialog");
  dialog.classList.add("wide");
  if (conflict) document.getElementById(`conflict-${conflict}`)?.scrollIntoView({ block: "center" });
  await closed;
  running?.abort();
  schedulePreview(); // the checks on the right show the contradictions too
  dialog.classList.remove("wide");
}

const listed = (names: string[], and = "and") => names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} ${and} ${names.at(-1)}`;

// --- Settings of the tool ---

/** The sections of the page, in order. To add one, add its name here with what it shows. */
const SETTINGS: Record<string, (settings: ToolSettings) => Child[]> = { AI: aiSettings, Cards: cardSettings, "My image styles": styleSettings, Git: gitSettings, Network: networkSettings, Updates: updateSettings, Experimental: experimentalSettings, Debugging: debugSettings };

async function openSettings(section = Object.keys(SETTINGS)[0]!) {
  let settings: ToolSettings;
  try { settings = await api<ToolSettings>("tool/settings", {}); }
  catch (e) { if (e instanceof ApiError && e.status === 403) return void await ask("Settings", "OK", h("p", {}, e.message)); throw e; }
  document.body.classList.add("in-settings");
  $("settings").hidden = false;
  showSettings(settings, section);
}

function closeSettings() {
  document.body.classList.remove("in-settings");
  $("settings").hidden = true;
  $("settings").replaceChildren();
  if (libraryOpen) void attempt(loadLibrary); // it may have a repo now
  if (worldsOpen) void attempt(() => loadWorlds());
  if (worldOpen()) void attempt(async () => { await refresh(); renderEditor(); }); // AI may be ready now
  else if (!libraryOpen) void attempt(showHome); // there may be another demo
}

function showSettings(settings: ToolSettings, section: string) {
  $("settings").replaceChildren(
    h("nav", { ariaLabel: "Sections of the settings" }, h("button", { onclick: closeSettings }, "← Back"),
      ...Object.keys(SETTINGS).map((name) => {
        const button = h("button", { className: "card", onclick: () => showSettings(settings, name) }, name);
        if (name === section) button.setAttribute("aria-current", "true");
        return button;
      })),
    h("div", { className: "form" }, h("h2", {}, section), ...SETTINGS[section]!(settings).filter((c) => c !== false && c !== undefined)));
}

/** A form that shows its error, or what went well, next to its buttons. */
function settingsForm(content: Child[], save: () => Promise<string>, ...others: HTMLButtonElement[]) {
  const result = h("p", { role: "status" });
  const run = async (action: () => Promise<string>, busy: string) => {
    const buttons = [...form.querySelectorAll("button")];
    for (const b of buttons) b.disabled = true;
    result.className = "";
    result.textContent = busy;
    try { result.textContent = await action(); }
    catch (e) { result.className = "form-error"; result.textContent = e instanceof TypeError ? "Lore Builder does not answer. Is it still running?" : (e as Error).message; }
    for (const b of buttons) b.disabled = false;
  };
  const form: HTMLFormElement = h("form", { className: "form", onsubmit: (e: Event) => { e.preventDefault(); void run(save, "Saving…"); } },
    ...content, h("div", { className: "actions" }, h("button", { className: "primary" }, "Save"), ...others), result);
  return { form, run };
}

/** The styles that were saved in the window of the image prompt, and new ones. */
function styleSettings(settings: ToolSettings): Child[] {
  const rows = h("div", { className: "image-styles" }), none = h("p", { className: "empty" }, "No style yet."), savedIn = new Map<HTMLElement, () => ImageStyle | undefined>();
  const row = (saved?: ImageStyle) => {
    let was = saved;
    const name = h("input", { value: was?.name ?? "", maxLength: 40, placeholder: "Stained glass", required: true }), style = h("textarea", { rows: 2, value: was?.style ?? "", maxLength: MAX_STYLE, placeholder: "stained glass, deep blues and gold", required: true });
    const keep = h("button", { className: "primary" }, "Save"), said = h("p", { role: "status" });
    const show = () => { keep.disabled = name.value === (was?.name ?? "") && style.value === (was?.style ?? ""); none.hidden = rows.childElementCount > 0; };
    name.oninput = style.oninput = () => { said.textContent = ""; show(); };
    const run = async (action: () => Promise<void>) => { said.className = ""; try { await action(); } catch (e) { said.className = "form-error"; said.textContent = (e as Error).message; } show(); };
    const box: HTMLFormElement = h("form", { className: "form", onsubmit: (e: Event) => { e.preventDefault(); void run(async () => {
      settings.imageStyles = await api<ImageStyle[]>("image/styles/save", { name: name.value, style: style.value, was: was?.style });
      const added = was = settings.imageStyles.find((s) => s.style === styleIn(style.value))!;
      name.value = added.name;
      style.value = added.style;
      said.textContent = "Saved.";
      // One with the same name or the same words gave its place. The new ones that are not saved yet stay.
      for (const [other, its] of savedIn) if (other !== box && its() && !settings.imageStyles.some((s) => s.style === its()!.style)) other.remove();
    }); } },
      field("Name", name), field("Style", style), h("div", { className: "actions" }, keep, h("button", { type: "button", className: "remove", onclick: () => void run(async () => {
        if (was) settings.imageStyles = await api<ImageStyle[]>("image/styles/remove", { style: was.style });
        box.remove();
      }) }, "Delete")), said);
    savedIn.set(box, () => was);
    show();
    return box;
  };
  rows.replaceChildren(...settings.imageStyles.map(row));
  none.hidden = rows.childElementCount > 0;
  return [
    h("p", {}, "For the prompts of images, in all your worlds. A world keeps the style it uses, even if you change or delete it here."),
    none, rows, h("div", {}, h("button", { type: "button", onclick: () => { rows.append(row()); none.hidden = true; rows.lastElementChild!.querySelector("input")!.focus(); } }, "+ Style")),
  ];
}

/** The folder is hidden on most systems. */
const folderButton = (of: "ai" | "network") => h("button", { type: "button", className: "open-folder", onclick: () => void attempt(() => api("tool/folder", { of })) }, "Open folder");

function aiSettings(settings: ToolSettings): Child[] {
  let { ai } = settings;
  const provider = h("select", {}, h("option", { value: "openrouter" }, "OpenRouter"), h("option", { value: "other" }, "Other, or a model on this computer"));
  provider.value = ai.provider;
  const url = h("input", { type: "url", value: ai.url, placeholder: "http://localhost:11434/v1" });
  const key = h("input", { type: "password", autocomplete: "off", spellcheck: false });
  const names = h("datalist", { id: "ai-models" }), model = h("input", { value: ai.model, required: true, spellcheck: false });
  model.setAttribute("list", names.id);
  const urlField = field("Address of its API, in the format of OpenAI", url), modelHint = h("p", { className: "hint" }), keyHint = h("p", { className: "hint" });
  let hasKey = ai.hasKey, savedUrl = ai.provider === "other" ? ai.url : "";
  const isOther = () => provider.value === "other";
  const sameProvider = () => (isOther() ? url.value.trim() : "") === savedUrl;
  const show = () => {
    urlField.hidden = !isOther();
    url.required = isOther();
    key.placeholder = hasKey && sameProvider() ? "Saved. Type another one to replace it" : isOther() ? "Often not needed on this computer" : "sk-or-…";
    remove.hidden = !hasKey;
    keyHint.textContent = `${isOther() ? "" : "Create one on openrouter.ai, under Keys, and give it a spending limit there. "}The key stays on this computer, outside your worlds: ${ai.file}`;
    modelHint.textContent = isOther() ? "Its name, as the provider writes it." : "Its name on openrouter.ai, such as openrouter/free, which picks a free model. Start typing to see the others.";
  };
  const fields = () => ({ provider: provider.value, url: url.value, key: key.value, model: model.value });
  const loadModels = async () => {
    try { names.replaceChildren(...(await api<string[]>("tool/ai/models", fields())).map((id) => h("option", { value: id }))); }
    catch { names.replaceChildren(); } // one can still type the name
  };
  const saved = (next: ToolSettings) => {
    hasKey = next.ai.hasKey;
    savedUrl = next.ai.provider === "other" ? next.ai.url : "";
    ({ ai } = Object.assign(settings, next));
    key.value = "";
    if (isOther()) url.value = next.ai.url;
    show();
  };
  const test = h("button", { type: "button", onclick: () => {
    if (form.reportValidity()) void run(async () => { await api("tool/ai/test", fields()); return "It works. Save to use it."; }, "Asking the model…");
  } }, "Test");
  const remove = h("button", { type: "button", onclick: () => void run(async () => {
    saved(await api<ToolSettings>("tool/ai", { ...fields(), key: "", removeKey: true }));
    return "The key is removed from this computer. It still works elsewhere until you delete it at the provider.";
  }, "Removing…") }, "Remove the key");
  const { form, run } = settingsForm([
    h("p", {}, "Optional. With it, AI can draft a card, learn from a chat, look for contradictions, and play your bots for a try. Nothing goes into your world before you accept it."),
    field("Provider", provider), urlField,
    h("div", { className: "field" }, field("API key", key), keyHint, folderButton("ai")),
    h("div", { className: "field" }, field("Model", model), names, modelHint),
    h("p", { className: "hint" }, "What you ask is sent to this provider, with the texts that it needs: the cards, the bot or the chat. Each window says what goes out, and nothing is sent before you click. The provider may charge for each request, even a test."),
  ], async () => {
    saved(await api<ToolSettings>("tool/ai", fields()));
    return ai.ready ? "Saved. “Write with AI” is at the top of each card." : "Saved. It still needs a key.";
  }, test, remove);
  provider.onchange = url.onchange = () => { show(); void loadModels(); };
  key.onchange = () => { if (isOther()) void loadModels(); };
  show();
  if (!isOther() || url.value) void loadModels();
  return [form];
}

function cardSettings(settings: ToolSettings): Child[] {
  const limit = h("input", { type: "number", min: "1", required: true, value: String(settings.cards.maxTokens) });
  return [settingsForm([
    h("div", { className: "field" }, field("Limit for a card, in tokens", limit),
      h("p", { className: "hint" }, "The checks warn about a longer card, and AI is asked to stay under it. One token is about 4 characters. Several cards can be sent with the same message, so long ones fill the memory of the model sooner.")),
    h("p", { className: "hint" }, "A world can have its own limit: World settings…, in the menu of the world."),
  ], async () => {
    Object.assign(settings, await api<ToolSettings>("tool/cards", { maxTokens: limit.valueAsNumber }));
    return state.ownMaxTokens === undefined ? "Saved." : `Saved. ${state.name} keeps its own limit of ${state.ownMaxTokens}.`;
  }).form];
}

function updateSettings(settings: ToolSettings): Child[] {
  const box = h("input", { type: "checkbox", checked: settings.updates.isOn });
  return [settingsForm([
    h("label", { className: "checkbox" }, box, "Look for a new version when Lore Builder starts, at most once a day"),
    h("p", { className: "hint" }, UPDATES_HINT),
    h("p", { className: "hint" }, "To look now: Check for updates…, in the Help menu."),
  ], async () => {
    Object.assign(settings, await api<ToolSettings>("tool/updates", { isOn: box.checked }));
    if (!box.checked) $("new-version").hidden = true;
    return "Saved.";
  }).form];
}

function experimentalSettings(settings: ToolSettings): Child[] {
  const { isOn, isForced } = settings.experimental, box = h("input", { type: "checkbox", checked: isOn });
  return [settingsForm([
    h("label", { className: "checkbox" }, box, "Show the experimental features"),
    h("p", { className: "hint" }, "They work, but they may still change. Tell us what you think of them ", h("a", { href: "https://github.com/lore-toolbox/lore-builder/issues", target: "_blank", rel: "noreferrer" }, "on GitHub"), "."),
    h("p", {}, h("strong", {}, "Time of the story"), ": the market on Saturday, the inn in the evening, and a weather that changes each day. You find it in each card."),
    h("p", {}, h("strong", {}, "Points for the levels"), ": small things add up between two levels of a story, in place of one moment. You find them in the form of a bot, with its levels."),
    h("p", { className: "hint" }, "If you turn this off, nothing is lost: a card or a bot that uses them keeps and shows them, and so do its exports."),
    isForced && h("p", { className: "hint" }, "They are shown now in any case: Lore Builder was started with --experimental."),
  ], async () => {
    Object.assign(settings, await api<ToolSettings>("tool/experimental", { isOn: box.checked }));
    return "Saved.";
  }).form];
}

function debugSettings(settings: ToolSettings): Child[] {
  const { isOn, isForced } = settings.debug, box = h("input", { type: "checkbox", checked: isOn });
  return [settingsForm([
    h("label", { className: "checkbox" }, box, "Show debugging tools"),
    h("p", { className: "hint" }, "Only useful when someone who helps you asks for it. In Learn from a chat…, it adds Export as JSON…, a file with the proposals and the answers of the AI."),
    isForced && h("p", { className: "hint" }, "They are shown now in any case: Lore Builder was started with --dev."),
  ], async () => {
    Object.assign(settings, await api<ToolSettings>("tool/debug", { isOn: box.checked }));
    state.debug = settings.debug.isOn || isForced;
    return "Saved.";
  }).form];
}

function gitSettings(settings: ToolSettings): Child[] {
  const repo = h("input", { value: settings.git.repo, spellcheck: false, placeholder: "https://github.com/name/repo" });
  const library = h("input", { value: settings.git.library, spellcheck: false, placeholder: "https://github.com/name/library" });
  const signer = signerFields(settings.git.signer, settings.git.fallback);
  return [settingsForm([
    h("p", {}, "Optional, for those who know git. “Publish…”, in the menu of a world, sends it to a git repo, to keep a copy elsewhere or to share it."),
    h("div", { className: "field" }, field("Git repo for your worlds", repo),
      h("p", { className: "hint" }, "Each world goes to its own folder in this repo. A repo is public or private as a whole, so a private one is safer here. To share a world, give it its own repo: World settings…, in the menu of the world.")),
    h("div", { className: "field" }, field("Git repo for your library of images", library),
      h("p", { className: "hint" }, "With one, My library, in the Library menu, shows which images are on git, and publishes the ones that you choose, each with its whole world inside. It can be another repo than the one above: for example a public library, and private worlds.")),
    h("p", { className: "hint" }, "Create the repo first, on GitHub or any other host. Lore Builder uses the git of this computer and the way it already signs in, with an SSH key or over https. It never sees your password."),
    h("fieldset", {}, h("legend", {}, "Who signs what you publish"),
      h("p", {}, "Leave a field empty to use the one of git, shown in grey."), ...signer.content),
  ], async () => {
    Object.assign(settings, await api<ToolSettings>("tool/git", { repo: repo.value, library: library.value, ...signer.values() }));
    repo.value = settings.git.repo;
    library.value = settings.git.library;
    return settings.git.repo || settings.git.library ? "Saved. Nothing is sent until you publish." : "Saved. Without a repo, nothing can be published.";
  }).form];
}

function networkSettings(settings: ToolSettings): Child[] {
  const { file, saved, error, needsRestart, addresses, refused } = settings.network;
  if (!saved) return [h("p", { className: "form-error" }, `The file of the settings cannot be read: ${error}`), h("p", {}, "Correct it by hand, or delete it to start again from the default settings."), h("div", { className: "path" }, file), folderButton("network")];
  const listen = h("input", { type: "checkbox", checked: saved.listen });
  const address = h("input", { value: saved.address, required: true }), port = h("input", { type: "number", min: "1", max: "65535", required: true, value: String(saved.port) });
  const lines = (text: string) => [...new Set(text.split(/[\n,]/).map((l) => l.trim()).filter(Boolean))];
  const whitelist = h("textarea", { rows: 4, value: saved.whitelist.join("\n"), placeholder: "192.168.1.20" }), hosts = h("textarea", { rows: 2, value: saved.hosts.join("\n"), placeholder: "lore.example.com" });
  const others = refused.filter((ip) => !saved.whitelist.includes(ip));
  const restart = "Close the window of Lore Builder and start it again to apply the changes.";
  const { form } = settingsForm([
    h("p", {}, "By default, only this computer can open the editor. You can also open it from your phone or another computer of your network."),
    needsRestart && h("p", { className: "banner" }, restart),
    h("label", { className: "checkbox" }, listen, "Let the devices below open the editor"),
    h("div", { className: "field" }, field("Allowed devices, one address or range per line", whitelist),
      h("p", { className: "hint" }, "Each of them can change and delete your worlds, and use your AI provider. Only add devices you trust. To find the address of a device, open the editor on it: it is refused, and shows its address."),
      ...others.map((ip) => h("p", { className: "hint" }, `Refused since the start: ${ip} `, h("button", { type: "button", onclick: (e: Event) => {
        whitelist.value = [...lines(whitelist.value), ip].join("\n");
        (e.target as HTMLElement).parentElement!.remove();
      } }, "Allow this device")))),
    h("details", { open: saved.hosts.length > 0 || saved.address !== "0.0.0.0" || saved.port !== 4545 }, h("summary", {}, "Advanced"),
      h("div", { className: "row" },
        field("Listen on", address), field("Port", port)),
      h("p", { className: "hint" }, `0.0.0.0 means all the networks of this computer${addresses.length ? `: ${addresses.join(", ")}` : ""}.`),
      h("div", { className: "field" }, field("Names given by a tunnel or a proxy, one per line", hosts),
        h("p", { className: "hint" }, "Through a tunnel, every visitor looks like this computer, so the list of devices stops nobody. The tunnel must ask for a login, or anyone on the internet can change and delete your worlds."))),
    h("div", { className: "path" }, `Saved in ${file}, which you can also edit by hand.`), folderButton("network"),
  ], async () => {
    const next = await api<ToolSettings>("tool/network", { listen: listen.checked, address: address.value.trim(), port: port.valueAsNumber, whitelist: lines(whitelist.value), hosts: lines(hosts.value) });
    Object.assign(settings, next);
    const now = next.network.saved!;
    if (!next.network.needsRestart) return "Saved.";
    return `Saved. ${restart}${now.listen ? ` Then open ${listed((now.address === "0.0.0.0" ? addresses : [now.address]).map((ip) => `http://${ip}:${now.port}`), "or") || "the address of this computer"} on the other device.` : ""}`;
  });
  return [form];
}

// --- Start ---

// A file dropped by mistake must not replace the page.
for (const type of ["dragover", "drop"] as const) document.addEventListener(type, (e) => { if (hasFiles(e)) e.preventDefault(); });
document.addEventListener("dragover", (e) => {
  $("editor").classList.toggle("dropping", hasFiles(e) && (tab === "bots" ? botForm !== undefined : openPath !== undefined && cardAt(openPath) !== undefined) && !trashOpen && $("editor").contains(e.target as Node));
});
for (const type of ["dragleave", "drop"] as const) document.addEventListener(type, () => $("editor").classList.remove("dropping"));
/** On the form of a card, a picture becomes its image. One with a character inside can also be there to be imported. */
async function dropOnCard(path: string, image: File) {
  const hasCharacter = image.type === "image/png" && /tEXt(chara|ccv3)\0/i.test(new TextDecoder("latin1").decode(await image.arrayBuffer())), card = cardAt(path);
  if (!card) return;
  const answer = !hasCharacter ? "image" : await choose("This image has a character inside", [{ label: `Use it as the image of ${nameOf(card)}`, value: "image" }, { label: "Import the character…", value: "import" }]);
  if (answer === "image") await setCardImage(path, image);
  else if (answer) await importCharacter(image);
}
/** On the form of a bot, a file becomes its image. Anywhere else, it is a character to import, or a chat to read. */
document.addEventListener("drop", (e) => {
  const file = botForm?.file, dropped = e.dataTransfer?.files[0], isForm = worldOpen() && $("editor").contains(e.target as Node) && !libraryOpen && !document.body.classList.contains("in-settings");
  if (!dropped) return;
  if (e.dataTransfer!.items[0]?.webkitGetAsEntry()?.isDirectory || (!worldOpen() && /\.(md|zip)$/i.test(dropped.name))) return toast(worldOpen() ? "To import a folder of notes, open the menu of the world, then Import notes…" : "To import notes, first open a world, or create one.");
  if (libraryOpen && !document.body.classList.contains("in-settings") && /\.png$/i.test(dropped.name)) return void attempt(() => addToLibrary([...e.dataTransfer!.files].filter((f) => /\.png$/i.test(f.name))));
  if (isCharx(dropped.name)) void attempt(async () => { await importCharacter(dropped); });
  else if (isForm && file && tab === "bots" && !trashOpen) void attempt(() => setImage(file, dropped));
  else if (isForm && openPath && tab === "world" && !trashOpen && !worldsOpen && cardAt(openPath) && dropped.type.startsWith("image/")) { const path = openPath; void attempt(() => dropOnCard(path, dropped)); }
  else if (/\.jsonl$/i.test(dropped.name)) void attempt(() => learnFromChat(dropped));
  else if (worldOpen() && !libraryOpen && !worldsOpen && /\.(md|zip)$/i.test(dropped.name)) { const files = [...e.dataTransfer!.files]; void attempt(() => importNotes(files)); }
  else if (/\.(png|json)$/i.test(dropped.name)) void attempt(async () => { await importCharacter(dropped); });
});

$("export-menu").replaceChildren(...EXPORTS.map((e) => h("button", {
  onclick: () => { $("export-menu").hidePopover(); void attempt(e.action); },
}, h("span", {}, e.label, h("small", {}, e.note)))));
$("filter").oninput = renderTree;
$("trash").onclick = showTrash;
$("tab-world").onclick = () => showTab("world");
$("tab-bots").onclick = () => showTab("bots");
$("sim-text").oninput = schedulePreview;
$("import").onclick = () => void attempt(importWorld);
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); void attempt(() => (tab === "bots" ? saveBot() : saveOpen())); }
});
window.addEventListener("popstate", () => {
  if (libraryOpen !== (placeInAddress().view === "library") || worldsOpen !== (placeInAddress().view === "worlds")) dismiss();
  if (document.body.classList.contains("in-settings")) closeSettings();
  showLibraryFromAddress();
  if (worldOpen()) showAddress();
});
window.addEventListener("beforeunload", (e) => { if (drafts.size || botDrafts.size) e.preventDefault(); });

async function openPage() {
  if (!worldRoot) { await showHome(); return showLibraryFromAddress(); }
  let backup: string | undefined;
  try { ({ backup } = await api<State>("state?opening")); }
  catch (e) {
    if (!(e instanceof ApiError)) throw e;
    await showHome();
    return toast(e.message);
  }
  document.querySelector("main")!.hidden = false;
  libraryOpen = placeInAddress().view === "library"; // before the address is written again
  worldsOpen = placeInAddress().view === "worlds";
  document.body.classList.toggle("in-library", libraryOpen || worldsOpen);
  state = await api<State>("state");
  const first = new URLSearchParams(location.search).get("import");
  if (first) history.replaceState(null, "", `./?world=${encodeURIComponent(worldRoot)}`); // only once, not at each reload
  showAddress();
  await refresh();
  showLibraryFromAddress();
  const events = new EventSource(`api/events?world=${encodeURIComponent(worldRoot)}`);
  events.onmessage = () => { $("connection").textContent = ""; void attempt(() => refresh()); };
  stopWatching = () => events.close();
  events.onerror = () => { $("connection").textContent = "Lore Builder is not running anymore. Start it again to continue."; };
  if (backup) await ask("Your world was updated", "OK",
    h("p", {}, "Its cards are now stored the way this version expects: any card can contain others, and automatic lists are written {{children}}, or {{children:location}} for a single type. The ids did not change."),
    h("p", {}, "A copy of the world as it was before is in:"), h("div", { className: "path" }, backup));
  else if (first === "notes") await attempt(() => importNotes());
  else if (first === "janitor") await attempt(importWorld);
}
void attempt(openPage);
// No connection, or a page opened from another device, is no reason to say something.
void lookForNewVersion().catch(() => {});
