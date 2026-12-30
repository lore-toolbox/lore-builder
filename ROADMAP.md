# Roadmap

## Done
- TypeScript core shared by the CLI and the web editor, with the world folder passed as an argument.
- Demo world, also used by the tests.
- Local web editor: card tree with drag and drop, card editor, live checks and simulator, JSON import and copy.
- Ready-to-run zips for Windows, macOS and Linux, built by GitHub Actions on each release.
- Create, open, check and set up worlds from the page, without the command line.
- A real tree: any card can contain cards of any type, at any depth.
- Back up and restore a world from the menu.
- Import merges edits made on JanitorAI with local ones, field by field, and asks when both changed.
- Export to SillyTavern, as a World Info file, and import from one (0.5).
- Bots: the characters one chats with, next to the world, with a character file for SillyTavern.
- Worlds inside the image of a bot, with their tree: import one, publish to a library, and browse one from its link (0.4).
- A library of images on this computer, with a page that shows and chooses which ones are on git (0.5).
- Open the editor from another device, with a whitelist in `config.yaml`.
- Sections to fill in for characters and locations.
- Publish a world to a git repo, and get one from a public repo on GitHub.
- Draft a card with AI: a text, a short description and keys, in the language of your choice.
- Cards that mention each other are linked, in both directions.
- Learn from a chat of SillyTavern: AI proposes lasting facts, one by one (0.5).
- World check-up: names without a card, cards that are hard to trigger, and contradictions with AI (0.5).
- Try a bot: a short chat that is not saved, with the cards each message triggers (0.5).
- Replay a chat of SillyTavern: which cards come up too often, and which never do (0.6).
- A page that presents a world: HTML, Markdown, one file, or the README on git (0.6).
- The library on git: a folder and a page for each image, and a gallery at the root (0.6).
- The libraries of other people: browse their small pictures, download what you like, and get the new versions (0.6).
- An official library, https://github.com/lore-toolbox/lore-library, which can bring a newer demo world without a new version of the tool (0.6).
- Private notes on a card, which never go out (0.7).
- Import of notes from Obsidian, or any folder of Markdown files (0.7).
- Links between cards, with a few words on what ties them, and a map of the world (0.7).
- The page of a world in the library on git, and tags on the bots (0.7).
- One folder for each world in the library on git, with its bots, its pictures and its page (0.7.1).
- Open the `.charx` file of a character, with its world (0.8).
- Random events in Saltmere and in Brackenhold with levels, and a page of the guide on the demo worlds (0.8).
- Duplicate a world, to try things in the copy (0.8).
- Events that come up by chance, with a duration and a pause. For JanitorAI, the export writes a script for them, and for the levels of a story (0.8).
- The language of a bot, and a list in the library to only see one (0.8).
- A second demo world, Brackenhold, and an online demo with both (0.7).
- Levels in a story, as an experiment that is off at first (0.7).
- A download window for a bot, for SillyTavern or for JanitorAI, also in the library (0.9).
- My worlds: a page with every world, to open, duplicate, export or delete it (0.9).
- Levels that need nothing from the player: a reminder at each reply, and a forgotten line changes nothing (0.9, experimental).
- Hide a warning of the checks that is fine, until what causes it changes (0.9).
- The history of a card or a bot, without git: compare a version with now, and go back to it (0.9).
- `--folder`: a separate copy with its own worlds, library and settings, next to the usual one (0.9).
- A settings page, with everything in `~/.lore-builder`.
- A user guide, at https://lore-toolbox.github.io/lore-builder/.

## Next
- Choose card by card when a world changed both here and in its git repo.
- Publish to npm, so that `npx` works without cloning.

## Assumptions about JanitorAI
- Verified: a PNG in the format of SillyTavern fills in all the fields of a bot, but its lorebook is not taken.
- Verified: an entry without an id gets one on upload, and existing ids are kept.
- To verify: `selectiveLogic` 0 to 3 follows the SillyTavern convention (and_any, not_all, not_any, and_all).
- To verify: `priority` and `insertion_order` follow the position in the list (n and n × 100).
