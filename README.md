# Handset

An in-world phone for roleplay chats in Project Σ, in the spirit of Lumiverse's Pocket, built on Sigma's own extension doors.

- **A floating phone** over the open conversation: a round launcher (drag it anywhere; it remembers where, on desktop and phone separately) opens a handset you can drag by its frame. On a phone it goes full screen.
- **Texting through your own model.** Text anyone in the story, or start a group. They answer in their own texting voice, from their card (the chat's character) or what the story showed of them, with the recent roleplay as context. Pick the connection in Settings > Extensions > Handset (default: the chat's own).
- **Characters text you from the story.** The roleplay writes `<phone from="Kirishima" to="{{user}}">on my way</phone>` (or `chat="Class 3-A"` for a group) inside its reply; the reply shows it as a phone card, and the text lands in the phone. Because these texts live in the reply itself, a swipe, edit, delete or branch never leaves a stale text behind.
- **The roleplay knows the phone**: the clock and the recent texts, plus how to send a text, go into the prompt (inside the conversation by default). Or set placement to "Only where a preset writes" and place `{{phone}}` and `{{phone_rules}}` yourself.
- **A live clock**: real time (your device), or story time that you set and that runs on live from there. Timeskips in the Clock app. Changing the clock never moves texts already sent.

Each chat keeps its own phone (in the chat's own data), so it travels with branches and exports.

## Not yet

- Handing the scene back to the roleplay when someone arrives ("Continue to arrival") waits on a Sigma feature request (a reply command without a user message).
- Reference a phone conversation in the roleplay, notes, trackers, social apps, camera, voice; home-screen widgets, wallpaper from the card, a notification banner.

## Development

- `node --test test/handset.test.mjs` (boots a throwaway Sigma with a mock model; `SIGMA_DIR` defaults to `D:/ProjectSigma-main`).
- The look came from a prototype round on `prototype/ui-variants` (verdict: the floating handset).
