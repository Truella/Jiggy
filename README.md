# Jiggy

Jiggy is a planned multiplayer-first jigsaw puzzle web app. Friends can assemble one puzzle together or race on separate boards with the same image. Solo play will also work offline after the first successful download.

**Status** — Planning. No playable build yet. See the [build phases and acceptance checks](ROADMAP.md).

## First release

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
