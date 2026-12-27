---
title: Use it in SillyTavern
description: Take a lorebook and its characters to SillyTavern
---

# Use it in SillyTavern

There are two things to take there: the **world**, which is your lorebook, and the **bots**, the characters you chat with.

## The world

1. In Lore Builder, save your cards. Then click **Export to** at the top right, **SillyTavern**, and **Download**.
2. In SillyTavern, click the book icon at the top, **Worlds/Lorebooks**.
3. Click **Import World Info**, and choose the file whose name ends with `SillyTavern`.
4. Add the world to **Active World(s)** for all your chats, or link it to a character.

> **The world is empty in SillyTavern?** You took the file for JanitorAI. SillyTavern accepts it without an error, but shows nothing. Take the one whose name ends with `SillyTavern`.

This only goes one way: make your changes to the world here, and export again. A character can come back, see [Worlds inside an image](library.md).

After the export, Lore Builder tells you if something has no equivalent in SillyTavern, such as a script.

## The bots

A bot is the character you talk to. It is not part of the lorebook: the AI gets it with every message, while a card only comes when its keys come up.

Open the **Bots** tab, above the tree, and create one. Or open the card of a character and choose **Make a bot from this card…**.

![A bot, field by field, each with its size and a Copy button](images/bots.png)

- The fields have the same names as in SillyTavern. The size of each one is next to it. Their total is sent with every message, so keep it reasonable.
- Drop an image on the bot to give it an avatar.
- For JanitorAI, use the **Copy** button of each field, and paste it there.

### Export a bot

1. Open the bot, and click **Export bot…**. In version 0.3 and earlier, this button is named **Export to SillyTavern…**.
2. Choose **Image (PNG)**: the character is hidden inside its picture. **JSON** has the same content, without the picture. In version 0.3 and earlier, there is nothing to choose: you get the image if the bot has one.
3. Keep **Include the lorebook** to put it inside the file, and click **Download**.
4. Drag the file onto the SillyTavern page.
5. Open the character. SillyTavern offers to import its lorebook: accept.

Anyone who gets this file can read everything in it.

### Update a bot that is already there

To keep your chats, do not import it as a new character. In SillyTavern, open the character, then:

1. Choose **More… > Replace / Update > Replace with File**, and take the new file.
2. In the same menu, choose **Import Card Lore**. Until then, the character has no lorebook.

What you changed in this character in SillyTavern is lost.

## Words in double braces

{% raw %}`{{char}}` and `{{user}}`{% endraw %} work on both sides. The pronouns of JanitorAI, such as {% raw %}`{{sub}}` or `{{poss}}`{% endraw %}, do not exist in SillyTavern. After an export, Lore Builder lists where they are: replace them with words. If you like extensions, [SillyTavern-Pronouns](https://github.com/SillyTavern/SillyTavern-Pronouns) can also handle them, with its JanitorAI compatibility macros and the Experimental Macro Engine turned on.
