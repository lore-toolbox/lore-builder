---
title: Use it in SillyTavern
description: Take a lorebook and its characters to SillyTavern, or bring a lorebook from there
---

# Use it in SillyTavern

There are two things to take there: the **world**, which is your lorebook, and the **bots**, the characters you chat with.

## The world

1. In Lore Builder, save your cards. Then click **Export to** at the top right, **SillyTavern**, and **Download**.
2. In SillyTavern, click the book icon at the top, **Worlds/Lorebooks**.
3. Click **Import World Info**, and choose the file whose name ends with `SillyTavern`.
4. Add the world to **Active World(s)** for all your chats, or link it to a character.

> **The world is empty in SillyTavern?** You took the file for JanitorAI. SillyTavern accepts it without an error, but shows nothing. Take the one whose name ends with `SillyTavern`.

Make your changes to the world here, and export again: the file has no tree, so it is not a way to move a world. For that, use [the image of a bot](library.md), which can come back whole.

After the export, Lore Builder tells you if something has no equivalent in SillyTavern, such as a script.

## Bring a lorebook here

You already have a lorebook in SillyTavern? Start from it.

1. In SillyTavern, open **Worlds/Lorebooks**, choose the lorebook, and click the button that exports it. You get a JSON file.
2. In Lore Builder, drop this file on the page. Or click **Import JSON…** at the top right, then **Load from file…**.
3. Look at what is inside, and choose a new world or the open one. Nothing that is there is replaced.
4. The cards arrive in the **inbox**, at the bottom of the tree. Drag each one to its section.

What to expect:

- **An entry without a key** goes to the drafts, since nothing can trigger it. Give it a key, then drag it to a section. An entry that is always there, or found by meaning (🔗), needs no key.
- **The settings that only SillyTavern has**, such as the position or the sticky time, are kept in the card, under **Order and tags**. They go back when you export to SillyTavern, and have no effect on JanitorAI.
- **The order** stays the same, but its numbers become 1, 2, 3…
- **Case and whole words**, when the entry follows the global setting, get the usual one: any case, whole words only.
- **If the entries trigger each other**, tick **The text of a card can trigger other cards** when you export back, under **More options** for a bot.
- **The same file twice**: the cards whose name is already in the world stay out, unless you untick the box.

The lorebook inside a character comes with it: see [Worlds inside an image](library.md#import-one).

## The bots

A bot is the character you talk to. It is not part of the lorebook: the AI gets it with every message, while a card only comes when its keys come up.

Open the **Bots** tab, above the tree, and create one. Or open the card of a character and choose **Make a bot from this card…**. Once it has a bot, the card shows **Open its bot** instead, and the bot shows **Open its card**.

![A bot, field by field, each with its size and a Copy button](images/bots.png)

- The fields have the same names as in SillyTavern. The size of each one is next to it. Their total is sent with every message, so keep it reasonable.
- **Start from a sheet…**, above an empty **Description**, asks for the age, the occupation, the looks, the personality and the habits. Fill in what you like: it becomes the text of the description, which you can then change.
- Click the name, or the pencil next to it, to change it.
- Click the image, or drop one on the bot, to give it an avatar. It can also [write a prompt](first-world.md#give-it-an-image) for your image tool.
- To play it on JanitorAI, see [Bring your bot there](janitorai.md#bring-your-bot-there).
- **Recommended settings for SillyTavern**, under **More fields**, is a text for the people who download the bot. It is optional: a good bot works without it.

### Export a bot

1. Open the bot, and click **Export bot…**.
2. Choose **SillyTavern**. For the other choice, see [JanitorAI](janitorai.md#bring-your-bot-there).
3. Choose **Image (PNG)**: the character is hidden inside its picture. **JSON** has the same content, without the picture.
4. Keep **Include the lorebook** to put it inside the file, and click **Download**.
5. Drag the file onto the SillyTavern page.
6. Open the character. SillyTavern offers to import its lorebook: accept.

Anyone who gets this file can read everything in it.

### Update a bot that is already there

To keep your chats, do not import it as a new character. In SillyTavern, open the character, then:

1. Choose **More… > Replace / Update > Replace with File**, and take the new file.
2. In the same menu, choose **Import Card Lore**. Until then, the character has no lorebook.

What you changed in this character in SillyTavern is lost.

## The bot forgets what just happened

The bot ignores what you said two messages ago? The context of SillyTavern may be too small, often about 4,000 tokens. The character, the cards of the world and the summary go in first. What is left is for the chat, and that can be your last message only.

**To check**, click **…** on the latest reply of the bot, then the **Prompt** button. Look at **Chat History**: if it is only a few hundred tokens in a long chat, this is the cause.

**To fix it**, with a Chat Completion API:

1. Click **AI Response Configuration**, the sliders icon at the top left.
2. Raise **Context Size (tokens)**, for example to 32,000 or more, if your model accepts it. If the slider stops too early, tick **Unlocked Context Size**.
3. Click **Save preset as**, at the top of the same panel, and give it a new name. Otherwise the old size comes back when you choose the preset again.

With a Text Completion API, the slider is named **Context (tokens)**, and its box **Unlocked**. A larger context sends more with each message, so it costs more if you pay by the token.

## Words in double braces

{% raw %}`{{char}}` and `{{user}}`{% endraw %} work on both sides. The pronouns of JanitorAI, such as {% raw %}`{{sub}}` or `{{poss}}`{% endraw %}, do not exist in SillyTavern. After an export, Lore Builder lists where they are: replace them with words. If you like extensions, [SillyTavern-Pronouns](https://github.com/SillyTavern/SillyTavern-Pronouns) can also handle them, with its JanitorAI compatibility macros and the Experimental Macro Engine turned on.
