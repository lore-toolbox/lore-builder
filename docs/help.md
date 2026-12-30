---
title: Something doesn't work?
description: Answers to the usual problems
menus: true
---

# Something doesn't work?

## Lore Builder does not start

- **Did you extract the whole zip?** It does not work from inside it.
- **Did Windows or macOS block it?** See [Install and start](install.md#3-start-it).
- **Is it the right zip?** On a Mac, there is one for Apple chips and one for Intel.

## The page does not open, or stopped working

Look for the small window of Lore Builder. It must stay open while you work.

- If it is closed, start Lore Builder again, then reload the page.
- If it is open, use the address it shows, usually <http://localhost:4545>.

## The import says that the JSON is incomplete

Some of the text was not copied. On JanitorAI, click in the `<>` view, press `Ctrl+A` to select everything (`Cmd+A` on a Mac), and copy again.

## A card never comes up in the chat

Type the same message in the **Simulator**, on the right.

- **The card is not listed:** its keys are not in the message. Add the words that people really use, in the language of the chat.
- **The card is blocked:** its secondary keys stop it. Look at **With secondary keys, trigger only if**.
- **The card is listed:** the lorebook on JanitorAI may be older than yours. [Export it again](janitorai.md#send-it-to-janitorai), and save it there. On JanitorAI and in SillyTavern, other settings also count, such as the space left for the lorebook.

Also check that the card is not in **Drafts** and that it is **Enabled**.

## A card comes up all the time

One of its keys is too common. Use a more precise one: *harbor inn* rather than *inn*. You can list the words to avoid in **World settings…**, in the menu under the name of the world: the checks then warn you.

If you have a chat of SillyTavern, [replay it](replay.md) (from version 0.6): it shows which cards come up too often, and the key that calls them.

## I lost a card, or a text

1. Look in the **Trash can**, at the bottom left.
2. If it is not there, open the menu under the name of the world, then **Backup**, then **Load backup…** (**Restore backup…** in version 0.3 and earlier). The world as it is now is backed up first, so you can come back.
3. A whole world that you deleted is in the **Trash can** too. It is also at the bottom of [**My worlds**](first-world.md#all-your-worlds). In version 0.3 and earlier, look in **Deleted worlds…**, in the menu.

## My world is empty in SillyTavern

You took the file for JanitorAI. See [Use it in SillyTavern](sillytavern.md#the-world).

## Write with AI fails

- **Refused the key:** copy it again, without a space, or create another one.
- **No credit, or too many requests:** look at your account at the provider, or choose another model.
- **The text is in the wrong language:** choose the **Language** in the window. Some small models follow it badly: try another one.

[Write with AI](ai.md) explains how to set it up.

## Learn from a chat proposes the wrong things

Small models miss more, and propose more trivia. Try another one first, then **Read it all again**.

If it stays bad, help us to improve it:

1. In **File**, **Settings…**, **Debugging**, tick **Show debugging tools**, and save.
2. In the menu under the name of the world, choose **Learn from a chat…**, then **Export as JSON…** at the top. There is no need to read the chat again.
3. Attach the file to [an issue](https://github.com/lore-toolbox/lore-builder/issues), and say what you expected.

- **It has** the proposals, the answers of the AI, the model, and the version of Lore Builder.
- **It does not have** your key, the folders of your computer, or the whole chat. The name of your persona is replaced by `{{user}}`.
- **It quotes your chat**, and everyone can read an issue. If the chat is private, do not attach the file: describe the problem instead.

The chat itself helps even more, but only add it if you are happy to share it.

## Where are my worlds?

In a folder of your computer, normally `world-builder` in your home folder. The start screen shows the folder of each one. They are not in the folder of Lore Builder, so you can delete that one when you update. To try things away from them, start [a separate copy](reference.md#a-separate-copy-to-try-things).

## It is something else

[Open an issue](https://github.com/lore-toolbox/lore-builder/issues) on GitHub, which needs a free account. Say:

- your version, in **Help**, **About…** (at the top right of the page in version 0.3 and earlier),
- your system: Windows, Mac or Linux,
- what you did, and what happened. A screenshot helps.

Everyone can read it: hide what must stay private in your world, and never show your API key.
