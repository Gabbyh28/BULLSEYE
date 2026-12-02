# BULLSEYE live commentary server

A tiny private server (a Cloudflare Worker, free plan is enough) that makes the commentator
live: after every turn the game sends it what just happened, Claude writes a fresh line for
exactly that moment, and ElevenLabs says it in a natural voice. Your API keys stay here, as
Worker secrets, never in the public site.

## What you need

- A **Cloudflare** account (free): https://dash.cloudflare.com/sign-up
- A **Claude API** key: https://console.anthropic.com → API keys
- An **ElevenLabs** account and API key: https://elevenlabs.io → Profile → API keys
- Node.js 20 or later on a computer

## Set it up (once, about 10 minutes)

1. Pick the voice. In ElevenLabs open **Voices → Voice Library**, find a voice you like that
   speaks Hebrew (try a few with the preview), add it to **My Voices**, and copy its **Voice ID**.
   Paste it into `wrangler.toml` as `ELEVENLABS_VOICE_ID`. If the voice is a man, also set
   `VOICE_GENDER = "male"` so the Hebrew lines speak about themselves in the masculine.

2. In this `worker` folder:

   ```bash
   npm install
   npx wrangler login
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler secret put ELEVENLABS_API_KEY
   npx wrangler secret put ACCESS_TOKEN
   npx wrangler deploy
   ```

   Each `secret put` asks for the value; paste it there (it is not echoed or saved in any file).
   `ACCESS_TOKEN` is any long phrase you make up; it stops strangers from using your keys.
   `deploy` prints the server address, like `https://bullseye-live.<you>.workers.dev`.

3. In the game: **Settings → Commentator → Live commentary**, paste the server address and the
   access phrase, and press **Connect**. Do this once on each device that runs the game.

## How it behaves

- Every turn gets its own line (as well as leg wins, the match start and the end), written for that
  moment: names, the darts, what is left, who is ahead, the head-to-head story.
- The commentator personality in Settings (TV classic, Hype, Friendly roast, Dry wit) still applies.
- A line takes about 2 to 4 seconds to arrive, so it follows the caller's score.
- If the server is slow (over 9 s) or down, the game uses the recorded lines for that moment.

## Cost

Each line is one short Claude request (`claude-opus-5-5` at low effort) and about 60 to 120
characters of ElevenLabs speech. A typical 501 leg is 15 to 25 lines. Claude costs a fraction of a
cent per line; ElevenLabs uses characters from your plan.

## Change things

- Voice or model: edit `[vars]` in `wrangler.toml` and run `npx wrangler deploy` again.
- Another site address (if you move the game): set `ALLOWED_ORIGIN`.
- Logs while you play: `npx wrangler tail`.
