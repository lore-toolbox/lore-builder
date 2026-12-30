---
title: Bring your notes from Obsidian
description: Turn a vault of Obsidian, or any folder of Markdown notes, into the cards of a world
since: "0.7"
menus: true
---

# Bring your notes from Obsidian

If your world is in Obsidian, or in any folder of Markdown files (`.md`), its notes can become cards. Your notes are only read: nothing changes in your vault.

This is a copy, made once. What you change later in a note does not reach its card.

## Import a vault

1. On the start screen, choose **Import…**, then **Notes**: you first give a name to the new world. To add them to a world that is open, choose **Import notes…** in the menu under its name.
2. Click **Choose a folder…** and pick your vault, or only one of its folders. Your browser asks to "upload" it: the notes only go to Lore Builder, on your computer. **Choose files or a zip…** works too, and you can drop them on the page.
3. Look at the cards. Click a note to see what it becomes. Nothing is added yet.
4. Untick what you do not want, and click **Import**. Your world is backed up first.

![The import window: where each folder goes, and the cards that the notes become](images/import-notes.png)

> **Take what your story needs, not everything.** In a chat, the cards that come up share a limited space. A few dozen good ones work better than a whole vault.

## Where the cards go

**Where each folder goes** has one line for each folder. A folder named *Characters*, *NPCs* or *Places*, for example, is recognized. For the others, choose a type, the inbox, or **Leave out**.

- **A folder inside becomes a card** that holds the others. If it has a note of the same name, that note is its card.
- **A note that says its type follows it**: `type: location`, or a tag such as `#npc`.
- **`parent: "[[Harbor]]"`** puts the note inside that card.
- **A note with the name of a card that you already have** is not ticked. Your card never changes. What was inside that note goes inside your card.

## What a note becomes

| In the note | In the card |
|---|---|
| its name, or `title` | the name, and a key |
| `aliases` | keys |
| `summary`, or a short `description` | the short description |
| links, such as `[[Harbor]]` | plain words: *Harbor* |
| `%% a comment %%` | the [private notes](reference.md#private-notes), that only you see |
| other properties, such as `age: 48`, and the tags | the private notes too |
| pictures, and Dataview searches | left out |

Cards that name each other are linked in the editor, so most of your links come back by themselves.

After the import, look at the **Checks**, at the top right. They tell you which cards are too long, and which keys are too common. Then type a message in the simulator to see what comes up.
