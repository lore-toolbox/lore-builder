---
title: Let things happen by chance
description: Events that come up by themselves while you play, such as a storm that nobody expects
since: "0.8"
---

# Let things happen by chance

A storm breaks out. A stranger walks in. The lights go off. With an event by chance, your story can surprise you too.

You choose how likely it is and how long it lasts. SillyTavern then rolls the dice by itself, at each reply.

## Make one

1. Click **+** next to **Events**, and give it a name. If you do not see this section, create a card, and choose **Event** as its **Type**.
2. Tick **It happens by chance, while the story goes on**.
3. Choose the numbers. The sentence in bold says what to expect.
4. Write the text, then **Save**.

![A storm with 5% of chance at each reply, that lasts 6 messages, then stays away for 30](images/events.png)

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

JanitorAI knows the chance, the keys and the first message, but not how long an event lasts, nor its pause. There, it lasts for one reply, and it can come back at any time. Choose a smaller chance, or leave these events for SillyTavern.
