---
title: Make your first world
description: Create a world, write cards, and see which ones a message triggers
---

# Make your first world

To look around first, choose **Try a demo…** on the start screen or in the **Worlds** menu, then **Saltmere**. You get your own copy of this small foggy island, so try anything. It is then a world like the others, that you can open again or delete. The pictures of this guide come from it. It also has a bot, in the **Bots** tab: Odile Marsh, the keeper of the lighthouse. There is a second one for those who prefer fantasy: **Brackenhold**, a town that keeps its dragon asleep. If the demo changed in a later version, the same button offers the new one, and your copy goes to the trash can. To come back to the start screen, choose **Close current world** in the **Worlds** menu.

## Create it

Choose **Create new world**, give it a name, and click **Create**. Lore Builder makes a folder for it, in `world-builder` in your home folder. You can choose another place.

![The window to create a world, with its name and its folder](images/new-world.png)

If you already have something, choose **Import…** on the start screen instead, then where it comes from: [a lorebook of JanitorAI](janitorai.md#bring-your-lorebook-in), [a lorebook of SillyTavern](sillytavern.md#bring-a-lorebook-here), [your notes](obsidian.md), [a link](share.md#get-a-world-from-a-link) or [an image](library.md).

## Write a card

A card is one person, one place, one thing. On the left, click the **+** next to **Characters** or **Locations**, and give it a name.

![A card open in the editor, with its name, its keys and its text](images/card.png)

What matters most:

- **Keys**: the words that call this card. When one of them comes up in the chat, the AI gets the text. For Bram Tillery the ferryman, *Bram* and *ferryman* are good keys. Avoid everyday words such as *boat*, or the card will come up all the time.
- **Text**: what the AI learns. Write short facts, not a story. **Insert sections** under it adds headings to fill in, such as Appearance or Atmosphere, so that you do not start from a blank page.
- **Short description**: a few words shown in the list of the place that contains this card.

You can leave the rest as it is. What few cards need is folded under the text, in **When it triggers** and **Order and tags**, and a **?** explains each option.

**Private notes**, under the text, is for you alone: a secret, or what is still undecided. It never goes to the AI. [More about them](reference.md#private-notes)

Click **Save**, or press `Ctrl+S`. A card is not saved by itself.

### Give it an image

Any card can have an image: a face, a place, a coat of arms. Click the box at the left of its name, then choose:

- **Generate an image prompt…** writes a text from your card, to paste in the image tool you like. Choose a **Style**: the world remembers it, so that all its images go together. For **My own…**, describe a style, then give it a name and **Save** it: it is then in the list of all your worlds. To change or delete one, open **Settings**, then **My image styles**. For a character, **Background** puts them in a location of your world. No AI key is needed. If you have one, **Shorten with AI** keeps only what an eye can see.
- **Upload from this computer…** takes a file. You can also drop it on the card.
- **From a URL…** downloads the image, and the world keeps its own copy.

If the card has a bot with an image, you can use that one too. The tree then shows it as a small round picture. The image of a bot works the same way.

![A card with its image, and the small pictures in the tree](images/card-image.png)

![The prompt of an image, with its style and its background, ready to copy](images/image-prompt.png)

It is there for you: it is in no export, and no AI gets it. Click it to see it whole, to choose another one, or to remove it. [More about the images](reference.md#images-of-the-cards)

## Put cards inside each other

Drag a card onto another one to put it inside: the inn into the harbor, the captain into the guild. The **+** of a card adds a new one directly inside it. To take a card out, drag it onto the name of a section, such as **Locations**.

A card that contains others lists them by itself, in its text, where it says {% raw %}`{{children}}`{% endraw %}. Leave that word there. Under the text, **Text as the model gets it** shows the result.

The tree is there to help you. JanitorAI still gets a simple list, where the keys decide what comes up.

## See what works

Type a message in the **Simulator**, on the right, as if you were in the chat. It shows the cards that this message brings to the AI, and the word that called each one.

![The simulator lists the cards that a message triggers, with the words that called them](images/simulator.png)

You already chatted in this world with SillyTavern? **Replay a chat…**, under the simulator, plays the whole chat: see [Replay a chat](replay.md).

At the top right, next to **Import JSON…**, the icon with a number is the **Checks**. Click it to see what could go wrong: a card without keys, a text that is too long, a word too common to be a key. If a warning is fine for you, click **Hide**. It stays under **Hidden**, at the end of the list, and comes back if what causes it changes. An error stops the export, so it cannot be hidden.

![The list of checks, opened from its icon at the top right](images/checks.png)

## Cards that know each other

Write the name of another card in a text, and Lore Builder links them. Under the text, **Mentions** and **Mentioned by** open the other card in one click. If you rename a card, it offers to correct the old name in the other texts.

## All your worlds

**My worlds**, on the start screen or in the **Worlds** menu, shows every world of your computer. The one that you changed last comes first.

![My worlds: a tile for each world, with its picture, its cards and its bots](images/my-worlds.png)

- **Click a world** to open it.
- **Duplicate…** makes a second one, to try things.
- **The download icon** gives its lorebook without a bot. Choose where you want to play: a file for [SillyTavern](sillytavern.md), or a text to paste on [JanitorAI](janitorai.md#send-it-to-janitorai), with [a script](janitorai.md#paste-the-script-too) if the world needs one.
- **The trash can** deletes the world. A line on the page then says how many deleted worlds there are: click it to see them in the trash can, where **Restore** brings them back.
- **Open another folder…** is for a world that you keep elsewhere. Once opened, it stays on this page.

The picture is the image of its World card, such as a map. Without one, it is the picture of [its page](page.md), or else the image of its first bot. If you keep your worlds on git, each one says whether it is there as it is now: see [Publish with git](share.md#then-each-time).

## Try things without breaking anything

- **Drafts** are cards that are not ready. The AI never gets them. Drag a card there, or use its **+**.
- The **Enabled** switch turns a card off without moving it, and everything inside it too.
- **History**, on the right, lists the earlier versions of the open card or bot. See [below](#go-back-to-an-earlier-version).
- Removed cards go to the **Trash can**, at the bottom left, where you can restore them. A deleted world goes there too: **Delete this world…** is in the menu under its name. **Empty trash can** erases all of it for good.
- **Duplicate this world…**, in the menu under the name of the world, makes a second world with the same cards, private notes, bots and page. Change anything there, the first one stays as it is. If you like the result, make the same changes in the first one: the two are never put together.
- **Backup**, in the menu under the name of the world, at the top left, has **Save backup**, which copies everything, and **Load backup…**, which goes back to a copy. Do it before a big change.

![The menu of the world, at the top left](images/menu.png)

### Go back to an earlier version

Each time you save a card or a bot, Lore Builder keeps the version before it. You do not need git for that, and there is nothing to turn on.

1. Open the card or the bot. Its versions are on the right, in **History**, under the simulator.
2. Click a date. Only what is different from now is shown, and the differences are underlined.
3. Click **Go back to this version**. Only this card changes, and the version of now goes in the history too: you can change your mind.

![The history of a card: the text as it was, next to the text of now](images/history.png)

- It also has what an AI, an import or another card changed.
- What you changed with version 0.8 or earlier is not in it.
- Up to 50 versions are kept for each card. Then, the ones that lasted the least go first.
- The place, the type and the private notes of a card stay as they are now, and so does the image of a bot.
- It follows a card that you rename, move, delete or restore. **Empty trash can** also erases the history of what was in it.
- It stays on your computer: it is not in an export, in an image, in what you publish, in a duplicate, nor in a backup.

Backups are on the same disk as your world. To be safe, copy the folder of the world elsewhere from time to time.
