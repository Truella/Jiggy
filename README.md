# Jiggy

Jiggy is a multiplayer-first jigsaw puzzle web app. Friends can assemble one puzzle together or race on separate boards with the same image. Solo play also works offline after the first successful download.

## Run the playable prototype

Use Node.js 22 or later. Run `npm ci`, then `npm start` and open http://localhost:3000. Set PORT to change the port. For local multiplayer, choose a picture and create a room. Join from another browser via the invite link or room code. On the same Wi-Fi, use the host computer’s LAN address in place of localhost on both devices. Click the Jiggy logo to leave.

The prototype uses browser Canvas and native JavaScript modules with a Node.js WebSocket server. Local play needs no build step. QR invitations use the MIT-licensed qrcode-generator package locally. The library features [48 licensed photographs and artworks](IMAGES.md) alongside 12 original illustrations. The 12 illustrations were generated for Jiggy using OpenAI image generation and bundled as a WebP sheet. Nunito and Lucide notices are in LICENSE-nunito and LICENSE-lucide.

- My puzzles → Saved includes favorites and one solo save per picture and grid size on this device. Restart replaces only that save. Completed lists solved sizes, also marked 100% when choosing pieces. Offline caching requires localhost or HTTPS and a successful initial load.
- Hosts set the grid and mode and can remove guests in the lobby. Guests must confirm readiness again after a settings change. Share a code, link or QR image. A QR code requires a server address reachable by the other device. Host controls pass to the next connected player when the host leaves.
- Together shows live cursors, moving pieces and contributions. Dragging renews a 15-second lock. Race and Timed use separate boards. Timed offers 1, 3, 5, 10 or 15 minutes. Hosts can return everyone online to the lobby for a rematch.
- Drag directly or tap an unplaced piece in the scrolling tray and tap its destination. Pinch or use the zoom buttons to magnify the fixed board. Drag a clear area to pan while zoomed. Edges and Shuffle tray only affect your local tray. The edge filter clears when no edges remain in the tray. Use the eye to show a movable picture above the blank board.
- Expand the tray, select pieces, then choose Send to board. They remain loose until placed. Drag a piece back to the tray to return its group, or use the brush to return all loose groups. Returned groups separate into pieces. The brush skips pieces held by teammates.
- Correct placements trigger a soft sound and short vibration on supported devices. The speaker button saves your preference. The picker shows your last and best completed times by picture, grid and mode on this device.
- Active games reconnect automatically in the current tab while the server retains the room. Empty rooms expire after ten minutes.
- Use on a trusted network. Public hosting, hardening against abuse, uploads and personal bests remain planned. Larger puzzles may need zooming, especially on phones. See the [roadmap](ROADMAP.md).

## Deploy on Vercel

Select the repository root as the project root. The checked-in `vercel.json` selects the Other preset, runs `npm run build` and publishes `dist`. This includes the QR module normally supplied by the Node server. Use the project defaults for installation and remove conflicting dashboard overrides. With Python Playwright and Chromium installed, run `npm run build` and `python tests/static.py` to check the default solo deployment.

The static deployment supports solo play and offline caching. Multiplayer relies on a long-running WebSocket process with in-memory rooms. To connect an existing instance running `npm start`, set the public `JIGGY_WS_URL` build variable in Vercel to its secure WebSocket address, then redeploy. This value is visible in the client. Keep secrets out of it. Use a trusted network until the room server is hardened for public access. Local play still uses the same origin for both the site and rooms.

## Verify

Run `npm test` for deterministic generation and placement tests. With the server running on port 3000, run `node tests/room.mjs` for eight-player checks. With that server, Python Playwright and /usr/bin/chromium installed, run `python tests/browser.py` for multiplayer, offline and touch checks.

## First release targets

A host picks an image, grid and mode, then shares a private invitation link or room code. Guests enter a nickname, preview the settings and mark themselves ready. Once everyone has loaded the puzzle, the host starts a synchronized countdown. Results lead to a rematch or back to the lobby.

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

Custom rectangular grids, optional rotation, accounts, cross-device history, matchmaking, rankings, daily puzzles and tournaments are outside the first release.

[MIT license](LICENSE)
