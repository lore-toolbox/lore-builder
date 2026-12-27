---
title: Present your world
description: Make a page that presents a bot and its world, to paste on a site or to put on git
since: "0.6"
menus: true
---

# Present your world

Readers see your bot before they chat with it. Lore Builder can make a page that presents the bot and its world: a few words, the main places and people, a map, portraits.

Open **Page of the world…** in the menu under the name of the world. On the left is what goes on the page, on the right how it looks. Your choices are saved as you make them, so you can come back and make the page again later.

![The window of the page: the texts on the left, and the page on the right](images/page.png)

## Choose what goes on it

**Nothing goes on the page by itself**, so that no secret slips in.

1. Write an introduction.
2. Under **Choose what goes on the page**, tick the bots and the cards. Your secrets, your drafts and the cards that are off are in a list apart.
3. Each card shows its **short description**. Write another text if you like, for example without a detail that readers should find out by themselves.
4. The arrows change the order. You can also change the headings, for example into your own language.

`*italics*`, `**bold**`, lists with `-` and links such as `[my site](https://example.org)` work in the texts.

**Start from the text of the card** copies the whole text of a card. It was written for the AI, so read it again and take out what a reader should not know.

## Pictures

A bot comes with its own image. For the rest, add a picture, or choose **Only keep its place**.

## Take the page

- **Copy the HTML** or **Copy the Markdown**, then paste it on a site. Sites keep pictures in their own way, so the page only marks their places, with a text such as `[Image: Map of Saltmere]`. Add each picture on the site, and remove the text.
- **Download the page** gives one file with its pictures inside, which opens in any browser. The places without a picture do not show there.

A site can remove some of the formatting. The page only uses simple titles, paragraphs and lists. For JanitorAI, paste it in the source view of the character bio, and check how it looks before you save.

## Put it on git

If you [publish your world with git](share.md#publish-with-git), tick **Make it the README of this world on git**. From the next **Publish…**, whoever opens the folder of the world on GitHub sees the page, with its pictures.

- It is made again at each **Publish…**, if the page or its cards changed.
- **A README that you wrote or changed yourself is never replaced.** To go back to the page of the world, remove yours from the repo first.

> The page leaves your secrets out, but the published cards still hold them. In a public repo, anyone can open the cards and read them.
