---
title: Try a bot
description: Chat with a bot for a moment, and see which cards each message brings
---

# Try a bot

Does your bot sound right? Do the right cards come up? **Try it…**, at the top of a bot, opens a short chat with it.

It uses the same provider as [Write with AI](ai.md#what-you-need), so set that up first.

![A chat with Odile: under each message, the cards that it brought](images/try.png)

## Chat

Write a message and press `Enter`. `Shift` and `Enter` together start a new line.

Under your message are the cards that it brought to the AI, with the words that called them. A card can also be **blocked by its secondary keys**: one of its keys came up, but its exclusions kept it out.

**See what was sent last** shows the whole text that the AI got.

## Change something, and compare

1. Close the window, and change the card or the bot. **Save**.
2. Open **Try it…** again. Your chat is still there.
3. Click **Another answer**. The same message is sent again, with your changes. The earlier answers stay under the new one.

**Start again** goes back to the first message. The chat is not saved: it is gone once you close or reload the page.

## Who you play

Open **Who you play, and how the cards come up** to give your name and a few words about you, or to choose another first message. If the bot has a recommended persona, a button above the chat takes it, with its name.

## It is an approximation

The text is put together like SillyTavern does with its default settings. These things are different:

- Your own preset in SillyTavern changes the answers a lot. JanitorAI has its own way, which is not public.
- The card about the bot itself is left out, as in the usual [export of a bot](sillytavern.md#export-a-bot).
- Scripts, regular expressions as keys, groups of cards and probabilities are not played. An [event by chance](events.md) only comes up when you ask for it, under **Make an event happen**.
- SillyTavern limits how much of the lorebook goes along. Here, all the cards that come up are sent.

## What it costs

Each message sends the bot, its cards and the whole chat again. The window counts the tokens as you go.
