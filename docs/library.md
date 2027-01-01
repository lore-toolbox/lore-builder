---
title: Worlds inside an image
description: Keep and share worlds as images, in a library on your computer
---

# Worlds inside an image

The image of a bot can hold everything: the character, its lorebook, and the world with its tree. One PNG is then all you need to keep a world or to give it to someone.

To see some, look at the [official library](https://github.com/lore-toolbox/lore-library): the bots of the demo worlds, ready to download.

## Make one

1. In the **Bots** tab, open a bot. Give it an image, or it gets a drawing with a question mark.
2. Click **Export bot…**, choose **Image (PNG)**, keep **Include the lorebook**, and choose **Download**.

SillyTavern reads this file as usual. Lore Builder also finds the world in it, with its tree.

The drafts and the cards that are off stay out, unless you tick the box that includes them, under **More options**. Your other bots and your [private notes](reference.md#private-notes) are never in the file. Everything else can be read by anyone who gets it.

> **Send the original file.** Many sites and chat apps remake the images, which removes what is hidden inside. When in doubt, zip it.

## Import one

1. Drop the PNG anywhere on the page, except on the form of a bot, where it becomes the bot's image. Or choose **Import from an image…** in the **Library** menu.
2. Look at what is inside: the character, its cards, the recommended persona. Nothing is added yet.
3. Choose where it goes, and click **Import**.

![The import window: the image, what is inside, and where it goes](images/import-image.png)

- **The open world** gets the bot and, if you want, its cards. Nothing that is there changes. If two cards have the same name, Lore Builder tells you.
- **A new world** gets its own folder.
- **A world you already have** is recognized, also under another name. Only the bot is added to it, so that two images of the same world do not make two worlds. It tells you if some cards differ.

The character of someone else, made without Lore Builder, works too. Its lorebook has no tree, so its cards arrive in the inbox: drag each one to its section. A JSON file of a character works the same way.

A `.charx` file works too: some sites, such as [Illarin](https://illarin.com), give their characters this way. If Lore Builder made the character, its world comes back with its tree. The other pictures of the file, such as expressions, are left out.

For a lorebook alone, see [Bring a lorebook here](sillytavern.md#bring-a-lorebook-here).

## Play one

In **My library…**, each image has a download button, next to its trash can. Choose where you want to play:

- **SillyTavern** gets one PNG, with the lorebook inside.
- **JanitorAI** takes the bot from the PNG, but not the lorebook. You get [each file with its step](janitorai.md#bring-your-bot-there), also for the image of someone else.

If the author wrote recommended settings for SillyTavern, you see them there.

## Keep a library

Your library is a folder of images on your computer: **Library**, next to your worlds. You need no account, and nothing is sent.

- **Your bots go there when you save them.** The new version takes the place of the former one. When you change the cards of the world, the images follow the next time you open the library.
- **The name of a file** is the one of the world, then the one of the bot: `Saltmere - Odile Marsh.png`. The bots of a world are then together in the folder too. If you rename one of them, the file follows.
- **The bots that you already have** get there when you open **My library…**, if their world is in **Recent worlds**. Those that are not there have an empty place under the name of their world, or are named above the images: click **Add** to put one there.
- **My library…** shows your bots first, then the images from others, then those that are only on git, if you use it. In each part, the images are grouped by world. If two images have the same bot and the same world, each says in which folder its world is: you probably have two copies of that world.
- **Add an image that someone sent you**: open **My library…**, in the **Library** menu, and drop the PNG on the page. You can also put it in the folder yourself.
- **Move the mouse over an image** for its world, the start of its scenario, and when it was last updated. On a phone, tap **i**.
- **Click one of your bots** to open it, or to export it. Under **More options**, you can also keep the drafts and the cards that are off in its image, or import a copy of it.
- **Click an image from someone else** to see what is inside, and import it.
- **Change a bot that you imported**, or one of its cards: your version appears among your bots, marked **Your version**, the next time you open the library. The original stays with the images from others. Click it, then **Open your copy**, to go to yours.
- **Send one to a friend**: click it, then **Export bot…**, and **SillyTavern**. You can also click **Open the folder**, and take the file.
- **Remove one** with its small trash can. You can restore it from the trash can of Lore Builder. Saving the bot does not bring it back, but **Add**, in its empty place, does.

![My library: an image for each bot, with its tags and its language](images/library.png)

### Tags

In the **Bots** tab, click **+ Tag**, and choose those that fit the bot: Fantasy, Slow burn, Slice of life… The list is the same for everybody, so that a tag means the same in every library.

In the library, yours or the one of someone else, click a tag to only see the bots that have it. Click a second one for those that have both. The search field, which is there from nine images on, finds them too.

![My library, with only the bots that have the tag Slow burn](images/tags.png)

SillyTavern shows the same tags. The model does not get them. If a bot that you import has other tags, they stay in its file, and SillyTavern still shows them, but the library does not.

### Language

In the **Bots** tab, choose the **Language** that the bot speaks, which is mostly the one of its **First message**. A new bot starts with the one of the other bots of its world. If it is the first one, it takes the language that AI writes in there, if you chose one. In the library, a small mark such as **FR** on its image says it. When there are at least two languages, a list lets you see only the bots of one. **Not specified** has those that do not say it.

It is only there to find the bot: the model does not get it. If the bot should always reply in this language, write so in the bot itself.

In the exported file, the language is one more tag, such as `French`. When you import a bot that has such a tag, it becomes its language. In a bot made with another tool, the tag may say where the character comes from: choose the right language then.

A bot without an image gets a drawing with a question mark. It is only there to hold the bot: it does not become its image, here or when someone imports the file.

An image that someone sent you is never replaced, even if it has the same bot.

A world without a bot has no image: make a bot first, or [publish its folder](share.md#publish-with-git).

## Put it on git

Optional, for people who know **git** a little. [Publish with git](share.md#publish-with-git) explains how to install it, sign in, and choose the name that signs.

Create an empty repo for your library. In Lore Builder, open **Settings**, **Git**, and paste its address under **Git repo for your library of images**. It can be private.

**My library…** then shows the state of each image, and you choose which ones go out:

- **+ Publish**: it is not on git. Click to send it. You first see what goes out: the image, the cards, and the recommended persona if there is one.
- **✓ On git**: it is there, and the same. Click to include [the source of its world](#the-source-of-a-world), or to take it off git and keep it on your computer.
- **↑ Update**: it, or the source of its world, changed since it was sent. Click to send the new version. Nothing goes to git when you save.
- **↓ Copy here**: it is only on git, for example because you published it from another computer. Click to have it in your folder too.

![My library with a repo: each image has a button that says whether it is on git](images/library-git.png)

When you remove an image that is on git, a box lets you take it off git too. It is not ticked for you.

> **In a public library, anyone can read everything inside an image**, and it stays in the history of the repo, even after you take it off. Only publish an image that you have the right to share.

### One folder for each world

In the repo, each world has a folder:

```
Saltmere/
  README.md     the world and its bots, with a link to download each one
  bots/         Odile Marsh.png, Bram Tillery.png
  images/       the pictures of its page
  page.json     only if the world has a page
  source/       the whole world, only if you include its source
```

- **The files in `bots` are the ones to download.** Each one holds the character and its cards. The pictures in `images` are only there for the page: the name of a portrait starts with `portrait-`.
- **`README.md`** shows the bots with their scenario. Under each one, **Download this bot** gives the PNG. If the world has [a page](page.md#put-it-in-your-library-on-git), it is there too.
- **Two worlds with the same name** each have their folder: the second one is `Saltmere 2`.
- **The bots without a world** are together in `Without a world`.
- **If you rename the world**, the folder follows at the next **↑ Update** of one of its bots or of its page, with everything in it.

The `README.md` at the root of the repo shows all the images as a gallery. A click on one of them leads to its world. GitHub shows these pages by itself.

![The page of the repo on GitHub: the images side by side, under the name of their world](images/gallery.png)

They follow each time you publish or take off an image. So do `library.json`, the list of the images, and the small pictures in `thumbnails`: with them, people can look at your library without downloading all of it. If you write or change a `README.md` yourself, Lore Builder leaves it as it is: remove it from the repo to have the automatic one back.

On your computer, the library stays a simple folder of images.

### The source of a world

The PNG of a bot is there to play. It does not have everything: the images of the cards, the page, the other bots and the private notes stay out. The **source** is the whole world, with all its files, to open it again in Lore Builder: a copy for you, or a start for someone who wants to build on it.

When you publish a bot, tick **Include the world’s source**. You first see which files go out, and who can read them. The bot and the source then go together, and the bot says **With its world**.

![The window to publish a bot, with the tick to include the source of its world](images/library-source.png)

- **It is up to you, world by world.** Nothing sends it if you do not ask. All the bots of a world share the choice: once the source is on git, each of them keeps it up to date.
- **If the bot is already on git**, click **✓ On git** to add the source.
- **Drafts and private notes** only go to a private repo, unless you tick them.
- **↑ Update** says that the bot or its world changed since. If the world has several bots, updating one is enough for the source. **Compare…** says that the source on git is not the one that this computer sent last, for example because your other computer sent it. Nothing is replaced before you say so.
- **To get the world back**, for example on a new computer, set the same repo in **Settings**, **Git**, open **My library…**, and click **↓ Import**. It works with a private repo too. You get the world in a new folder.
- **It only goes one way.** What someone changes on git does not come back by itself. To work on two computers, [Publish…](share.md#publish-with-git) puts both sides together.
- **To take it off git**, click **✓ On git** under one of the bots of the world, and untick it. Your world, its bots and its page stay.
- **A world without a bot in your library** has its button in **My worlds…**, in the line **In the library**.

In the repo, it is the folder `source`, next to `bots`.

> **In a public library, anyone can read the whole source**, secrets included, and it stays in the history of the repo. To share your bots only, leave it out, and keep your files in a private repo with [Publish…](share.md#publish-with-git).

### Move a repo of an earlier version

Before version 0.7.1, each bot had a folder at the root of the repo, or was there on its own. **My library…** then shows a button, **See what moves…**. It lists each file, with its new place. Nothing moves before you click **Move them**.

- **Nothing is lost.** The files that you added or changed yourself are kept. What was next to a bot goes to a folder with its name, in the one of its world.
- **It is a single change in the repo**: if the connection stops, the repo is as before, and you can click again.
- **You have to do it before you publish something else** to this repo.
- A link that you gave to a file that moves no longer works. People who follow your library in Lore Builder see no difference, also with version 0.6 or 0.7.0.
- If you put images in a folder yourself, for example `Sea/`, they stay in it: `Sea/Saltmere/bots/Odile Marsh.png`.

Update Lore Builder on all your computers. If one of them still publishes with an earlier version, it uses the former folders again. **My library…** then shows a button that puts everything back in its place.

## Propose a bot for the official library

The [official library](https://github.com/lore-toolbox/lore-library) is in every copy of Lore Builder. You can propose a bot of yours, without knowing git. You need a free account on GitHub.

1. In **Library**, **My library**, click **Share…** under the bot.
2. Look at what is inside, read the rules, and click **Continue**.
3. **Save the image**, then **Open the form on GitHub**. It is already filled in.
4. Drop the image at the top of the form. When it has become a link, click **Create**.

Lore Builder sends nothing by itself. Everyone can see the form, and download the image, as soon as you send it. A first check then writes on that page what is inside the image. A person reads it, and the answer comes on the same page. If it is accepted, it is added to the library.

**The rules**

- You have the right to share the image and the text.
- No real people.
- No nudity in the image.
- Nothing openly sexual in the text: the scenario, the first messages, the examples and the cards.
- Never anything sexual about a minor, or about a character who looks like one.
- Hard themes, such as war or captivity, are fine with the tag **Mature**. Everything else is for all audiences.

These rules are for the official library only. In your own library, you decide.

GitHub takes an image of up to 10 MB. To send a new version of a bot that is already there, or to have one removed, open another form and say so.

## Propose your own library

You have a [library on GitHub](#put-it-on-git), and it is public? It can be in the **Community** list of the official library. Your bots stay in your repo, and you go on changing them there.

1. In **Library**, choose **Lore Builder** in the menu at the top right.
2. At the bottom, under **Community**, click **Propose yours…**.
3. Paste the address of your repo, and give the name to show.
4. Read the rules, which count for every bot in it, then click **Open the form on GitHub**, and **Create**.

The answer comes on that page. To leave the list, open a new form there and say so.

## Open the library of someone

**My library…** can show the libraries of other people too. The [official one](https://github.com/lore-toolbox/lore-library), with the demo worlds, is already in the list.

1. In **My library…**, click **Add a library…**, and paste its address on GitHub. You need no account.
2. Look around. Only small pictures are downloaded, so a large library opens fast too.
3. Click **↓ Download** on the images that you like. They go to **your** library.
4. From there, click an image to import it into a world, whenever you want.

The list at the top goes from one library to another.

![The library of someone else: small pictures, and a button to download each image to yours](images/libraries.png)

- **A downloaded image says where it comes from**, for example *From Sea tales*.
- **When its author publishes a new version**, it shows **↑ New version**. Nothing changes until you click. Your former image then goes to the trash can, and your worlds stay as they are.
- **It stays apart from your own bots**, under **From others**, and has no button to publish it: its author already did.

If its author published [the source of a world](#the-source-of-a-world), **The whole world**, under its name, has a button **↓ Import**: you get your own copy of the world, with all its files, to change as you like.

To look at a library once, without adding it, choose **Get a world from a link…** in the **Worlds** menu.

Lore Builder asks GitHub for these files when you open such a library, when you open yours and it has downloaded images, and when you load the demo world. GitHub then sees your internet address, as for any page that you open there. If a library has no list of its images, the whole repo is downloaded, up to 100 MB.

## You changed it in SillyTavern

You can export the character from SillyTavern as a PNG, and import it here. What you changed in the character is kept.

If you changed the **lorebook** there, Lore Builder notices. The world keeps its tree, as it was before that change. To get the changed lorebook instead, without the tree, tick the box in the window.
