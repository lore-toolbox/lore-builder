---
title: Worlds inside an image
description: Keep and share worlds as images, and open a library of them
since: "0.4"
---

# Worlds inside an image

The image of a bot can hold everything: the character, its lorebook, and the world with its tree. One PNG is then all you need to keep a world or to give it to someone.

## Make one

1. In the **Bots** tab, open a bot and give it an image.
2. Click **Export bot…**, choose **Image (PNG)**, keep **Include the lorebook**, and choose **Download**.

SillyTavern reads this file as usual. Lore Builder also finds the world in it, with its tree.

The drafts and the cards that are off stay out, unless you tick the box that includes them. Your other bots are never in the file. Everything else can be read by anyone who gets it.

> **Send the original file.** Many sites and chat apps remake the images, which removes what is hidden inside. When in doubt, zip it.

## Import one

1. Drop the PNG anywhere on the page, except on the form of a bot, where it becomes the bot's image. Or choose **Import from an image…** in the menu at the top left.
2. Look at what is inside: the character, its cards, the recommended persona. Nothing is added yet.
3. Choose where it goes, and click **Import**.

![The import window: the image, what is inside, and where it goes](images/import-image.png)

- **The open world** gets the bot and, if you want, its cards. Nothing that is there changes. If two cards have the same name, Lore Builder tells you.
- **A new world** gets its own folder.
- **A world you already have** is recognized, also under another name. Only the bot is added to it, so that two images of the same world do not make two worlds. It tells you if some cards differ.

The character of someone else, made without Lore Builder, works too. Its lorebook has no tree, so its cards arrive in the inbox: drag each one to its section. A JSON file of a character works the same way.

## Open a library

A library is a repo on GitHub with such images. To open the one of someone:

1. On the start screen, or in the menu at the top left, choose **Get a world from a link**.
2. Paste its address, and click **Get it**. You need no account.
3. Click an image to see what is inside, then import it.

![A library: a grid of characters, each with its world](images/library.png)

## Publish to a library

This part is for people who know **git** a little. [Publish with git](share.md#publish-with-git) explains how to install it, sign in, and choose the name that signs.

1. Create an empty repo for your library. In Lore Builder, open the menu at the top left, **Settings…**, **Git**, and paste its address under **Git repo for your library of images**.
2. In the **Bots** tab, open a bot that has an image, and click **Publish to library…**
3. Look at what goes out: the image, the cards, and your recommended persona if the bot has one. Then click **Publish**.

Publish the same bot again to put its new version in place of the former one. The bot of another world never takes its place, even with the same name.

**My library…**, in the menu, shows your own images. It also works when the repo is private.

> **In a public library, anyone can read everything inside an image**, and it stays in the history of the repo. Only publish an image that you have the right to share.

A world without a bot has no image: make a bot first, or [publish its folder](share.md#publish-with-git).

## You changed it in SillyTavern

You can export the character from SillyTavern as a PNG, and import it here. What you changed in the character is kept.

If you changed the **lorebook** there, Lore Builder notices. The world keeps its tree, as it was before that change. To get the changed lorebook instead, without the tree, tick the box in the window.
