# Handset (prototype)

PROTOTYPE, round 1. An in-world phone for roleplay chats in Project Σ, in the spirit of Lumiverse's Pocket, built on Sigma's own extension doors. This round answers one question: **where should the phone live in a Sigma conversation?**

Switch it on in Settings > Extensions, open any chat, and use the floating **Handset prototype** switcher (top of the screen on desktop, above the composer on a phone; `Alt+←/→` cycles):

| Variant | Placement | Navigation |
|---|---|---|
| A · Window | a Σ chat window (header button) | messenger with a tab bar: Messages / People / Timeline |
| B · Handset | a floating, draggable device opened from a launcher | a home screen of apps, home indicator |
| C · Dock | a pane beside the chat (collapsible); on a phone a peek bar above the composer that opens a sheet | Σ segmented control, list + thread side by side when wide |

Every variant also draws a phone card inside the newest reply, the way texts would show in the story. **Text** in the switcher fakes an incoming message.

Stub data only: no model is called, nothing is stored, texting gets canned replies. "Continue to arrival" and "Reference in roleplay" show what they would do.

## Next steps

- Pick a placement (or a mix), then build it for real: server half (stored phone state, `{{phone}}` macros, `<phone>` tags parsed in `reply.final`), real replies through `ctx.llm`, the story clock.
- Handing the scene back to the roleplay waits on a Reaper request (a reply command without a user message).
