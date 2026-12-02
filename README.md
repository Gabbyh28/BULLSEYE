# 🎯 BULLSEYE — Darts Scoring Arena

A live darts scorer with a real-time 3D dartboard (WebGL, falling back to a hand-built SVG board). Tap exactly where each dart lands. BULLSEYE scores it, suggests checkouts, calls the big moments and keeps lifetime stats.

## Features

- **8 game modes:** 501 · 301 · 701 (optional double-out), Cricket, Around the Clock, Shanghai, Killer, High Score
- **Formats:** single game, legs & sets (rotating starter), knockout tournament with byes and a live bracket
- **Team play:** with 4 or 6 players, switch on Teams to pair 1 & 2, 3 & 4… Each team shares one score, teammates alternate turns automatically, and every dart still counts toward the stats of whoever threw it
- **Two ways to score:** tap the board (hover/drag-to-aim preview with a touch loupe) or use the S/D/T keypad
- **Checkout routes** for every finish up to 170, aware of how many darts are left
- **Undo anything:** darts, turns, even a leg-winning dart; or tap one dart of the current turn to fix just that dart (the turn is rescored)
- **Match report:** a worm chart of every leg, a stats table, key moments and player of the match
- **Player intro videos:** give a player a short video of themselves throwing. When they throw the winning dart, the cinematic opens on their video, which stops mid-flight (just before the dart reaches the board) and hands over to the 3D camera, which lands the dart in the exact winning bed. Only a real bullseye finish lets the video play to its own bullseye ending. Videos can be added per device (avatar menu → Add intro video), or shipped with the site **encrypted**: `players/` holds only AES-256-GCM files (even the list of names is encrypted), and each device unlocks them once with the group password (lobby → Unlock videos, or Settings). To add or replace videos: `CLIP_PASSWORD='…' node tools/encrypt-clips.mjs players "name=video.mp4@cut" …`, where `cut` is the second to stop at; re-running with the same password keeps the key, so unlocked devices stay unlocked (plain videos are git-ignored and never committed). Players without their own video get one of three shared clips of a faceless thrower (`players/anon/`, public, no real faces), picked at random and cut mid-flight the same way
- **League season:** a League tab for your group. Pick the players, play everyone once or home and away; one-on-one games between league players are recorded automatically (2 points a win, then leg difference). The table shows form, the Player of the Month is crowned from this month's results, and past champions are kept
- **Physical darts:** darts shudder as they stick and knock loose fibres; the 3D board slowly collects holes where darts have landed (Settings → Fresh board clears them); misses entered by button sometimes bounce off a wire and fall
- **Living arena:** spotlights sweep the stage on every turn change, flame jets and smoke fire up when a match is won, and the cinematic arena has big screens showing the player and the moment
- **Achievements:** 27 badges from bronze to legend (180s, Big Fish, Bed & Breakfast, nine-darter, comeback, whitewash, streaks…). New ones appear on the result screen; the Stats page has a trophy cabinet per player. Undoing the winning dart takes them back
- **Callouts:** 180, ton-plus, bust, game shot, Shanghai, Killer, plus confetti, synthesised sound effects and an optional caller voice
- **6 arenas, plus your own:** Championship, Neon Night, Old Tavern, Daylight, Carbon Blaze and Candy Royale each restyle the room and the board. The arena builder makes a custom one (dark or light base, accent, board colours, wall, lights) with live preview and seasonal packs: Winter, Summer, Party
- **Dart customiser:** each player picks a flight design (classic, solid, stripes, checker, star, flame), flight colour and barrel (tungsten, black, gold), saved to their name and shown on the 3D board and in the winning-dart cinematic
- **Stats:** 3-dart average with a per-leg trend chart, checkout % (darts at a double), head-to-head records, recent form, a Doubles panel (hit rate per double, best and weakest, and a tip on what to leave), 180s / 140+ / 100+, best turn, top checkout, treble rate, time per turn, a landing heatmap, favourite beds and match history
- **Back up & restore:** save players, photos, stats and history to a file and load them on any device
- **Player photos, saved to names:** tap an avatar to add a photo (or take one on a phone). It is saved to that name on the device, so typing the name again brings the photo back; it shows on the scoreboard, results, stats and winner banner
- **Walk-on intros:** before a match, spotlights, each player's photo and career numbers, the caller's introduction, a face-off for two players, then GAME ON (skippable; can be turned off). One-on-one face-offs show the rivalry: head-to-head record, last five results and current streak, read out by the caller
- **Trophy ceremony:** the match winner gets a podium moment: the arena goes dark, spotlights sweep in, the podium rises and the trophy comes up out of it with the winner's name on the plate, then the name lands, the crowd erupts (confetti, pyro, fanfare, the caller) and the match numbers come up: legs or sets, average, 180s, best checkout, darts
- **TV broadcast graphics:** the game looks like a televised darts final. A lower-third player card sweeps in at every turn with the player's photo, what they require and their match average and 180s; a full-screen stinger opens every new leg with the legs score; and after each leg a stats breakdown compares the players with head-to-head bars (average, darts, 180s, 140+, 100+, best visit, checkout). Settings → TV broadcast graphics
- **Camera scoring:** stand a phone facing the board, scan the big-screen QR code and choose Camera. Pick the lens (the telephoto is chosen by default when the phone offers it, so the phone can stand 2–3 m back) and zoom until the board fills the picture (the camera's own zoom where the browser allows it, otherwise an on-screen zoom). Tap the middle of four doubles (20, 6, 3, 11) to calibrate (hold to get a magnifier; drag a point to fine-tune), check the drawn rings sit on the board, and throw: the phone spots each new dart, finds its point (the thin end; or the end that doesn't quiver; or the way the darts in the board lean), maps it through the calibration to real board millimetres and sends the score and the spot to the big screen. Pulling the darts out moves on to the next player. Darts that miss the board have a button; anything misread can be fixed on the big screen or undone. Only the board is analysed, cropped from the full-HD picture, so a far camera still sees it in detail; pulled darts are recognised by the board looking as it did before each one. Works at an angle; needs https (the live site is)
- **Recorded Hebrew announcer:** in Hebrew, the caller and the commentator are real recorded voice lines instead of the device's robot voice: every score from 1 to 180, every "נשארו N" finish, the 180, game shot, the walk-on and the trophy call, and all four commentator personalities. The group's names are recorded too and stored encrypted with their videos, so after unlocking it says "שחר… נשארו 32". English (and any line without a recording) uses the device voice
- **Live commentary (optional):** connect the group's own commentary server (`worker/`, a free Cloudflare Worker that keeps the API keys) and the commentator writes a fresh line for every turn with Claude and says it with an ElevenLabs voice: names, the darts thrown, what's left, the match story. Settings → Commentator → Live commentary; setup in `worker/README.md`
- **Commentator:** a scripted co-commentator beside the caller, with four personalities (TV classic, Hype, Friendly roast, Dry wit) in English and Hebrew. It knows your group: head-to-head records and streaks at the start, first-ever 180s, personal bests, comebacks, missed doubles, big finishes, broken streaks and whitewashes. Lines are spoken after the caller and shown as a TV caption (Settings → Commentator)
- **Big-screen mode + phone scoring:** a broadcast layout for a TV or laptop with a QR code; phones that scan it get a scoring keypad and the live score (peer-to-peer via PeerJS)
- **TV-night atmosphere:** 180s strobe the arena in the player's colour with a crowd roar; a caller with personality; a soft chime on every turn change; and the winning-dart cinematic: the thrower, in their colours and wearing their photo or emoji as a face, sights down the dart before a slow-motion throw in front of the crowd
- **Hebrew (RTL) and English**, mobile-first layout, fullscreen, autosave and resume

## Run it

It is a static site with no build step. three.js is vendored in `vendor/three` (MIT), so nothing loads from a CDN:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. To deploy, enable GitHub Pages on the branch, or drop the folder on any static host.

## Tests

The rules engine and stats have a test suite (Node 18+, no dependencies). GitHub runs it on every push and pull request.

```bash
npm test
```

## Code map

| File | What it does |
| --- | --- |
| `js/engine.js` | Pure rules engine: board geometry, all game modes, checkouts, legs/sets, brackets |
| `js/broadcast.js` | TV broadcast graphics: the player card, the leg stinger and the leg stats breakdown |
| `js/camscore.js` | Camera scoring: calibration homography, real-board scoring, change detection, dart blob analysis (point, lean, quiver), the phone camera loop |
| `js/commentary.js` | The commentator: 470 lines in four personalities and two languages, and the rules that pick a moment for a turn, a finish, an opening or an ending |
| `js/board3d.js` | 3D board (three.js): PBR sisal and chrome spider, LED surround, spotlights with beams, cached shadows, adaptive resolution, flying 3D darts |
| `js/hand.js` | Rigged hand for the winning-dart cinematic, posed into a dart grip with forward kinematics and a small IK pinch |
| `js/dartstyle.js` | Flight artwork and barrel finishes, shared by the 3D darts and the customiser preview |
| `js/themes.js` | Custom arena: expands a few choices into board colours, a 3D scene and page colour tokens; seasonal packs |
| `js/ceremony.js` | The trophy ceremony for the match winner |
| `js/clips.js` | Player intro videos: per device (IndexedDB) or shipped encrypted and unlocked with the group password; played full screen before the 3D winning throw |
| `tools/encrypt-clips.mjs` | Encrypts intro videos for the public site (PBKDF2 + AES-256-GCM) |
| `js/league.js` | League rules: round-robin fixtures, results, table, Player of the Month |
| `js/thrower.js` | The thrower in the winning-dart cinematic: a player in their colours wearing their photo or emoji as a face |
| `js/achievements.js` | Badge list and the pure rules that decide which badges a finished leg or match earns |
| `js/board.js` | 2D SVG board: fallback without WebGL, and the stats heatmap |
| `js/app.js` | Screens (lobby, live game, results, stats) and game flow |
| `js/caller.js` | The caller's lines (180, game shot, you require N, darts slang) in English and Hebrew |
| `js/live.js` | Live commentary: sends each moment to the group's commentary server and plays the line it returns |
| `worker/` | The live commentary server (Cloudflare Worker): Claude writes the line, ElevenLabs says it |
| `js/voice.js` | The recorded Hebrew announcer: loads `voice/he/*.mp3` and plays lines built from pieces (name + line) |
| `tools/voice-script.mjs` | The announcer's script: every recorded line and its key |
| `tools/encrypt-names.mjs` | Encrypts the announcer saying each player's name into the player bundle |
| `js/walkon.js` | Walk-on intro overlay: spotlights, player cards, face-off, GAME ON |
| `js/remote.js` | Big-screen rooms and phone remotes (PeerJS signalling, then a direct WebRTC data channel) |
| `js/fx.js` | Web Audio sound effects, caller voice, confetti, callouts |
| `js/storage.js` | localStorage persistence and lifetime player stats |
| `js/i18n.js` | Hebrew / English strings |
| `tests/engine.test.mjs` | Rules-engine tests: board geometry, checkouts, every game mode, formats, undo safety, teams |
| `tests/league.test.mjs` | League fixtures, results, table order and Player of the Month |
| `tests/achievements.test.mjs` | Badge rules: turn, checkout, leg and match badges, no repeats |
| `tests/camscore.test.mjs` | Homography and calibration, real-board scoring, camera darts shown in the same bed, dart shape, and the detector on a synthetic board |
| `tests/commentary.test.mjs` | Every personality has every situation in both languages, slots fill, Hebrew numbers, no repeats, and which moment a turn produces |
| `tests/storage.test.mjs` | Checkout %, per-double hit rates, team stats, rivalry records, head-to-head, backup round trip, and cleaning of hostile backup files |
| `css/styles.css` | Themes, layout and motion |

## Credits

- [three.js](https://threejs.org) (MIT), vendored in `vendor/three`.
- Hand model: `generic-hand` from the [WebXR Input Profiles](https://github.com/immersive-web/webxr-input-profiles) project (MIT, © Amazon), in `assets/hand` with its licence.
- [PeerJS](https://peerjs.com) (MIT) in `vendor/peerjs`, and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT, Kazuhiko Arase) in `vendor/qrcode`. Phone scoring uses PeerJS's public signalling server only to introduce the devices; the darts then travel directly between them.
- "Olé" sound clip from the original Darts Arena site.
