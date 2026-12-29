---
title: Learn from the demo worlds
description: Links, random events and levels, on cards that you can open and change
since: "0.8"
---

# Learn from the demo worlds

Some things are easier to understand on a finished card. The demo worlds have one of each. Open them in your browser, or on your computer with **File**, **Try a demo…**: you get your own copy, so change anything.

## Links between cards

**Saltmere**, [Bram Tillery](demo/?demo=saltmere&card=characters/bram-tillery.md). Under his text, a link leads to Odile Marsh, and says what is between them: "brings her lamp oil and gossip, and has never been asked in for tea". The bot gets this as a sentence, at the end of his text.

A link can also be in the private notes of a card, and is then only for you. [Odile Marsh](demo/?demo=saltmere&card=characters/odile-marsh.md) has one: she was on the wreck that the bell of the inn comes from. No bot gets it.

## Random events

**Saltmere** has two. Each one shows another way to do it:

| | [The storm](demo/?demo=saltmere&card=events/storm.md) | [The unknown boat](demo/?demo=saltmere&card=events/unknown-boat.md) |
|---|---|---|
| Where | Anywhere | Only when the harbor is in the chat |
| Chance per reply | 5% | 15% |
| Lasts | 8 messages | 6 messages |
| Then | Stays away for 40 messages | Never comes back |

Look at how they are written. Both say what happens now, and that {% raw %}{{char}}{% endraw %} notices it. The text of the boat does not say whose it is: that is for your story to find out.

To see one at once, open the bot of Odile Marsh, then **Try it…**, and tick it under **🎲 Make an event happen**. This needs an AI, so it works on your computer, not in the online demo. [Let things happen by chance](events.md) explains every setting.

## Levels of a story

**Brackenhold with levels** is a demo of its own, on your computer only. Levels are experimental: first turn them on in **File**, **Settings…**, **Experimental**. The demo is then in **Try a demo…**.

The bot of Sella Quickthorn goes from Customer to Companion, Friend, then Confidant. Two cards wait for **Friend**:

- **The Nine Days** is her secret. She only tells it to a friend who asks.
- **The path is gone** is a random event that waits for a level. The path moves behind you in the Old Wood, with 15% of chance, and only once. Sella then admits that she is lost, which she would tell nobody else.

An event can wait for a level as any card does, in **When in the story**. Both also work on JanitorAI, with [a script to paste](janitorai.md#paste-the-script-too). More on levels in the [reference](reference.md#experimental-features).
