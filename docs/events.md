---
title: Let things happen by chance
description: Events that come up by themselves while you play, such as a storm that nobody expects
since: "0.8"
---

# Let things happen by chance

A storm breaks out. A stranger walks in. The lights go off. With an event by chance, your story can surprise you too.

You choose how likely it is and how long it lasts. The dice then roll by themselves, at each reply, in SillyTavern and on JanitorAI.

## Make one

1. Click **+** next to **Events**, and give it a name. If you do not see this section, create a card, and choose **Event** as its **Type**.
2. Tick **It happens by chance, while the story goes on**.
3. Choose the numbers. The sentence in bold says what to expect.
4. Write the text, then **Save**.

![A storm with its chance at each reply, how long it lasts and its pause, and a sentence that says what to expect](images/events.png)

- **Where**: anywhere, or only when one of its keys is in the chat, such as the name of a place.
- **Chance per reply**: with 5%, it takes about 20 replies on average. It can also be the first one, or the fiftieth.
- **Lasts**: for how many messages it goes on. Your messages count too, so 6 messages are 3 replies of the bot.
- **Pause**: once it is over, how many messages before it can come back.
- **Not before message**: leaves the start of the story alone.
- **Only once in a chat**: it never comes back.
- **Group**: give several events the same word, such as `weather`, and only one of them goes on at a time. SillyTavern first picks one of the group, then rolls the dice for it. So three events with 30% each give about 30% together, not 90%. SillyTavern cannot do a group, a duration and a pause at once: such an event stops after one reply. Leave one of the three empty.

The demo worlds have [some that you can open](examples.md#random-events).

## Write its text

The bot gets this text while the event goes on, near the end of the chat. Say what happens **now**, and what to do with it:

> A storm breaks over the harbor. {% raw %}{{char}}{% endraw %} notices it, and it changes the scene.

A text that only describes, such as "Storms are common here", changes nothing in the scene.

Until it happens, nothing tells the bot about it: the event is not in the automatic lists of other cards, and neither are the links that lead to it.

## Try it without waiting

- **Try it…**, on a bot, has **🎲 Make an event happen**. Tick one to see what the bot does with it.
- The **simulator** shows the chance of each event, and does not count it in the total.
- **Replay a chat** leaves these events out, and names them.

## In SillyTavern

[Export](sillytavern.md) as usual, there is nothing to set there.

- If you swipe a reply, the dice may be rolled again.
- A new chat starts from nothing.
- If you change your world and import it again during a chat, SillyTavern may forget what is going on. An event can then come up again, even one that happens only once.

## Wait for a level of the story

With the [levels](reference.md#experimental-features), which are experimental, an event can also wait: a friend may see things that a stranger does not. Choose the level in **When in the story**. Once it started, the event goes on to its end.

## On JanitorAI

A lorebook cannot do this there, but a script can, and Lore Builder writes it for you. [Export as usual](janitorai.md#paste-the-script-too): after the lorebook, you get the script to paste too.

The chance, the duration, the pause and the groups are the same as in SillyTavern. A few things differ:

- If you swipe a reply, the dice stay the same. Each new chat has its own surprises.
- JanitorAI only shows the last 3 messages to a script. So if an event has a place **and** happens only once, the script chooses one stretch of 10 replies in each chat. If the story goes to that place during these replies, it happens. If not, it does not happen in this chat.
- For the same reason, an event that waits for a level and happens only once can come back, after 30 replies.
- An event with a chance but no duration and no pause needs no script: it stays in the lorebook.
