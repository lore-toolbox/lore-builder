---
title: Replay a chat
description: See which cards each reply of a real chat had with it, and which ones never came up
since: "0.6"
---

# Replay a chat

The simulator tells which cards one message brings. A real chat has dozens of messages, and shows more: a card that comes up all the time because of a common word, or one that never does.

You need no AI, and the chat stays on your computer.

1. In SillyTavern, open the menu at the bottom left, then **Manage chat files**. Next to the chat, click the icon to export it as JSONL.
2. In Lore Builder, open the world, and click **Replay a chat…**, under the simulator.
3. Choose the file. In the demo world, there is an example chat to try.

![The replay of a chat: the cards that come up too often, and the ones that never do](images/replay.png)

## Read the result

- **The heaviest** are the messages that bring the most text. Click one to see its cards.
- **Come up with at least half of the replies**: with each card are the keys that called it, and how many times. A common word is often the cause.
- **Never came up**: maybe the chat never speaks of them. If it does, add its words to the keys of the card.
- **Message by message** shows the last message before each reply, the cards that went along with that reply, and what called each one.

A key can also be in the **name of who speaks**: SillyTavern searches the names too, so the card of someone comes up each time they talk.

## Change a key, and compare

1. Click the name of a card. Change its keys, and **save**.
2. Click **Replay a chat…** again. The same chat is played with your changes, and each number that is not the same says what it was before.

The chat stays there until you close or reload the page.

## The settings

They are in the World Info window of SillyTavern too. Use the same values as yours.

- **Messages searched for keys** (*Scan Depth*): how many of the last messages count. With 2, a card stays for the reply after the next message.
- **Most tokens for the cards** (the *budget*): beyond it, the other cards stay out. SillyTavern gives it as a part of the context: 25% of 8,000 tokens is 2,000.
- **The text of a card can call others** (*Recursive Scan*).

## It is an approximation

- It uses your world as it is now, not as it was during the chat.
- Probabilities, groups, delays, scripts, and the cards that stay for some time are not played. The cards with such a setting say so. The [events by chance](events.md) are left out.
- Keys written as regular expressions are searched as plain text.
- JanitorAI does not say how it searches a chat, so this follows SillyTavern.
