# Jiggy

Jiggy is a multiplayer-first jigsaw puzzle web app. Friends can assemble one puzzle together or race on separate boards with the same image. Solo play also works offline after the first successful download.

## Run the playable prototype

Use Node.js 22 or later. Run `npm ci`, then `npm start` and open http://localhost:3000. Set PORT to change the port. For local multiplayer, choose a picture and create a room. Join from another browser via the invite link or room code. On the same Wi-Fi, use the host computer’s LAN address in place of localhost on both devices. Click the Jiggy logo to leave.

The prototype uses browser Canvas and native JavaScript modules with a Node.js WebSocket server. Local play needs no build step. QR invitations use the MIT-licensed qrcode-generator package locally. The initial library included [48 licensed photographs and artworks](IMAGES.md) alongside 12 original illustrations. The 12 illustrations were generated for Jiggy using OpenAI image generation and bundled as a WebP sheet. Nunito and Lucide notices are in LICENSE-nunito and LICENSE-lucide.

- My puzzles → Saved includes favorites and one solo save per picture and grid size on this device. Restart replaces only that save. Completed lists solved sizes, also marked 100% when choosing pieces. Offline caching requires localhost or HTTPS and a successful initial load.
- Hosts set the grid and mode and can remove guests in the lobby. New guests are ready automatically and can opt out with Undo. Changing lobby settings keeps each guest’s choice. Returning players must confirm readiness for a rematch. Share a code, link or QR image. A QR code requires a server address reachable by the other device. The lobby holds the host seat for 90 seconds after a disconnect. Reopen the invite in the same browser to resume. Leaving with the lobby close button transfers control immediately.
- Together shows live cursors, moving pieces and contributions. Holding a piece on a visible page renews its 15-second lock in all multiplayer modes. Race and Timed use separate boards. Timed offers 1, 3, 5, 10 or 15 minutes. Hosts can return everyone online to the lobby for a rematch.
- Drag directly or tap an unplaced piece in the scrolling tray and tap its destination. Pinch or use the zoom buttons to magnify the fixed board. Drag a clear area to pan while zoomed. Edges and Shuffle tray only affect your local tray. The edge filter clears when no edges remain in the tray. Use the eye to show a movable picture above the blank board.
- Expand the tray, select pieces, then choose Send to board. They remain loose until placed. Drag matching edges close together anywhere on the table, even outside the grid. They snap together and move as one without lifting your finger. The brush returns only unjoined pieces to the tray and skips pieces held by teammates. Drag a joined group to the tray to separate it.
- Correct placements trigger a soft sound and short vibration on supported devices. The speaker button controls sound. Help has a separate vibration switch. The picker shows your last and best completed times by picture, grid and mode on this device.
- Open the invitation again or enter the room code in the same browser profile to resume a lobby or game. Jiggy remembers each seat on this site for 24 hours after connecting. Moving to a new tab releases a held piece and returns the old tab to the library. Empty rooms expire after ten minutes.
- Share room codes only with invited players. Anyone with the code can join an open lobby. Larger puzzles may need zooming, especially on phones. See the [roadmap](ROADMAP.md).

## Gameplay and recovery

- The last solo puzzle and most recent room are reachable from Library. Solo time pauses when the tab is hidden. Restart asks before replacing progress. Saves stay on the current device and origin.
- Use the tray with a pointer or select a piece with the keyboard, then use the arrow keys and Enter. Fit board resets zoom. Undo sweep briefly restores single pieces if the board has not changed. It expires on a new move or a server restart.
- A lobby waits for the picture on each updated client before starting. Hosts can remove a guest whose device cannot load the image. A guest returning to a running match inherits the server clock.
- Clients opt into revisioned board updates with `patches: 1`. New sockets, a fresh runtime, board resets and resync requests receive snapshots. A revision gap requests another snapshot. Older clients still receive full boards.
- Offline invite handling requires one successful online installation. Invitations still need a connection to join. A newly installed worker activates when the old app tabs close.

## Deploy on Cloudflare Workers Free

One Worker serves the PWA and routes WebSocket upgrades at `/ws` to one SQLite-backed Durable Object per room. Use **Workers** for this deployment. The repository includes the binding and SQLite migration in `wrangler.jsonc`. No separate database, Redis or paid plan is needed.

1. Open [Cloudflare Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) and choose **Create application → Import a repository**. For an existing Worker, open **jiggy → Settings → Builds → Connect**. Connect GitHub and select **Truella/Jiggy**. Use the repository root and production branch **main**.
2. Name the Worker **jiggy**. Set the build command to `npm run cf:build` and the deploy command to `npx wrangler deploy`. Use Node 24 (`NODE_VERSION=24` in build settings if necessary). Register a free workers.dev subdomain if prompted.
3. Push to main to trigger the first build. In Cloudflare, verify the build matches the latest Git commit, then open [Jiggy’s connection check](https://jiggy.playhousse.workers.dev/check.html). Both checks should pass. Verify a real invitation from a second device on mobile data. Run the [Live multiplayer workflow](https://github.com/Truella/Jiggy/actions/workflows/live.yml) with that base URL to exercise all three modes. Leaving it empty checks the original Vercel and Render deployment.
4. Use the Worker URL for new games after validation. The two hosts have independent rooms. Browser saves, favorites and installed PWAs stay with their original origin. Keep the old URL available for existing saves. To keep using the Vercel frontend with Cloudflare rooms, set Vercel's public `JIGGY_WS_URL` to `wss://jiggy.<subdomain>.workers.dev/ws` and redeploy after active Render games finish. The existing production Vercel origin is allowed. Revert that variable to roll back.

Workers Builds can publish the daily puzzle commits from main. Deployments may briefly interrupt live sockets. Reconnecting clients use their browser’s saved room token and reload the saved board. Inactive rooms expire after ten minutes empty. Locks are transient and release on disconnect. The server captures gameplay changes in SQLite and uses hibernating WebSockets and alarms for timed games, lock expiry and cleanup. No board writes occur on cursor movement.

### Local Cloudflare checks

Run `npm ci` and `npm run cf:dev`. In another shell use the printed local address, for example:

```sh
TEST_ORIGIN=http://127.0.0.1:8787 TEST_WS_URL=ws://127.0.0.1:8787/ws node tests/room.mjs
npm run cf:test
```

The second command runs two isolated local runtimes in succession to test SQLite recovery. Use `npm run cf:deploy -- --dry-run` for packaging and `npm run cf:deploy` only with the intended Cloudflare account authenticated. Build commands share `dist`, so run the appropriate build before publishing.

### Free usage

[Cloudflare's Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/pricing/) include 100,000 requests, 13,000 GB-s, 5 million rows read and 100,000 rows written daily. At 10 incoming cursor messages per second and a 20-to-1 billing ratio, one player dragging continuously uses about 1,800 requests an hour. This excludes connections, alarms, game actions and other usage. Check Workers and Durable Objects usage separately. Exhaustion can interrupt games until the daily reset at 00:00 UTC. Keep the account on Free.

## Deploy multiplayer on Render

[Deploy to Render](https://render.com/deploy?repo=https://github.com/Truella/Jiggy)

1. Sign in to Render, select your workspace, and name the Blueprint `jiggy` if prompted. If using the dashboard directly, choose **New → Blueprint** and connect **Truella/Jiggy** on **main** with the root `render.yaml`.
2. Check that the plan is **Free** for one web service named `jiggy-server`. Approve only the free service. No database, disk or API key is needed.
3. Once **Live**, open the assigned HTTPS URL. The service hosts the game and room server together. Check `/healthz` for `{"status":"ok"}` and try an invite from a second device.
4. The production Vercel build connects to `wss://jiggy-server.onrender.com` by default. Solo saves belong to each site's browser storage.

Render supplies the port and public URL. WebSocket origins include that URL and the exact sites listed in `JIGGY_ORIGINS` (comma-separated). The Blueprint includes `https://jiggy-seven.vercel.app`. If the production domain changes, update the list. Origin checks and rate limits are basic safeguards, not player authentication.

Free instances can sleep when idle. Rooms are in memory and end on restart or redeployment, including automatic deploys of daily catalog changes. Host one instance to keep players together.

## Troubleshoot room connections

Open [Connection check](https://jiggy-seven.vercel.app/check.html) on the affected device. It checks HTTPS and exchanges a WebSocket message without creating a room. Each check and each room attempt has its own reference. Search for the relevant reference in Render → jiggy-server → Logs. The room server reports health probes, accepted or rejected connections, room creation, joins and disconnects. A request that never reaches the server cannot produce an application log. Vercel serves the static site and does not handle the room socket.

## Deploy on Vercel

Select the repository root as the project root. The checked-in `vercel.json` selects the Other preset, runs `npm run build` and publishes `dist`. This includes the QR module normally supplied by the Node server. Use the project defaults for installation and remove conflicting dashboard overrides. With Python Playwright and Chromium installed, run `npm run build` and `python tests/static.py` to check the default solo deployment.

Local static builds and previews default to solo play and offline caching. Production on Vercel also enables multiplayer. Multiplayer relies on a long-running WebSocket process with in-memory rooms. To connect an existing instance running `npm start`, set the public `JIGGY_WS_URL` build variable in Vercel to its secure WebSocket address, then redeploy. This value is visible in the client. Keep secrets out of it. Local play still uses the same origin for both the site and rooms.

## Verify

Run **Live multiplayer** manually in GitHub Actions after both hosts finish deploying. It checks the Render health endpoint, opens two browser sessions on the Vercel production domain, joins a private invite, and finishes a 9-piece puzzle in each multiplayer mode. It uses no account credentials.

Run `npm test` for deterministic generation and placement tests. With the server running on port 3000, run `node tests/room.mjs` for eight-player checks. With that server, Python Playwright and /usr/bin/chromium installed, run `python tests/browser.py` for multiplayer, offline and touch checks. Run `python tests/recovery.py` for white tray outlines, quota and media failures, offline invites, keyboard placement and lobby UI. Set `TEST_SITE` to test another local server.

## First release targets

A host picks an image, grid and mode, then shares a private invitation link or room code. Guests can enter a nickname and arrive ready to play. Once everyone has loaded the puzzle, the host starts a synchronized countdown. Results lead to a rematch or back to the lobby.

| Mode | Board | How the game ends |
| --- | --- | --- |
| Together | One shared board with live cursors and visible piece ownership | Place every piece. Show team time and each player's contribution. |
| Race | Identical private boards with live opponent percentages | First server-confirmed completion wins. Rank the rest by progress. |
| Timed challenge | Same setup as Race with a host-selected time limit | First completion wins. At timeout, most correctly placed pieces wins. Equal scores share rank. |
| Solo | One local board with optional timer | Finish at your own pace. Save progress and personal bests on this device. |

### Proposed gameplay defaults

- **Rooms** support 2–8 players without accounts. Rejoining restores a player's seat. New players wait for the next round.
- **Difficulty** ranges from 3×3 (9 pieces) through 5×5, 8×8, 10×10 and 15×15 to 20×20 (400 pieces).
- **Controls** support mouse and touch, zoom, pan, snapping and moving connected groups. Pieces have matching interlocking edges. Rotation is off for the first release.
- **Images** come from a bundled gallery or a player-selected file. Solo files stay local. Explain room sharing before upload, validate file type and dimensions, limit size, strip metadata and discard room copies when the session ends.
- **Progress** counts pieces snapped into their correct board positions. Joining loose pieces earns no points until they are placed. In Together, credit the player who places the group, once per piece.
- **Devices** include desktop, tablet and phone browsers. Offer PWA installation where supported. Offline play covers solo puzzles saved on the device. Multiplayer needs a connection to the room server.

## Zero-cost requirement

The current budget is **$0** for development, testing and operation. No monetization is planned.

- Use free, open-source software and tools. Check direct and transitive licenses when adding or updating dependencies, commit the lockfile and retain required notices. Record sources and redistribution rights for bundled images, fonts and other assets.
- Require no paid APIs, trial credits, billing accounts, metered overages, paid domains or subscriptions. Run builds and tests locally. Keep the complete game runnable on existing hardware.
- Start with one server serving the web app and rooms on a local network. Keep active rooms and temporary images in memory with explicit limits and expiry. A server restart ends active games. Browser storage handles solo saves.
- Public internet hosting is a separate decision. Verify HTTPS, persistent connections, sleep behavior, bandwidth and hard spending limits before choosing any free host. At capacity, decline new rooms or uploads and explain why. Never upgrade automatically.
- If a feature would require spending, defer it until the owner explicitly changes the budget.

## Later possibilities

Custom rectangular grids, optional rotation, accounts, cross-device history, matchmaking, rankings and tournaments are outside the first release.

[MIT license](LICENSE)

## Daily library

[Daily puzzles](https://github.com/Truella/Jiggy/actions/workflows/daily.yml) runs at 00:17 UTC. GitHub may delay scheduled jobs. A complete batch adds five new IDs across five categories. The first image leads the Daily Puzzle. The New Today filter and labels use the UTC publication date. Reload the library to see a new batch. The public gallery shows the newest 100 puzzles. My puzzles can still open any earlier ID.

The generator checks Openverse for CC0 images, Wikimedia Commons for CC0 and CC BY-SA 4.0 images, The Met for public domain works, and a licensed reserve from Ubuntu Budgie. It filters by subject, metadata, size, image detail and visual similarity. Automated screening can miss unsuitable images. The workflow resizes each crop to WebP, runs tests and builds before committing. Failed runs leave the previous deployment intact. Repeat runs on the same UTC day skip publication.

To check sourcing, run the workflow manually with Preview selected. The preview generates the following day's batch on the runner and skips the push. To retry a failed publication, clear Preview. GitHub Actions uses its repository token for the push and the repository owner's Git identity on the commit. Keep GitHub Actions and Vercel connected. Scheduled workflows in public repositories can be disabled after 60 days of repository inactivity.

The archive grows by five images and thumbnails per successful day. Monitor repository size and hosting quotas. Never remove, reorder or reuse catalog entries. If an image needs replacing, preserve its numeric ID. A separately hosted multiplayer server must update its catalog alongside the frontend.

## Room chat and pings

Open the speech bubble during a multiplayer round for preset replies, reactions and short plain-text messages. In Together, choose **Point** and tap inside the puzzle to mark a shared location for three seconds. The ring follows each player's zoom and pan. Competitive games don't relay positions.

- Messages go through the existing room WebSocket. The server validates the sender, mode, message length and cooldown, then relays only to connected clients that opted into this protocol. No chat transcript is saved or replayed. The browser holds up to 20 entries until the round ends or the connection closes.
- Chat settings let you mute a player or all chat locally. The active host can mute a player for the room until the next round. This does not stop them playing. Room moderation changes are saved with room state.
- The text limit is 120 UTF-16 units. Common web links are rejected and text is never treated as HTML. Each player can send a burst of three events, replenished at one event every two seconds.
- With the local server running, run `python tests/social.py` to test two-player communication in all modes. Set `TEST_SITE` for a local Worker. Set `SCREEN_DIR` to an existing directory to save example screenshots.

## Optional support link

**Buy me a malt** in Help and after a round opens the Truella profile configured in `public/support.js`. To override it, set the build variable `JIGGY_SUPPORT_URL` to a public HTTPS checkout page and rebuild. Leave both blank to hide the link. Use a public URL only. The link opens externally with no referrer. No payment widget or third-party scripts are loaded.
