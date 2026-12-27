# Jiggy build phases

Each phase ends with a playable check. The [scope and zero-cost requirement](README.md) apply throughout. These are proposed implementation choices. No packages or services have been provisioned.

## 1. Prove the puzzle engine and multiplayer connection

- Build a responsive React and TypeScript client with Vite and PixiJS. Use a shared TypeScript module for deterministic cuts, starting positions, snapping, group membership and completion.
- Serve the client and Socket.IO rooms from one Node.js process. Connect two browsers to a test room early.
- Implement solo play with a bundled image, touch and mouse controls, zoom, pan and grid presets.

**Pass when** two clients given the same seed produce identical board coordinates and edge pairs. Test each grid size, complete a small puzzle on touch and desktop, and verify a group cannot score twice.

## 2. Play together

- Add private links, codes, guest seats, readiness, countdown and rematches. Limit join attempts and validate room membership on every action.
- Have the server grant exclusive control of a piece or group. Broadcast drag previews, validate drops and release locks on timeout or disconnect.
- Send a fresh board snapshot on reconnect. Record elapsed time and contributions on the server.

**Pass when** two players grab the same group simultaneously and only one can move it. Disconnect that player, reclaim the group, reconnect and finish. All clients must agree on the board, time and totals. Repeat with eight sessions and reject a ninth.

## 3. Race on equal boards

- Share one image, grid, seed and server start time. Keep each player's board private. Publish only standings and progress to opponents.
- Validate placements on the server. Use server time for starts, deadlines and finish order. Reconnecting restores progress while the clock keeps running.
- Implement both race formats and reset all scores, timers and boards on rematch.

**Pass when** early moves, fabricated scores and late drops are rejected. Simulate a timeout tie, a first finisher and a reconnect. Verify identical results across clients even with different device clocks.

## 4. Finish the PWA and image library

- Add a manifest, icons and service worker. Cache the app and bundled puzzles. Store solo saves, selected images and best times in IndexedDB. Keep private room data out of persistent caches.
- Add the licensed gallery and temporary image sharing. Bound memory use per room and across the server.
- Test small screens, readable controls, keyboard navigation and status cues that work without color.

**Pass when** a supported browser can install over HTTPS or localhost, reopen offline and resume a saved solo puzzle. Verify invalid and oversized uploads fail safely and expired rooms release their images.

## 5. Verify a $0 release

- Document clean installation, local startup, tests, room limits and network setup. Explain how to use trusted HTTPS for PWA testing on other devices. A plain HTTP LAN address generally cannot enable service workers.
- Review all licenses and asset credits. Run a full match in each mode on existing hardware with external services disabled. Measure memory and input responsiveness at eight players and 400 pieces.
- Document tested capacity and reduce advertised limits if needed. Publish an internet endpoint only if it satisfies the cost rules. Otherwise ship the self-hosted build with its network requirements clearly stated.

**Pass when** a fresh checkout can build, test and host a complete game without paid credentials, and players can recover from connection loss or receive a clear room-ended message after a restart.
