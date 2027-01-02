---
title: Learn from a chat
description: Let AI find what your world should remember of a chat, and choose what goes in
---

# Learn from a chat

A long chat reveals things about your world: a neighbor nobody had named, the past of a character, the day the shop is closed. AI can read the chat and propose what the lorebook should keep of it. You decide on each proposal.

It uses the same provider as [Write with AI](ai.md#what-you-need), so set that up first.

## Read a chat

> **To try it first**, choose **Try a demo…** on the start screen (**Worlds**, **Close current world** brings you there), then **Saltmere**. In this world, **Learn from a chat…** has a button **Read the example chat…**: an evening at the lighthouse of Saltmere, invented for this. It still needs AI, and uses about as much as a short chat.

1. In SillyTavern, open the menu at the bottom left, then **Manage chat files**. Next to the chat, click the icon to export it as **JSONL**.
2. In Lore Builder, open the world of this chat. In the menu under its name, choose **Learn from a chat…**, and choose the file. You can also drop it on the page.
3. Look at how many tokens will be sent, and where. Click **Read**.

A long chat is read in parts, one request after the other. **Stop** keeps what was already read. **See the first ones** shows what was found so far, while the rest is read.

Next time, export the same chat again: only the new messages are read. To read an older part again, change **Read from message**, or click **Read it all again**. The proposals that still wait from these messages are then replaced, unless you untick the box. When you read it all again, the ones you refused from this chat are forgotten too.

> **The text of your chat goes to your AI provider**, with the cards that the chat is about. The window shows it before you send it. If that is a problem, use [a model on your own computer](ai.md#without-a-provider), set to read at least 16,000 tokens at once.

## Answer the proposals

![A new card and a change, each with the passage of the chat it comes from](images/proposals.png)

AI only proposes what was **already true before the first message**, and that you would miss in another chat. A debt or a promise from this chat stays out: otherwise, every new chat would begin with it. Finding nothing is normal.

Each proposal is a new card, or something to write in a card that you have. When a fact replaces a sentence that is no longer true, you see both. Under it are the passages of the chat that it comes from. A new card can go inside the place where the person lives or works: change it under **Inside**. If a card has headings, each of them gets a proposal of its own.

- **Change the text** if you want, then click **Accept**. It is written at once.
- **Refuse** it, and it is not proposed again when you read what is new. **Put back**, at the bottom, takes that back.
- **Read a chat…**, at the top, reads another chat, or a newer export of the same one.
- **Reset…**, next to it, forgets all the proposals, the refused ones too, the stories, and up to where your chats were read. Your cards and bots do not change.
- **Close** the window whenever you like. What you did not answer waits in **Learn from a chat…**.

AI makes mistakes. When it quotes words that are not in the chat, the proposal has a warning: check these first.

When someone finds out the answer to something in the chat, such as the cause of a problem, the proposal has a warning. In a card, every new chat would start with the answer known.

If the characters play a game, read a book or tell a dream, its plot belongs to **Happened in this story**, not to your cards. Small models can still mix them up: refuse such a proposal.

**Small details**, closed at first, has what the AI finds less important. You can leave it closed: short cards work better.

### The character you chat with

What concerns your bot goes to its description, if it is one of the bots of this world. Its own card in the lorebook does not change.

### Happened in this story

What happened between you and the characters is told here in a few sentences, and never goes into your world by itself. To go on with the same story in a new chat, click **Copy**, and paste it into the **Author's Note** of that chat in SillyTavern.

### About you

You can play the same world with another persona, so your name stays out: the text says {% raw %}`{{user}}`{% endraw %}. What the characters learned about you is in **Happened in this story**. If a proposal still says something about you, it is apart, under **About you**. Accept it only if it is true from the start, and whoever you play.

## What is kept

Your chat is not copied. Lore Builder remembers how far it read, the proposals with their short passages, the few sentences on the story, and the last answers of the AI, in its own folder on your computer. They are never in a backup, an export or a world that you share.
