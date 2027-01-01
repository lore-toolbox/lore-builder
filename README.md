# Lore Builder

Write your lorebook card by card, for [JanitorAI](https://janitorai.com) and [SillyTavern](https://github.com/SillyTavern/SillyTavern), in a page that runs on your own computer. Free and unofficial, not affiliated with either.

**[Try it in your browser](https://lore-toolbox.github.io/lore-builder/demo/)** · **[Read the guide](https://lore-toolbox.github.io/lore-builder/)** · **[See the library](https://github.com/lore-toolbox/lore-library)** · **[Download](https://lore-toolbox.github.io/lore-builder/download.html)** for Windows, Mac or Linux

![The editor: the tree of cards on the left, the open card in the middle, the simulator and the earlier versions on the right](docs/images/tree.png)

- **A real tree** instead of a flat list: a town contains its harbor, the harbor its inn. Each entry is a readable Markdown file.
- **A simulator** shows which cards a message triggers, and why. Checks warn about what could go wrong. Replay a real chat to see which cards come up too often, or never.
- **Back and forth with JanitorAI**: every setting is kept, and if a text changed on both sides, you choose.
- **SillyTavern too**: bring a World Info lorebook, and send it back with its settings. Your characters go there as PNG cards, with their lorebook inside.
- **Your notes from Obsidian**, or any folder of Markdown files, become cards. You see them first.
- **Private notes** in each card, that never leave with an export.
- **Links between cards**, such as "owes him money", that you see on both cards and on a map of the world.
- **Events that come up by chance**, such as a storm: you choose how likely they are, how long they last, and their pause. For JanitorAI, you get a script to paste.
- **Levels of a story**: a bot goes from stranger to friend, or back after something serious, and some cards only come up then. In SillyTavern, and on JanitorAI with the same script.
- **A check-up of the whole world**: names that have no card yet, and cards that never come up.
- **Optional, with AI**, with your own API key or a model on your computer:
  - **Learn from a chat** of SillyTavern: AI proposes what your world should remember, with the passage it comes from. You accept or refuse.
  - **Find contradictions** between your cards.
  - **Try a bot** in a short chat, and see which cards each message brings.
  - **Draft a card** from your idea.
- **A history of each card and bot**, to compare and go back, without git.
- **A page with all your worlds**, to open, duplicate, export or delete them.
- **A library of images**: each bot is a PNG that holds its whole world, to keep or to send to a friend. SillyTavern takes it as it is. For JanitorAI, Lore Builder gives you the bot and its lorebook, step by step. On git, it becomes a gallery that anyone can browse.
- **The libraries of others**, such as the [official one](https://github.com/lore-toolbox/lore-library): browse them, download what you like to yours, and get the new versions.
- **A page that presents your world**, with only what you choose, to paste on a site or to put on git.
- **Duplicate a world**, to try things in the copy.
- **Get a world from a link**, or publish yours with git.
- **No account and no database**: your worlds are folders on your computer.

## Start

Get the zip for your system from the [download page](https://lore-toolbox.github.io/lore-builder/download.html), extract it, and double-click `start.bat` (Windows), `start.command` (Mac) or `start.sh` (Linux). The [guide](https://lore-toolbox.github.io/lore-builder/install.html) explains each step, and the warnings of Windows and macOS.

Then click **Try a demo…** to look around, or drop your own lorebook on the page: here is how, [from SillyTavern](https://lore-toolbox.github.io/lore-builder/sillytavern.html#bring-a-lorebook-here) or [from JanitorAI](https://lore-toolbox.github.io/lore-builder/janitorai.html#bring-your-lorebook-in).

A question or a bug? See [Something doesn't work?](https://lore-toolbox.github.io/lore-builder/help.html), or [open an issue](https://github.com/lore-toolbox/lore-builder/issues).

## For developers

Requires Node.js 22.2 or later.

    npm install          # also compiles the tool
    npm run demo         # opens the demo world in the browser
    npx lore start       # opens the last world, or the start screen
    npm test

The [technical reference](docs/reference.md) describes the files, the settings and the command line. The guide is in `docs/`. GitHub publishes it at every push to main, with the online demo: a change in the tool and its page of the guide go together. [ROADMAP.md](ROADMAP.md) says what comes next.

TypeScript without a framework or a bundler. `src/core` holds the logic shared by the command line (`src/cli.ts`) and the local server (`src/server.ts`); `src/web/app.ts` is the page. The online demo is the same program, all in the browser: `online/` has stand-ins for the modules of Node, and `npm run online-demo` makes it in `release/online-demo`.

The demo worlds are in `demo/` (Saltmere) and in `demos/`. To add one, make a folder there, and a line in `DEMOS`, in `src/core/worlds.ts`, and in `START`, in `online/start.js`.

To give people a newer Saltmere without a new version of the tool, raise `demo_version` in `demo/world.yaml`, then run `node scripts/publish-demo.mjs <repo of the library> --yes`.

`npm run package` builds the ready-to-run zips in `release/`. To publish a new version:

    npm version minor        # or patch; updates package.json, commits and tags
    git push --follow-tags

GitHub Actions then builds the zips, starts them on Windows, macOS (Apple silicon) and Linux, and publishes the release if everything works. If GitHub has no Mac available, it publishes all the same, and the notes say so.

## License

[Beerware](LICENSE): do whatever you want with it, and if we meet some day, you can buy me a beer. 🍺
