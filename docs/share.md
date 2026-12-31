---
title: Share a world, or get one
description: Copy a world that someone shared, or publish your own with git
---

# Share a world, or get one

## Get a world from a link

Someone gave you the address of a world on GitHub, such as `https://github.com/name/repo`:

1. On the start screen, choose **Import…**, then **A link**. When a world is open, it is **Get a world from a link…**, in the **Worlds** menu.
2. Paste the address, and click **Get it**.

![The window to get a world from a link](images/get-world.png)

You get your own copy, in a new folder. You need no account. To try it, use the address of Lore Builder itself, `https://github.com/lore-toolbox/lore-builder`: it contains the demo world.

If the repo is yours and private, the same window works on the computer that runs Lore Builder: git opens it, with the sign-in that it already has. Paste the address that you use with git, such as `git@github.com:name/repo.git`.

Your copy does not follow its author. To get their changes, get the world again: it goes to another folder, and yours is not touched.

A link can also open a **library**: a grid of images, each with a world inside. To keep it in your list, see [Open the library of someone](library.md#open-the-library-of-someone).

## Share yours with a friend

The simple way, if your world has a bot: export it as an image, and send the PNG. It [holds the whole world](library.md).

For everything at once: zip the folder of your world and send it. The start screen shows where that folder is. Your friend extracts the zip, then uses **My worlds**, **Open another folder…**. If the start screen has no **My worlds** yet, it is **Open existing world**.

This zip contains everything, with your drafts, your private notes, your trash can and your backups.

## Publish with git

This part is for people who know **git** a little. It keeps a copy of your world online, for you or for everyone.

### Once, to set it up

1. Install [git](https://git-scm.com).
2. Create an empty repo, on GitHub or elsewhere.
3. Check that git can sign in: `git ls-remote` with the address of your repo must end without an error. Lore Builder signs in the same way, and never sees your password.
4. In Lore Builder, open **Settings**, **Git**, and paste the address.
5. Under it, choose the **name and email** that sign what you publish. Every reader of the repo sees them. GitHub gives you an address that hides yours: copy it from [your email settings](https://github.com/settings/emails). It ends with `users.noreply.github.com`. If git already has your name, you can leave both empty.

### Then, each time

Open **My worlds…**, in the **Worlds** menu. Each world says whether it is on git:

- **+ Publish**: it is not there. Click to send it.
- **✓ On git**: it is there, and the same.
- **↑ Update**: it changed here since you sent it.
- **↓ Get the changes**: it changed there, for example from your other computer.
- **↑↓ Compare…**: it changed on both sides.

If your library is on git too, the line **In the library** is about [the source of the world](library.md#the-source-of-a-world) there. The two are separate: this repo is your own copy, often private, and the library is what you show to others.

For the open world, **Publish…** is also in the menu under its name. The window shows each file that goes out, and whether the repo is public. Nothing is sent before you click **Publish**.

![The Publish window: the repo is public, and the files that go out are listed](images/publish.png)

To show a page about your world to those who open the repo, see [Present your world](page.md#put-it-on-git-with-the-world).

### Private or public?

A repo is public or private as a whole.

- **To keep a copy of all your worlds**, use one **private** repo in the settings. Each world gets its own folder there.
- **To share one world**, give it its own **public** repo, in **World settings…**, in the menu under its name. Then give its address to anyone.

> **What you publish stays in the history of the repo**, even if you remove it later. Do not publish what must stay private.

### GitHub refused my email

Nothing was sent. You asked GitHub to keep your email private, and the changes were signed with it. The window lets you change it: put the address that GitHub gives you, click **Sign with these**, then **Publish**.

### Good to know

- The trash can, the backups and the exports are never sent.
- Drafts are only sent to a private repo, unless you tick **With the drafts**. The [private notes](reference.md#private-notes) follow the same rule. Untick **With the bots** to keep your bots for you.
- If the repo changed since the last time, for example from your other computer, Lore Builder puts both sides together, after a backup of your world. If the same lines changed on both sides, nothing moves, and it tells you which cards.
- **The images of the cards go along**, and come back with the rest.
- On a second computer, or a new one, start with [Get a world from a link](#get-a-world-from-a-link) and the address of your repo. **Publish…** then goes on from there, in both directions. If the world came another way, it warns you that it would replace the one that is online.
- Your library can have [the source of a world](library.md#the-source-of-a-world) too. **To share your bots but keep your files for you**, leave the source out of the library, and use **Publish…** with a private repo.
