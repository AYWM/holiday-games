# ChaloPlay — Family Holiday & Road-Trip Games

A warm, zero-clutter, real-time multiplayer family game hub designed for living rooms, vacations, and **separate cars on a holiday road trip**.

## Games Included

### 1. Antakshari (Singing Songs)
- **Full-Focus Stage**: Giant editorial letter display (with Hindi Devanagari script right underneath) so everyone in the car can read it at a glance.
- **Live Song & Singer Detection + Synced Lyrics Overlay**: Tap **Sing & Show Live Lyrics** to use **Telegram's open-source TinyASR** (on-device WebAssembly speech-to-text + built-in Silero VAD, supporting Hinglish, Hindi, and English with persistent browser caching) to identify the song & singer via **LRCLIB**, **iTunes**, and **Lyrics.ovh**, then stream a live karaoke-style lyrics spotlight and dancing voice equalizer to **every connected team & car in real time**.
- **Smart Ending-Letter Detection**: Type or auto-fill the song sung to detect the next singable letter and build a shared **Trip Playlist**.
- **Song Hints & Theme Twists**: One-tap Bollywood + English song ideas for every singable letter, plus spontaneous theme rounds (*Road Trip & Travel*, *90s Bollywood Classics*, *Rain & Monsoon*, *Kids & Sing-Along*).
- **1-Team Co-op or Multi-Team**: Play together for a family streak or compete across 2–6 teams / cars.

### 2. Dumb Charades (Guessing Movies)
- **Private Actor-Only Cards**: Only the active actor sees the movie title on their phone; every other car and player sees only the category, word count, visual blanks (`■■■■  ■■  ■■■`), and live synced countdown.
- **130+ Curated Movies**: Toggleable **Bollywood**, **Hollywood**, and **Family & Kids** packs, plus a **Give Movie** mode so another car can challenge the actor with a custom secret title.
- **Pass-the-Phone Privacy**: Tap the secret card to hide/peek anytime if one car shares a single device.

### Multi-Car Sync & Quality-of-Life
- **6-Character Room Codes & Instant Invite Links**: Tap the room code to copy a direct link (`/?room=XXXXXX`) for WhatsApp or chat.
- **Live Emoji Cheers**: Send floating reactions (`👏 🎶 😂 🔥`) across cars with car labels.
- **Trip Memory Timeline**: Keeps a cozy log of every song sung and movie guessed during your trip.
- **Easy to Extend**: Clean modular stage architecture ready for Game 3, Game 4, and beyond.

## Local Development

```bash
bun install      # or npm install
bun run dev      # Vite dev server on http://localhost:5173
bun run build    # Production bundle in dist/
npm start        # Runs Express server on http://localhost:8080
```

## Security Rules Linting

```bash
npm run lint:rules
```
