---
title: Worlds inside an image
description: Bring in the image of a character, with its world or its lorebook
since: "0.4"
---

# Worlds inside an image

The image of a bot can hold everything: the character, its lorebook, and the world with its tree. One PNG is then all you need to keep a world or to give it to someone.

## Make one

1. In the **Bots** tab, open a bot and give it an image.
2. Click **Export to SillyTavern…**, keep **Include the lorebook**, and choose **Download**.

SillyTavern reads this file as usual. Lore Builder also finds the world in it, with its tree.

The drafts and the cards that are off stay out, unless you tick the box that includes them. Your other bots are never in the file. Everything else can be read by anyone who gets it.

> **Send the original file.** Many sites and chat apps remake the images, which removes what is hidden inside. When in doubt, zip it.

## Import one

1. Drop the PNG anywhere on the page, except on the form of a bot, where it becomes the bot's image. Or choose **Import from an image…** in the menu at the top left.
2. Look at what is inside: the character, its cards, the recommended persona. Nothing is added yet.
3. Choose where it goes, and click **Import**.

- **The open world** gets the bot and, if you want, its cards. Nothing that is there changes. If two cards have the same name, Lore Builder tells you.
- **A new world** gets its own folder.
- **A world you already have** is recognized, also under another name. Only the bot is added to it, so that two images of the same world do not make two worlds. It tells you if some cards differ.

The character of someone else, made without Lore Builder, works too. Its lorebook has no tree, so its cards arrive in the inbox: drag each one to its section. A JSON file of a character works the same way.

## You changed it in SillyTavern

You can export the character from SillyTavern as a PNG, and import it here. What you changed in the character is kept.

If you changed the **lorebook** there, Lore Builder notices. The world keeps its tree, as it was before that change. To get the changed lorebook instead, without the tree, tick the box in the window.
