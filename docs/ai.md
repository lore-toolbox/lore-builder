---
title: Write with AI
description: Get an API key, set up AI, and know what it costs and what is sent
---

# Write with AI

Describe a card in one sentence, and AI writes a first draft. This is optional: without it, Lore Builder works the same, and none of your texts leaves your computer.

![A suggestion next to the current text, with a short description and keys to tick](images/ai.png)

## What you need

AI models run at a company, the **provider**. You need an account there and an **API key**: a long password that lets a program use your account.

We suggest [OpenRouter](https://openrouter.ai), because one key gives access to many models.

1. Create an account on [openrouter.ai](https://openrouter.ai).
2. Open [Keys](https://openrouter.ai/keys) and create a key. **Give it a spending limit** there, even a small one, so that you never have a bad surprise.
3. Copy the key. It is only shown once.

> **Keep your key secret.** Anyone who has it can spend your money. If you showed it by mistake, delete it on OpenRouter and create another one.

## Set it up

In Lore Builder, open **Settings**, then **AI**.

![The AI settings: the provider, the key and the model](images/ai-settings.png)

1. Paste the key.
2. Choose a **model**. To try without paying, type `openrouter/free`: it picks a free model for you.
3. Click **Test**. If it works, click **Save**.

The key stays on your computer, outside your worlds. It is never in a backup, an export or a world that you share.

The same settings serve for [Learn from a chat](chats.md), for the [contradictions](checkup.md#contradictions) and to [try a bot](try.md). We tried those three with DeepSeek V4.1 Flash, through OpenRouter. Other models can do better or worse.

## What it costs

It depends on the model, and prices change, so look at the [list of models](https://openrouter.ai/models) before you choose. Models have a price for what they read and a price for what they write, counted in tokens. A token is about four letters.

- Before you send, **Write with AI** shows how many tokens the AI will read.
- Each try is a new request, so it costs again.
- Free models exist, with [limits](https://openrouter.ai/docs/api-reference/limits) on how many requests you can send.

## Write a card

1. Open a card, and click **Write with AI…** at the top.
2. Describe your idea: *a retired smuggler who now teaches children to swim*. If the card already has a text, say what to change.
3. Click **Write**. The suggestion appears next to your text.
4. Correct it, or click **Try again**. Tick the short description and the keys that you want.
5. Click **Use this**, then **Save** the card. Until you save, nothing is changed.

**Organize into sections** writes the text under headings, such as Overview and Atmosphere. Untick it to get plain text.

### Start a chat

AI can also draft how a chat starts. Open a bot, and click **Write with AI…** above its **Scenario** or its **First message**. If the field is empty and the bot has a description, you can leave the idea empty too.

The AI is asked to agree with the bot and the world, and to leave your own words and actions to you. A model can still slip, so read it first. As on a card, you see it next to your text, and nothing changes before you click **Use this**.

### In your language

**Language**, in the same window, chooses the language of the text and of the keys. To choose it once for all the cards, use **World settings…**, in the menu under the name of the world.

Choose the language you chat in. If you play in French, a key in English never comes up.

## What is sent

This is about **Write with AI**. The pages of the other features say what they send.

Only when you click **Write**, the provider gets your request, the card, the cards that contain it, the card of the world, and a few words on the cards that are mentioned. For a bot, it gets the fields of the bot instead of the cards that contain it. The window shows this text before you send it. The private notes are never in it.

**Shorten with AI**, in the [prompt of an image](first-world.md#give-it-an-image), sends the text of its box, and nothing else.

Each provider has its own rules on what it keeps, and on what it accepts to write. Free models in particular may keep what you send: read their page first.

## Without a provider

With a strong computer, you can run a model at home, with [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai). It costs nothing, and your texts stay at home. In the settings, choose **Other, or a model on this computer**, and give the address: `http://localhost:11434/v1` for Ollama, `http://localhost:1234/v1` for LM Studio.
