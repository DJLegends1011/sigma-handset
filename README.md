# Handset (prototype)

PROTOTYPE. An in-world phone for roleplay chats in Project Σ, in the spirit of Lumiverse's Pocket, built on Sigma's own extension doors.

**Round 1 verdict (2026-11-29):** the floating handset (B) wins. The chat-window messenger (A) and the dock (C) were dropped; they're kept at commit `5bfa17d`.

Switch it on in Settings > Extensions and open any chat:

- A round **launcher** sits over the conversation, with an unread badge that shakes when a text comes in. Drag it anywhere; tap it to open the phone.
- The **phone** floats beside the chat (drag it by its frame) and goes full screen on a phone. Home screen: the story's clock and weather, apps, and a dock with Messages, People and Timeline.
- A **phone card** inside the newest reply shows the latest texts, the way they would appear in the story; tap it to open that thread.
- The bar at the top (above the composer on a phone) has **Text**, which fakes an incoming message.

Stub data only: no model is called, nothing is stored, texting gets canned replies. "Continue to arrival" and "Reference in roleplay" show what they would do.

## Next steps

- Pick a placement (or a mix), then build it for real: server half (stored phone state, `{{phone}}` macros, `<phone>` tags parsed in `reply.final`), real replies through `ctx.llm`, the story clock.
- Handing the scene back to the roleplay waits on a Reaper request (a reply command without a user message).
