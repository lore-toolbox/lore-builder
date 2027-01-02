---
title: Levels of a story
---

# Levels of a story

{% raw %}
A bot goes from stranger to friend, and tells its secret only then:

1. In the form of the bot, open **Levels of the story**, and add them in order, such as Strangers, Regular, Friends. For each one, say what leads to it. If you wish, also say what makes it drop.
2. In the card of the secret, choose from which level it comes up, in **When it triggers**, **From which level of the story**.
3. For SillyTavern, use **Export bot…**, and import the image there, with its lorebook. For JanitorAI, export your world, and [paste the script too](janitorai.md#paste-the-script-too).

The bot then ends each reply with a line such as `[Bond: Friends]`, and SillyTavern, or the script on JanitorAI, reads the last one. There is nothing to set, and no Author's Note to write.

- **The bot is reminded at each reply** of its level, of what leads to the next one, and of what makes it drop. This is in the lorebook that goes with the bot, near the end of the chat. It is in French for a bot in French, and in English for the others.
- **It goes up one level at a time, and can drop by several at once**, after something serious. Without a text of yours in **What makes it drop**, that is violence, a grave insult, a betrayal, or treating the bot again as at an earlier level. Teasing or a small quarrel is not enough. What you write is for the level the bot is at: the same words can be normal between strangers, and hurt a friend.
- **To slow the story down**, fill in **Messages before the next level**. With 30, a level holds for 30 messages, yours and those of the bot, before the bot can go up again. SillyTavern counts them, not the model. A drop never waits. On JanitorAI, this does nothing: a script only sees the last 3 messages, so it cannot count them.
- **To let small things add up**, there are [points for the levels](reference.md#experimental-features), an experimental feature.
- **After a drop, it does not come back for what happened before.** {{user}} has to make up for it, by acts. SillyTavern still sees the drop in the last 20 messages, or more with a slower pace, and the script of JanitorAI in the last 3 only.
- **A drop closes the cards of the higher levels** again. What the bot already told is still in the chat.
- **To start above the lowest level**, for example with Hostile below Strangers, choose the level in **The story starts at**.
- **If it forgets the line**, it keeps its level: SillyTavern looks for the last one in 20 messages. On JanitorAI, a script only sees the last 3 messages. If none has the line, the cards that wait for a level stay out until the bot writes it again.
- **If it goes too fast or too slowly**, or drops for nothing, correct the line yourself, by editing the reply. It depends on the model.
- **In a chat that you already started**, [update the bot](sillytavern.md#update-a-bot-that-is-already-there) in SillyTavern, with **Import Card Lore** too. The chat stays. If you wrote an Author's Note for the levels, empty it.

**Brackenhold with levels**, in **Try a demo…**, [shows them at work](examples.md#levels-of-a-story).

## In SillyTavern and on JanitorAI

Levels work on both. Some things are only possible in SillyTavern, because a script of JanitorAI only sees the last 3 messages:

| | SillyTavern | JanitorAI |
|---|---|---|
| The level goes up and down | Yes | Yes |
| Cards, and what the bot is like, follow the level | Yes | Yes, with [the script](janitorai.md#paste-the-script-too) |
| **Messages before the next level** | Yes | No |
| It remembers a drop | For 20 messages | For 3 messages |
| It finds the level when the bot forgets its line | For 20 messages | For 3 messages |
{% endraw %}
