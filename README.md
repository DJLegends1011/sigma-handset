# Handset

An in-world phone for roleplay chats in [Project Σ](https://github.com/Sillyanonymous/ProjectSigma), in the spirit of Lumiverse's Pocket, built on Sigma's own extension doors. No regex scripts needed.

> Made by a community member, not the Σ team. Read "What it reads, writes and sends" below before you install.

<p>
  <img src="docs/images/mobile-thread.png" width="240" alt="A text thread with Kirishima in the Phone window on a phone">
  <img src="docs/images/desktop.png" width="560" alt="The phone floating over a Sigma chat on desktop, with phone cards in the reply">
</p>

## What it does

- **On desktop, a floating phone** over the open conversation: a round launcher (drag it anywhere; it remembers where) opens a handset you can drag by its frame.
- **On a phone, a Phone window** like Gallery or Lorebooks: its tile sits under Windows in the chat's options, with a dot when texts are waiting.
- **Text anyone in the story**, or start a group. They answer through your own model, in their own texting voice, from their card (the chat's character) or what the story showed of them, with the recent roleplay as context.
- **Characters text you from the story.** The roleplay writes `<phone from="Kirishima" to="{{user}}">on my way</phone>` (or `chat="Class 3-A"` for a group) inside its reply. The reply shows it as a phone card, and the text lands in the phone.
- **Swipes and deletes just work.** Texts the story wrote live in the reply itself, so a swipe or delete takes them away and swiping back brings them back. Texts you type on the phone follow the reply they were sent after, the same way.
- **The roleplay knows the phone**: the clock, the recent texts and how to send a text go into the prompt. Your display regex scripts still run on replies that hold texts.
- **A live clock**: real time (your device), or story time that you set and that runs on live from there, with timeskips. Changing the clock never moves texts already sent.
- **Each chat keeps its own phone**, in the chat's own data, so it travels with branches and exports.

| Reply with phone cards | Phone under Windows | Home | Clock | New message |
|---|---|---|---|---|
| <img src="docs/images/mobile-cards.png" width="160"> | <img src="docs/images/mobile-windows.png" width="160"> | <img src="docs/images/mobile-home.png" width="160"> | <img src="docs/images/mobile-clock.png" width="160"> | <img src="docs/images/mobile-new.png" width="160"> |

The Notes, Camera, Social and Trackers tiles on the home screen are placeholders for later versions.

## Install

1. Open **Settings > Extensions**, paste `https://github.com/DJLegends1011/sigma-handset` and press **Install** (or copy this folder into `extensions/installed/handset/`).
2. Switch **Handset** on (it starts off) and restart Sigma once, since it has a server half.

Needs Sigma 1.4.0 or newer (extension API 2.11).

## Settings

Settings > Extensions > Handset:

| Setting | Default | What it does |
|---|---|---|
| Connection for texting | The one the chat uses | The model that answers your texts. A small, fast model is plenty. |
| Where the phone goes in the roleplay's prompt | Inside the conversation | Or before or after it, or "Only where a preset writes `{{phone}}` and `{{phone_rules}}`" to place it yourself. |
| Messages back from the newest | 1 | How deep inside the conversation the phone block sits. |
| Recent texts the roleplay sees | 8 | How many recent texts go into the prompt. |
| Tell the model how to send a text | On | Turn it off if your preset already teaches the `<phone>` tag. |

## What it reads, writes and sends

- **Reads** the open chat's messages, its character card (name, description, personality) and your persona name.
- **Writes** only the chat's own extension data (contacts, conversations, the texts you typed and their answers, read marks, the clock). It never edits your messages.
- **Sends** a texting prompt (the contact's card or what the story showed of them, the last 8 roleplay messages and the thread) to the connection you picked, and nowhere else.

## Not yet

- Notes and Calendar are next. Later: photos from the card's gallery, a camera, a social feed, trackers, voice.
- Handing the scene back to the roleplay when someone arrives ("Continue to arrival") waits on a Sigma feature (a reply command without a user message).
- Deleting a single text. Texts hidden by a Regenerate can't be brought back yet.

Ideas and bugs: [open an issue](https://github.com/DJLegends1011/sigma-handset/issues).

## Tests

```bash
node --test test/handset.test.mjs   # boots a throwaway Σ with a mock model; set SIGMA_DIR to your Σ checkout
```

## Licence

GPL-3.0, see [LICENSE](LICENSE).
