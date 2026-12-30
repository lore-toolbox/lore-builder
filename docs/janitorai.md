---
title: Put it on JanitorAI, and bring it back
description: Send your lorebook to JanitorAI, or bring an existing one into Lore Builder
---

# Put it on JanitorAI, and bring it back

Lore Builder and JanitorAI do not talk to each other. You carry your lorebook from one to the other with copy and paste, as a block of text called JSON. You never have to read it.

## Bring your lorebook in

You already have a lorebook on JanitorAI:

1. On JanitorAI, open the lorebook and switch to its `<>` view. Select **all** the text and copy it.
2. In Lore Builder, open your world, or create one for it.
3. Click **Import JSON…** at the top right, paste, then click **Import**.

Each card goes to the section of its type: the characters under **Characters**, and so on. Cards without a type arrive in the **inbox**, at the bottom of the tree. Then drag the cards into each other to build your tree.

Nothing is lost on the way. Settings that Lore Builder does not know are kept, and go back to JanitorAI as they were.

## Send it to JanitorAI

1. Save your cards. Then click **Export to** at the top right, **JanitorAI**, and **Copy to clipboard**.
2. On JanitorAI, open the lorebook, switch to its `<>` view, and paste over what is there. Then save.

![The Export to menu, with JanitorAI and SillyTavern](images/export.png)

For a first lorebook, create an empty one on JanitorAI and do the same.

### Bring your bot there

JanitorAI can import the PNG of a bot, and fills in all its fields. But **it does not take the lorebook that is inside**. So there are two files, and sometimes three.

1. Open the bot in the **Bots** tab, and click **Export bot…**. Or choose **Export to**, then **A bot…**.
2. Choose **JanitorAI**, and follow the steps of the window in their order:
   1. **The bot**: download the PNG, and import it on JanitorAI when you create a character.
   2. **The lorebook**: copy it, paste it in an empty lorebook there, and assign it to your bot.
   3. **The script**, only if your world needs [one](#paste-the-script-too).

![The window for JanitorAI, with a button for each file](images/bot-janitorai.png)

This window is there from version 0.9. In an earlier version, choose **Export bot…** for the PNG, then **Export to**, **JanitorAI** for the lorebook.

The bot of someone else works too: add its image to [your library](library.md#play-one), and click its download button.

### After you added new cards

JanitorAI gives each new card a number, its id, to recognize it later. Bring these numbers back once: copy the JSON from the `<>` view again, and import it in Lore Builder. If you forget, nothing breaks. Lore Builder reminds you after an export.

### Paste the script too

*From version 0.8.* This is only for a world with [events that last or have a pause](events.md), or with a bot that has [levels](reference.md#experimental-features). A lorebook of JanitorAI cannot do these, so Lore Builder writes a script for them. You do not have to read it.

1. After the lorebook, Lore Builder says **One more thing to paste: the script**. If a bot has levels, choose for which bot it is. Then click **Copy to clipboard**.
2. On JanitorAI, open **Scripts** in the menu of your profile, then **Create New Script**. Choose **Advanced**, not Lorebook.
3. Paste the script over what is there, and save.
4. Assign it to your bot, next to the lorebook.

![The window for the script, after the one for the lorebook](images/script.png)

The cards in the script are off in the lorebook, or they would come twice. That is normal: leave them off there.

When you change one of these cards, export again, and paste both.

To see what the script does, open **Test Chat** with your bot, then **Show Debug Panel**. At each message, a line gives the number of the reply, the level, and the cards that came up.

## You changed something on both sides

You can also edit your lorebook on JanitorAI. Bring it back with **Import JSON…** as above:

- What changed only on JanitorAI is updated here.
- What changed only here is kept.
- If the same text changed on both sides, you see both versions and choose.

![Both versions of a text side by side, with the differences underlined](images/import.png)

The text you did not keep goes to the trash can. An import never deletes a card: it tells you which ones are no longer on JanitorAI.

> **A good habit:** if you edited on JanitorAI, import before you export. An export replaces everything that is there.
