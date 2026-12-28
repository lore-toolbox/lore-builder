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

The demo **Saltmere** comes with a page that is already started, with a map and two portraits. To see it, open **Try a demo…** on the start screen, then **Page of the world…**.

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

## Put it in your library on git

*From version 0.7.* If your [library has a repo](library.md#put-it-on-git), its readers see your bots there. The page can be next to them:

1. In **Page of the world…**, click **Publish to my library…**. You first see what goes out.
2. The page gets a folder with the name of the world, such as `Saltmere/`, with its pictures. In the gallery of the repo, the name of the world now leads there.
3. When you change the page, or a card that it shows, **My library…** shows **↑ Update** next to its name. Nothing goes out by itself.

![My library, with the page of the world under the bots, and whether it is on git](images/library-page.png)

The small trash can, on the same line, takes the page off git. Your world and your choices stay.

- **What you add in that folder yourself stays**, also a `README.md` or a picture that you changed. If the world gets another name, the folder follows at the next update, with everything in it.
- `page.json`, in the folder, tells Lore Builder which files are of the page. Leave it there.
- **With version 0.6 on another computer**, the links of the gallery go away when it publishes. The pages stay. **My library…** then shows a button that puts the links back.

> Only the page goes out, not the cards. But **the images of your bots hold the whole world**: in a public repo, anyone can open one and read the secrets.

## Put it on git with the world

If you [publish your world with git](share.md#publish-with-git), tick **Make it the README of this world on git**. From the next **Publish…**, whoever opens the folder of the world on GitHub sees the page, with its pictures.

- It is made again at each **Publish…**, if the page or its cards changed.
- **A README that you wrote or changed yourself is never replaced.** To go back to the page of the world, remove yours from the repo first.

> The page leaves your secrets out, but the published cards still hold them. In a public repo, anyone can open the cards and read them.
