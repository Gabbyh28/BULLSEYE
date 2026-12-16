# BULLSEYE live commentary server

A tiny private server (a Cloudflare Worker, free plan is enough) that makes the commentator
live: after every turn the game sends it what just happened, Claude writes a fresh line for
exactly that moment, and ElevenLabs says it in a natural voice. Your API keys stay on
Cloudflare as secrets, never in the public site.

Everything below is done in a web browser (a computer is easiest). About 20 minutes, once.
Menu names may be worded a little differently on the sites; look for the closest match.

## Step 1. Claude API key

1. Go to https://console.anthropic.com and sign up (or log in).
2. Add credit: **Settings → Billing** → buy the minimum (a few dollars lasts a long time:
   each line costs a fraction of a cent).
3. **Settings → API keys → Create key**. Name it `bullseye`. Copy the key (starts with
   `sk-ant-`) into a note; it is shown only once.

## Step 2. ElevenLabs key and voice

1. Go to https://elevenlabs.io and sign up.
2. Open **Voices → Voice Library**. Search for Hebrew voices, play the previews, and pick
   the one that sounds most like a sports commentator. Press **Add to my voices**.
3. In **My voices**, open that voice and copy its **Voice ID** (a code like `21m00Tcm4TlvDq8ikWAM`).
   Note whether it is a woman's or a man's voice.
4. Click your name (bottom left) → **API keys → Create API key**. Copy the key.
5. Check your plan allows API use of library voices; if the server later says it has no voice
   or stays silent, a paid ElevenLabs plan may be needed.

## Step 3. Put the server on Cloudflare

1. Go to https://dash.cloudflare.com/sign-up and create a free account.
2. In the left menu: **Workers & Pages → Create** → **Import a repository**
   (it may say "Connect to Git"). Connect your GitHub account and choose the **BULLSEYE** repository.
3. On the setup page:
   - **Project name:** `bullseye-live` (exactly this, it must match the name in `wrangler.toml`)
   - **Branch:** `claude/eager-archimedes-yslek1` (the one the game is published from)
   - Open **Advanced settings** → **Root directory / Path:** `worker`
   - **Build command:** leave empty
   - **Deploy command:** `npx wrangler deploy`
4. Press **Create and deploy** (or **Deploy**). Wait until it says the deployment succeeded.
   If it built the wrong branch, open the Worker → **Settings → Build → Branch control** and set the
   branch above, then redeploy.

## Step 4. Give the server its keys

Open the Worker (**Workers & Pages → bullseye-live**) → **Settings → Variables and Secrets → Add**.
Add these four, one at a time:

| Type   | Name                 | Value |
|--------|----------------------|-------|
| Secret | `ANTHROPIC_API_KEY`  | the Claude key from step 1 |
| Secret | `ELEVENLABS_API_KEY` | the ElevenLabs key from step 2 |
| Secret | `ACCESS_TOKEN`       | a long phrase you make up, e.g. `darts-night-gabby-shai-2026`; the game uses it to prove it's you |
| Text   | `ELEVENLABS_VOICE_ID`| the Voice ID from step 2 |

Press **Deploy** / **Save** after adding them. If you chose a man's voice, also change the text
variable `VOICE_GENDER` to `male` (so the Hebrew lines speak about themselves in the masculine).

Then copy the Worker's address from its overview page, e.g.
`https://bullseye-live.<your-name>.workers.dev`.

## Step 5. Connect the game

1. Open the game → **Settings → Commentator** and pick a personality (not "Off").
2. Open **Live commentary**, paste the server address and the access phrase from step 4,
   press **Connect**. It should say **Connected. The commentator is live.**
3. Do step 5 once on each device that runs the game (phone, laptop, TV browser).

## If something goes wrong

- **"The server did not accept that access phrase"**: the phrase in the game must match
  `ACCESS_TOKEN` exactly.
- **"Could not reach the server"**: check the address (it starts with `https://` and ends in
  `workers.dev`, nothing after it).
- **"Connected, but the server has no voice set"**: `ELEVENLABS_VOICE_ID` is missing.
- **Lines appear but are silent / robotic**: the ElevenLabs key or plan; on the Worker page open
  **Logs** (or **Observability**) while you play to see the error.
- **No lines at all**: the Claude key or billing; check the same logs.

## From a terminal instead (optional)

```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put ELEVENLABS_API_KEY
npx wrangler secret put ACCESS_TOKEN
npx wrangler deploy
```

Then set `ELEVENLABS_VOICE_ID` in the dashboard as in step 4.

## How it behaves

- Every turn gets its own line, plus the match start, leg wins and the end, written for that
  moment: names, the darts, what is left, who is ahead, the head-to-head story.
- The commentator personality in Settings still applies.
- A line takes about 2 to 4 seconds, so it follows the caller's score.
- If the server is slow (over 9 s) or down, the game uses the recorded lines for that moment.
