# lckyones

A SillyTavern extension for long RP, all in one screen (magic wand → lckyones):

- **Scene:** keeps track of place, time, who's there and what they're wearing
- **Relationships:** how each character sees the others, changing over time
- **Secrets:** hidden truths about the world and the NPCs, with clues (never about your own character)
- **Banned phrases:** a fixed list + phrases the AI repeated in 3 or more of the last 20 replies
- **Protection:** cuts the reply where the bot starts writing for your character (no AI involved)
- **Surprise:** the AI comes up with something unexpected from the chat for the next reply, by hand or every X replies

The model leaves a hidden block at the end of each reply with only what changed. It doesn't show in the chat, it's stripped from the history, and it undoes itself on swipe, edit or deleted message. Everything can be edited on the screen.

Install: **Extensions → Install Extension** → `https://github.com/canibalis/lckyones`

Companion preset: [`preset/afterhours.json`](https://raw.githubusercontent.com/canibalis/lckyones/main/preset/afterhours.json)

## Sidebar
A small ♡ button on the right edge of the screen opens a scene summary: where, who's there, outfits, relationships, kept secrets and the queued surprise. The "edit" button opens the full screen. You can turn it off under "Sidebar" inside the extension.

## Token use
This extension makes every reply cost more tokens, so keep an eye on it if your API or proxy has limits:
- Every message sends extra text to the AI: the scene, relationships, secrets, banned phrases and the reminder about the hidden block. The longer the chat and the more you track, the bigger it gets.
- Every reply also has the AI write the hidden block at the end, which counts as output.
- A surprise adds one more instruction on that reply, and it can make the AI think for longer.

To spend less, turn off the parts you don't use (each one has its own switch), or turn the whole extension off for chats where you don't need it.
