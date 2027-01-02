---
title: Technical reference
description: The files of a world, the fields of a card, the settings and the command line
---

# Technical reference

You do not need this page to use Lore Builder. It describes the files, for those who edit them by hand, keep them in git or use the command line.

{% raw %}
## A world on disk

    my-world/
      world.yaml                            name and settings; makes the folder a world
      world/                                the cards, the only source
        _index.md                           the world itself (optional)
        characters/*.md                     one folder for each section
        locations/harbor.md                 a card...
        locations/harbor/*.md               ...and the cards inside it, which can have their own folder too
        items/*.md, factions/*.md...        the other sections
        _inbox/*.md                         imported, to be sorted
        _drafts/*.md                        exported as disabled
      notes/                                the private notes, at the same path as their card
      bots/*.yaml                           the bots, one file each, and a .png of the same name for their image
      card-images/characters/*.jpg          the images of the cards, at the same path as their card
      page/page.yaml                        what the page of the world shows, with its pictures next to it
      dist/lorebook.json                    the generated export for JanitorAI
      dist/janitorai/                       its scripts, written by `lore build`, if the world needs them
      dist/sillytavern/*.json               the one for SillyTavern
      dist/ids.json                         the known ids
      dist/sync.json                        what was exchanged with JanitorAI, to merge online edits
      .backup/<date and time>/              the backups
      .history/                             the earlier versions of the cards and the bots

See [demo](https://github.com/lore-toolbox/lore-builder/tree/main/demo) for a complete example.

## Cards

One Markdown file is one entry: a YAML header, then the text sent to the model.

| Field | Role |
|---|---|
| `name`, `keys` | name and trigger words |
| `summary` | its short description in the list of the card that contains it (directly in a section, of the world) |
| `rank` | its position in that list |
| `order` | position in the lorebook (becomes `priority` and `insertion_order`); without it, last |
| `secondary` + `logic` | secondary keys: `and_any`, `not_any`, `and_all`, `not_all` |
| `without_accents` | `false`: its keys only count as they are written, see [below](#keys-with-accents) |
| `tags` | the first one is its type; implied by the section folder at any depth, only needed when different |
| `sillytavern` | the settings of an entry that only SillyTavern has, exported there as they came, and not to JanitorAI |
| `bots` | the files of the bots about the same character; not exported |
| `id` | assigned by JanitorAI and added by `import`; never write or change it |

Other JanitorAI fields (`probability`, `constant`, `enabled`, `activationScript`...) can be added as they are when they differ from the default.

No setting of an entry is lost on the way. Scripts, inclusion groups and extensions are kept in the card and exported unchanged. Fields that this tool does not know go under `janitor:` in the card and are exported exactly as they came. The editor shows them under **Advanced**. Only an entry with an empty text is left out of the export.

### Keys with accents

On a phone, few people type `forêt`. So a key with an accent also works without it: write `forêt` once, and the card also comes up for `foret`. The exports have both forms, and so do the simulator and the replay of a chat. When you import your lorebook again, the card only gets back the key that you wrote.

- **It only goes one way.** A key written without its accents does not find the word with them, so write your keys with them.
- **When the short form is another word**, such as `mur` for `mûr`, untick **Also without accents**, under the keys of the card. The checks tell you if the short form is a generic key, or the key of another card.
- **With "all are present" or "not all are present"**, the secondary keys stay as they are written, because both forms would then count.
- **A lorebook of JanitorAI that you import** stays exactly as it was, so the box can be unticked in its cards. Tick it to have both forms.

### Sections of a character or a location

A blank page is a hard start. In a character or a location, **Insert sections** under the text adds headings to fill in, without changing what is already written:

- a character: Identity, Appearance, Voice & behavior, Ties
- a location: Overview, Atmosphere, People, What happens here

They are ordinary Markdown headings (`## Identity`), and nothing makes you use them. One that you leave empty is not exported, and the editor reminds you what it is for.

### Cards that mention each other

Write the name of another card in a text, and the editor links them: **Mentions** and **Mentioned by**, under the text, open the other card. There is nothing to fill in, and nothing changes in the files or in the export. A nickname counts if it is one of the keys. The words too common to be a key are left out, and a key of one word only counts with a capital in the middle of a sentence.

When you rename a card, the editor shows where the former name still is in the other texts, and replaces it where you want.

### Links that you write

The tree says what is inside what. To say that two characters are sisters, or that one owes money to the other, open **Links to other cards**, under the text: choose the other card, and say in a few words what ties them. Write it on one of the two cards only. The other one shows it too, as **Linked from**.

The model gets each link as one sentence, at the end of the text of the card where you wrote it. It counts in its tokens. The words come after the name of the card, so start with a verb:

| You write, on Bram Tillery | The model gets |
|---|---|
| `owes her money`, to Odile Marsh | Bram Tillery owes her money (Odile Marsh). |
| `Bram owes money to Odile` | Bram owes money to Odile. |

- **Only for me** keeps a link for you: for a secret, or an idea. It goes with your [private notes](#private-notes), so it is never in an export, in an image, or in what is sent to an AI. You still see it on the two cards and on the [map](checkup.md#see-the-world-as-a-map).
- A card that is off or a draft is never named. The sentence comes back by itself when that card is on.
- The links follow the cards that you rename, move, delete or restore. If you move the file of a card by hand, the checks tell you which links lost it.
- In SillyTavern, the name of a card in a sentence can bring that card too, as any name in a text does.
- When you import your lorebook from JanitorAI again, the sentences are recognized, and not written twice. If you edited one there, Lore Builder asks which one to keep.

In the file of the card, it is a line such as `links: [{to: "characters/odile-marsh.md", text: "owes her money"}]`.

### Private notes

Who the culprit is, what a scene is for, what is still undecided: write it in **Private notes**, under the text of a card. Only you see it. The filter above the tree finds it too.

![A card with its text for the model and, under it, the private notes](images/notes.png)

Your notes are in a file of their own, in `notes/`, and not in the card. So they are never in an export, in the image of a bot, on the page of a world, or in what is sent to an AI. They do not count in the tokens and trigger nothing. They follow their card when it is moved, deleted or restored, and they are in the backups.

Only **Publish…** and the [source of a world](library.md#the-source-of-a-world) can send them: to a private repo, unless you untick **With the private notes**, and to a public one only if you tick it. The links that are only for you follow the same rule.

If you move the file of a card by hand, move the one of its notes too. The checks tell you about notes without a card.

### Images of the cards

A card can have one image. It is a file in `card-images/`, at the same path as its card: `card-images/locations/harbor.jpg` for `world/locations/harbor.md`. You can also put it there yourself.

- **Your picture stays as it is**: a PNG, a JPEG or a WebP of up to 12 MB keeps all its pixels. Another format, or a larger file, becomes a JPEG of at most 4096 pixels.
- **What is hidden in the file is left out**: where a photo was taken, the camera, the prompt of a generated image.
- **It follows its card** when it is renamed, moved, deleted or restored. If you move the file of a card by hand, move the one of its image too: the checks tell you about an image without a card.
- It is in the backups and in the copies of the world. **History** does not keep the earlier images of a card.
- **From a URL…** takes a PNG, a JPEG or a WebP of up to 15 MB, from a public address only, never from your own network.
- **The style** of the prompts is `image_style`, in `world.yaml`. A prompt is made from the text of the card and of the World card, never from your private notes.
- It is in no export, in no image of a bot, and never sent to an AI. **Publish…** and the [source of a world](library.md#the-source-of-a-world) send it to git.

### The list of what is inside

`{{children}}` is replaced with the enabled cards directly inside the card, with their `summary` if they have one, under the name of their type:

    Characters:
    - Ines Corran: Bookkeeper of the guild, who forgets nothing
    Locations:
    - Ticket booth: Painted hut at the end of the quay, open at dawn and at dusk

To choose what goes where, `{{children:character}}` lists only the characters, `{{children:location}}` only the locations, and so on with any type. A text can have several lists. In the editor, the **?** above the text explains them, and **Insert a list** under it writes them for you. The checks warn about a type that does not exist.

When a list has a single type, a line written just above it is used as the heading instead. In the card of the world, `{{children}}` lists all the cards directly in the sections, which can be long: a new world starts with `{{children:location}}`.

A card with cards inside always has a list: the editor and `import` add `{{children}}` at the end of the text, or before these sections, when there is none of either form. A card **without a text** is only a line in that list. **With a text and `keys`**, it is also an entry.

## Sections and tags

A section is a folder of `world/`, and it stands for a JanitorAI tag: moving a card to another section changes its tag, and changing its tag moves it. A card can have several tags. The first one is its type, the others are kept and exported as they are. "Important" and "Secret" only count when there is no other tag. A card inside another one stays there, whatever its tags.

A tag that this tool does not know gets its own section. Only the spelling of the tags `character` and `location` was checked in a real export. The others are assumed to be the names in JanitorAI's menu, in lower case; if your cards have another spelling, it is kept.

## Ids

JanitorAI recognizes an entry by its `id`. `import` and `build` therefore record the known ids in `dist/ids.json`.

- `check` and `build` fail if an id was changed, erased or is gone.
- `import` refuses a JSON with missing or duplicate ids, and stops if a local id was changed. Nothing is written in that case.
- For an intended deletion: in the **Checks** of the editor, choose **Yes, I deleted it**, or **Restore the card** if it is still in the trash can. From the command line, `lore build <world> --accept-ids` accepts all of them.

A new card has no id, which does not block the build:

1. Build, then upload the JSON to JanitorAI, which assigns the ids.
2. Download the JSON again and import it: each id is linked to its card, by name and then by text.

If JanitorAI changed a known id, the import stops; `import --accept-ids` accepts the new ones.

## Editing on JanitorAI too

You can upload the export, change entries on JanitorAI (scripts, for example), then import the JSON again: the cards are updated in place, wherever they are in the tree.

- Only the fields changed online are updated. What you changed here in the meantime is kept.
- If the same field changed on both sides, the editor shows both versions and asks. On the command line, use `--keep local` or `--keep online`. A text that you do not keep goes to the trash can.
- The card that comes with a new world is not asked about as long as you have not edited it: it takes what JanitorAI has. If that entry has no text there, the card keeps its own, because a card without a text is not exported.
- `{{children}}` and the lists of one type stay in place, unless the generated list itself was edited online: you are asked then too.
- If an entry's card is in the trash can, you are asked whether to restore it (on the command line, `--skip-trashed` leaves it there).
- Entries created online go to the section of their tag, or to `world/_inbox` without a tag. `import` never deletes a card, it only reports the ones missing online.

This relies on `dist/sync.json`. Without it, any difference is asked for, because nothing tells which side changed.

## Worlds from an earlier version

The first worlds used to have areas (`areas/<name>/_index.md`) with places (`poi/*.md`), and the lists `{{areas}}` and `{{pois}}`. They are converted the first time they are opened: areas and places become ordinary locations, still inside each other, and the lists become `{{children}}`, or `{{children:location}}` in the card of the world. Ids and settings do not change. A copy of the world as it was is kept in its `.backup/` folder, with the other backups. `layout` in `world.yaml` tells that it is done.

## What the exports leave out

- Activation scripts and placement have no equivalent in SillyTavern. The editor lists the cards concerned.
- In the export to SillyTavern, an option lets the text of a card trigger other cards. A card with a list can then bring everything in it.
- In the export of a bot, under **More options**, **Leave out this bot's own card** is on by default when the world has a card about the same character: the description of the bot already says who they are. This lorebook is then named after the bot, so that SillyTavern does not replace the whole world with it.
- With its lorebook, the file of a bot also has the files of the world, in `data.extensions.lore_builder` of the character. SillyTavern keeps them. They are found again by **Import from an image…**, which checks each of them. `share_id`, in `world.yaml`, recognizes the copies of a same world: it is written at the first of these exports. For a world that only has an image because the library was opened, it waits in `library.json`.
- **A duplicate** of a world has its `world/`, `notes/`, `bots/`, `page/` and `world.yaml`. It has no `share_id`, so the library does not take its bots for new versions of the original ones, and its cards have no `id`, so JanitorAI takes it for a new lorebook. From the command line: `lore duplicate <world> <new folder> --name "New name"`. The original is only read.
- **An event by chance** is a card of the type `event` with a `probability` under 100. How long it lasts and its pause are `sticky` and `cooldown` under `sillytavern`, in messages. `minMessages` is its first message, and `inclusionGroupRaw` its group. A pause of 100000 stands for "only once". In the export to SillyTavern, it goes at a depth of 4 in the chat, unless the card has a `position` under `sillytavern`.
- **Tags** are `tags` in the file of a bot, as in a character card. The library shows those of its own list, whatever their capitals, spaces or hyphens. The others are kept and exported. In `library.json`, each image has its `tags`, if there are any.
- **Language** is `language` in the file of a bot, and on each image in `library.json`: a code such as `fr`. A character file has no place for it, so there it is a tag with its English name, such as `French`. The first tag that names a language, in English or in that language, is taken as such when a file comes in.
- **Character's Note** is `character_note` in the file of a bot. SillyTavern repeats it near the latest messages at every reply. **Recommended persona** is `recommended_persona_name` and `recommended_persona`: they go to the end of the Creator's Notes, which the model does not get. The file of the character also has them apart, in `extensions.lore_builder_persona`, as `name` and `description`, for the tools that want to read them. **Recommended settings for SillyTavern** is `recommended_settings`: it goes there too, after the persona, but not in the PNG for JanitorAI.

## Settings of the tool

They are in the folder `.lore-builder` of your home folder, which is hidden on most systems. **Open folder** in the settings shows it.

- `config.yaml`: the limit of tokens, the network, the git repo of the worlds (`git_repo`) and of the library (`library_repo`), and who signs what is published (`git_name`, `git_email`), the debugging tools (`debug`), the [experimental features](#experimental-features) (`experimental`), and the look for a new version at the start, at most once a day (`check_updates`, on at first). You can edit it by hand, and start Lore Builder again.
- `ai.json`: the provider, the model and the API key, readable. Keep it to yourself.
- `recent.json`, `git.json`, `library.json` and `repos/`: the worlds opened lately, what was published where, and the image of each bot in the library.
- `libraries.json`: the libraries of other people in your list.
- `image-styles.json`: the styles of images that you saved. A world has the text of its own style, and needs none of them.
- `demo/`: the newest demo world, if the library of Lore Builder has a newer one than your version.
- `learned/`: for each world, what AI said of it. How far each chat was read, the proposals with the passages of the chat they come from, its last 40 answers, and the contradictions it found.

In the git repo of the library, each world has a folder: its images are `<world>/bots/<bot>.png`, or `Without a world/bots/<bot>.png`, with a `README.md` for the world, and one at the root for all of them. If the world has a page, its pictures are in `<world>/images`, and `<world>/page.json` has the id of the world and of these pictures. `library.json` lists the images: for each one, its path, the id of its content in git, its size, what it holds, when it was added and last updated, and its small picture, `thumbnails/<id>.jpg`. Anyone can read a library with it, one file at a time. If the repo has another file with this name, Lore Builder leaves it alone, and makes no list. A README made by Lore Builder ends with a comment that holds a checksum: if someone changes the file, it no longer matches, and Lore Builder leaves the file alone. The page of a world works the same way in the repo of the world.

In version 0.2 and earlier, `config.yaml` was next to the start script. If you changed it there, copy it next to the new one before you start it: Lore Builder brings it over, once.

### Experimental features

These features work, but they may still change. To see them, open **Settings**, **Experimental**, tick **Show the experimental features**, and save. `--experimental` shows them for one time. `--dev` does not: it is only for the debugging tools. Tell us what you think in [an issue](https://github.com/lore-toolbox/lore-builder/issues).

**Time of the story**. The inn in the evening, the market on Saturday, and a weather that changes each day:

1. In a card, open **When it triggers**, then **Time of the story**.
2. Tick the parts of the day or the days of the week when it comes up. With both, both must be right.
3. Or add texts under **A text for each day**. One is drawn for each new day of the story, and the model gets it after the text of the card. For the weather, make the card always active.
4. Export, and import it again. For JanitorAI, [paste the script too](janitorai.md#paste-the-script-too).

As soon as one card uses this, the bot starts each reply with a line such as `[Day 3, Saturday, evening]`, and the lorebook reads the last one. It is in French for a bot in French: `[Jour 3, samedi, soir]`.

- **It is the time of the story**, not the real one. The model moves it with the scene. If it is wrong, correct the line by editing the reply.
- **To choose when the story starts**, write such a line at the top of the first message. Without one, the story is at Day 1, and the cards that wait for a time stay out until the bot writes its first line.
- **If the bot forgets the line**, SillyTavern looks for the last one in 20 messages, and JanitorAI in 3.
- **The draw stays the same in a chat**, and another chat has its own. In SillyTavern, it starts again after 30 days of the story, and each text is there as 30 entries, one for each day.
- **The list of the card that contains it** still names a card that waits for a time. It is not a secret, as with a level.

In the file of a card, these are `when`, with `parts` and `days`, and `daily`, a list of `text` and `weight`.

**Points for the levels**. With the [levels of a story](levels.md), one moment takes the bot to the next level. With points, small things add up too:

1. In the form of the bot, open **Levels of the story**, and fill in **Points before the next level**, such as 10.
2. Export, and import it again. For JanitorAI, [paste the script too](janitorai.md#paste-the-script-too).

- **One point more** when {{user}} does something that {{char}} truly appreciates, **one less** when {{user}} hurts or annoys {{char}}. Most replies change nothing. **What leads to the next level** is worth three.
- **At the top of the count**, the bot goes to the next level, and starts again at 0. Below 0, it goes back to the level before.
- **After something serious**, the level still drops at once, by one or more. The bot is then in the middle of the count of its new level.
- **The points are hidden** at the end of each reply, in a comment: `[Bond: Friends] <!-- 3/10 -->`. SillyTavern does not show it, with its usual settings. To see or change the points, edit the reply. On JanitorAI, nobody has checked yet that the comment is hidden.
- **If the bot forgets the points**, or if you write the line without them, they start again at 0. The level stays.
- **They replace Messages before the next level**: the points already slow the story down.
- **In Try it**, you see the points under each reply.

In the file of the bot, this is `points`, next to the `label` of the levels.

If you turn the experimental features off, nothing is lost: a card that uses them keeps and shows them, and the exports stay the same.

### Network

    listen: true
    whitelist:
      - 192.168.1.20
      - 192.168.1.0/24

`whitelist` takes addresses and ranges. `address` and `port` say where to listen. Only the computer that runs Lore Builder can change the settings, and publish.

### Tunnels

Through a tunnel such as Cloudflare Tunnel, every visitor looks like the computer that runs the tunnel, so the whitelist stops nobody. Without a login, for example with Cloudflare Access, anyone could change or delete your worlds. Set up the login first, then add the name of the tunnel under `hosts`: other names are refused. If the tunnel runs on the same computer, `listen` can stay `false`.

## Command line

The same tool, without the page. `<world>` is the folder that contains `world.yaml`.

    npx lore start  [<world>] [--port 4545] [--no-open]   # opens the editor
    npx lore start  --folder ~/lore-tries         # a separate copy, see below
    npx lore start  --dev                         # the same, with the debugging tools
    npx lore start  --experimental                # the same, with the experimental features
    npx lore check  <world>                       # consistency checks
    npx lore build  <world>                       # cards -> dist/lorebook.json
    npx lore build  <world> --for sillytavern     # cards -> dist/sillytavern/
    npx lore sim    <world> "a message"           # which entries trigger, and why
    npx lore import <world> export.json           # JanitorAI JSON -> cards
    npx lore duplicate <world> <new folder> --name "New name"   # a separate copy, to try things in it

### A separate copy, to try things

With `--folder`, Lore Builder uses another folder for everything: the worlds, the library, the trash can, the settings, the AI key and the git repos. What you do there does not touch your usual worlds, and it does not know the repos where you publish them.

    ./start.sh --folder ~/lore-tries              # Linux
    ./start.command --folder ~/lore-tries         # Mac
    start.bat --folder "%USERPROFILE%\lore-tries"  # Windows
    npx lore start --folder ~/lore-tries          # from the source

- The folder is made if it is not there. It starts empty, with the usual settings and without an AI key. The settings are in `.lore-builder`, inside it.
- The page says **Separate copy** at the top, with the name of the folder.
- It can run at the same time as your usual copy: it takes the next free address, such as `http://localhost:4546`.
- To bring a world there, copy its folder into it: the world is then in **My worlds**. **Open another folder…** also works, but that one opens your real world, not a copy.
- To get rid of it all, stop it and delete the folder.

The other commands take `--folder` too, to use its settings. `--config` only replaces the file of the settings.

## Limits

The checks warn when a card is longer than 400 tokens. **Settings… > Cards** changes this limit for all the worlds, and **World settings…** for one of them (`max_tokens`, in `config.yaml` and in `world.yaml`).

The warnings that you hide in the editor are in `fine_checks`, in `world.yaml`. `lore check` leaves them out too, and says how many there are. The one of a long text comes back once the text is 10% longer.

Tokens are estimated (4 characters = 1 token), always on the text as the model gets it, with its lists. The simulator imitates JanitorAI without guaranteeing the same behavior: it does not run scripts, treats a key as plain text even if it is a regular expression, and ignores scan depth, `minMessages` and the token budget. An entry with a `probability` under 100 is shown with it, and is not in the total.
{% endraw %}
