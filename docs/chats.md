---
title: Learn from a chat
description: Let AI find what your world should remember of a chat, and choose what goes in
since: "0.5"
---

# Learn from a chat

In a long chat, your world grows: a new neighbor, a promise, a key that changes hands. AI can read the chat and propose what the lorebook should remember of it. You decide on each proposal.

It uses the same provider as [Write with AI](ai.md#what-you-need), so set that up first.

## Read a chat

1. In SillyTavern, open the menu at the bottom left, then **Manage chat files**. Next to the chat, click the icon to export it as **JSONL**.
2. In Lore Builder, open the world of this chat. In the menu under its name, choose **Learn from a chat…**, and choose the file. You can also drop it on the page.
3. Look at how many tokens will be sent, and where. Click **Read**.

A long chat is read in parts, one request after the other. **Stop** keeps what was already read. **See the first ones** shows what was found so far, while the rest is read.

Next time, export the same chat again: only the new messages are read. To read an older part again, change **Read from message**.

> **The text of your chat goes to your AI provider**, with the cards that the chat is about. The window shows it before you send it. If that is a problem, use [a model on your own computer](ai.md#without-a-provider), set to read at least 16,000 tokens at once.

## Answer the proposals

![A new card and a change, each with the passage of the chat it comes from](images/proposals.png)

Each proposal is a new card, or a fact to add to a card that you have. When a fact replaces a sentence that is no longer true, you see both. Under it is the passage of the chat that it comes from.

- **Change the text** if you want, then click **Accept**. It is written at once.
- **Refuse** it, and it is not proposed again. **Put back**, at the bottom, takes that back.
- **Close** the window whenever you like. What you did not answer waits in **Learn from a chat…**.

AI makes mistakes. When it quotes words that are not in the chat, the proposal has a warning: check these first.

### The character you chat with

What concerns your bot goes to its description, if it is one of the bots of this world. Its own card in the lorebook does not change.

### About you

You can play the same world with another persona, so your name stays out: the text says `{{user}}`. What others promised you, or know about you, is apart, under **About you**. Accept it only if it stays true whoever you play.

## What is kept

Your chat is not copied. Lore Builder remembers how far it read, and the proposals with their short passages, in its own folder on your computer. They are never in a backup, an export or a world that you share.
