import { colors } from "./room.js";
import { cleanMessage, reactions } from "./social.js";
import { notice } from "./storage.js";

const $ = (selector) => document.querySelector(selector);
const icon = (name) =>
  '<i aria-hidden="true" style="--i:url(' + name + '.svg)"></i>';
// Retain local mutes across a network interruption, never the transcript.
let preferencesForRound;
export function roomChat(board, state, send) {
  const open = $("#chatOpen"),
    flash = $("#chatFlash"),
    cancel = $("#cancelPing");
  const together = state().mode === "Together";
  const panel = document.createElement("section");
  panel.id = "chat";
  panel.setAttribute("aria-label", "Room chat");
  panel.hidden = true;
  panel.innerHTML = `
  <div class="chatHead"><strong>Room chat</strong><small></small>
  <button id="chatPrefs" aria-label="Chat settings" aria-pressed="false">${icon("sliders-horizontal")}</button>
  <button id="chatClose" aria-label="Close chat">${icon("x")}</button></div>
  <div id="chatOptions" hidden></div>
  <div id="chatFeed" role="log" aria-label="Recent messages"></div>
  <div id="chatStatus" role="status"></div>
  <div id="chatActions">
   <div id="reactions"></div>
   <div id="phrases"></div>
   <form id="chatForm">
    <input id="chatText" autocomplete="off" maxlength="120" aria-label="Message" placeholder="Message the room…">
    <button class="primary" aria-label="Send message">${icon("send")}</button>
   </form>
  </div>`;
  document.body.append(panel);
  $(".chatHead small").textContent = state().mode + " · " + state().code;
  const feed = $("#chatFeed"),
    input = $("#chatText"),
    prefs = $("#chatPrefs"),
    options = $("#chatOptions"),
    status = $("#chatStatus");
  const roundKey = state().code + "-" + state().start;
  if (preferencesForRound?.key !== roundKey)
    preferencesForRound = { key: roundKey, quiet: false, muted: new Set() };
  const muted = preferencesForRound.muted,
    markers = new Map();
  let quiet = preferencesForRound.quiet,
    unread = 0,
    flashTimer,
    flashFrom,
    position,
    preferences = false,
    rosterKey;
  const abort = new AbortController();
  const listen = (el, name, fn) =>
    el?.addEventListener(name, fn, { signal: abort.signal });
  function action(parent, text, callback) {
    const b = document.createElement("button");
    b.textContent = text;
    b.onclick = callback;
    parent.append(b);
    return b;
  }
  function badge() {
    open.dataset.count = unread ? String(unread) : "";
    open.ariaLabel = unread ? "Room chat, " + unread + " unread" : "Room chat";
  }
  function hideFlash() {
    clearTimeout(flashTimer);
    flash.hidden = true;
    flash.textContent = "";
  }
  function stopPoint() {
    board.point = null;
    cancel.hidden = true;
  }
  function close() {
    panel.hidden = true;
    open.setAttribute("aria-expanded", "false");
    input.blur();
  }
  function resize() {
    const v = window.visualViewport;
    panel.style.setProperty("--available", (v?.height ?? innerHeight) + "px");
    panel.style.setProperty("--offset", (v?.offsetTop ?? 0) + "px");
  }
  function showOptions(value) {
    preferences = value;
    options.hidden = !value;
    feed.hidden = value;
    prefs.setAttribute("aria-pressed", value);
    update();
  }
  open.hidden = false;
  badge();
  open.onclick = () => {
    if (!panel.hidden) {
      close();
      return;
    }
    $("#hint").hidden = true;
    hideFlash();
    stopPoint();
    unread = 0;
    badge();
    resize();
    panel.hidden = false;
    open.setAttribute("aria-expanded", "true");
    showOptions(false);
    feed.scrollTop = feed.scrollHeight;
    $("#chatClose").focus({ preventScroll: true });
  };
  listen(window.visualViewport, "resize", resize);
  listen(window.visualViewport, "scroll", resize);
  listen(document, "pointerdown", (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !open.contains(e.target))
      close();
    if (
      board.point &&
      !cancel.contains(e.target) &&
      e.target !== $(".stage canvas")
    )
      stopPoint();
  });
  listen(document, "keydown", (e) => {
    if (e.key === "Escape" && (!panel.hidden || board.point)) {
      close();
      stopPoint();
      open.focus({ preventScroll: true });
    }
  });
  $("#chatClose").onclick = () => {
    close();
    open.focus({ preventScroll: true });
  };
  prefs.onclick = () => {
    showOptions(!preferences);
    feed.scrollTop = feed.scrollHeight;
  };
  cancel.onclick = stopPoint;
  function sendEvent(event) {
    status.textContent = "";
    if (!send({ type: "social", ...event }))
      error("Connection interrupted. Try again when reconnected.");
  }
  const labels = ["Wave", "Applause", "Heart", "Laugh", "Fire", "Celebrate"];
  reactions.forEach((text, i) => {
    const button = action($("#reactions"), text, () =>
      sendEvent({ kind: "reaction", text }),
    );
    button.ariaLabel = labels[i];
    button.title = labels[i];
  });
  if (together) {
    const ping = action($("#phrases"), "Point", () => {
      close();
      if ($("#drawer").classList.contains("expanded")) $("#expand").click();
      cancel.textContent = "Tap the puzzle to point · Cancel";
      cancel.hidden = false;
      board.point = (x, y, inside) => {
        if (!inside || x < 0 || y < 0 || x >= state().n || y >= state().n) {
          cancel.textContent = "Tap inside the puzzle · Cancel";
          return;
        }
        stopPoint();
        sendEvent({ kind: "ping", x, y });
      };
    });
    ping.id = "point";
    ping.insertAdjacentHTML("afterbegin", icon("map-pin"));
  }
  for (const text of together
    ? ["I'll do edges", "Nice one!", "One minute"]
    : ["Good luck!", "Nice one!", "So close!"]) {
    action($("#phrases"), text, () => sendEvent({ kind: "text", text }));
  }
  $("#chatForm").onsubmit = (e) => {
    e.preventDefault();
    const text = cleanMessage(input.value);
    if (!text) {
      error("Enter a short message without links.");
      input.focus();
      return;
    }
    sendEvent({ kind: "text", text });
  };
  input.oninput = () => (status.textContent = "");
  function error(message) {
    if (panel.hidden) notice(message);
    else status.textContent = message;
  }
  function removeMarker(i) {
    const m = markers.get(i);
    if (!m) return;
    clearTimeout(m.timer);
    m.node.remove();
    markers.delete(i);
  }
  function place(m) {
    if (!position) return;
    const { left, top, scale, side } = position;
    const x = left + m.x * scale,
      y = top + m.y * scale;
    const stage = $("#pingMarkers");
    m.node.hidden =
      Math.abs(x - stage.clientWidth / 2) > side / 2 ||
      Math.abs(y - stage.clientHeight / 2) > side / 2;
    m.node.style.left = x + "px";
    m.node.style.top = y + "px";
  }
  board.positionPings = (left, top, scale, side) => {
    position = { left, top, scale, side };
    for (const marker of markers.values()) place(marker);
  };
  function marker(event) {
    const { from, x, y } = event;
    removeMarker(from);
    const node = document.createElement("span");
    node.className = "boardPing";
    node.style.color = colors[from];
    $("#pingMarkers").append(node);
    const item = {
      node,
      x,
      y,
      timer: setTimeout(() => removeMarker(from), 3000),
    };
    markers.set(from, item);
    place(item);
  }
  function receive(event) {
    const { from, kind } = event;
    const me = from === state().me;
    if (quiet || muted.has(from) || !state().scores[from]) return;
    const name = me ? "You" : state().scores[from].name;
    const text =
      kind === "ping"
        ? "📍 Row " +
          (Math.floor(event.y) + 1) +
          ", column " +
          (Math.floor(event.x) + 1)
        : event.text;
    if (kind === "ping") marker(event);
    if (me && kind === "text" && cleanMessage(input.value) === text)
      input.value = "";
    const line = document.createElement("div"),
      who = document.createElement("b");
    line.dataset.from = from;
    line.className = me ? "own" : "";
    who.style.color = colors[from];
    who.textContent = name;
    line.append(who, document.createTextNode(text));
    const bottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 32;
    feed.append(line);
    if (feed.childElementCount > 20) feed.firstChild.remove();
    if (bottom || me || feed.childElementCount === 1)
      feed.scrollTop = feed.scrollHeight;
    if (!me && panel.hidden) {
      unread = Math.min(20, unread + 1);
      badge();
      hideFlash();
      flashFrom = from;
      flash.textContent = name + " · " + text;
      flash.hidden = false;
      flashTimer = setTimeout(hideFlash, 3000);
    }
  }
  function clearPlayer(i) {
    for (const el of feed.querySelectorAll('[data-from="' + i + '"]'))
      el.remove();
    if (flashFrom === i) hideFlash();
    removeMarker(i);
  }
  function renderOptions() {
    options.replaceChildren();
    const { scores, me } = state();
    const host = me === scores.findIndex((p) => p.online);
    action(options, quiet ? "Turn chat on" : "Mute all chat and pings", () => {
      quiet = preferencesForRound.quiet = !quiet;
      unread = 0;
      badge();
      hideFlash();
      if (quiet) {
        feed.replaceChildren();
        for (const i of markers.keys()) removeMarker(i);
      }
      renderOptions();
      update();
    });
    scores.forEach((p, i) => {
      if (i === me) return;
      const row = document.createElement("div");
      const name = document.createElement("b");
      name.textContent = p.name;
      row.append(name);
      action(row, muted.has(i) ? "Unmute" : "Mute", () => {
        if (muted.has(i)) muted.delete(i);
        else {
          muted.add(i);
          clearPlayer(i);
        }
        renderOptions();
      });
      if (host)
        action(row, p.silenced ? "Allow in room" : "Mute for room", () =>
          send({ type: "moderate", index: i, silenced: !p.silenced }),
        );
      options.append(row);
    });
    const hint = document.createElement("small");
    hint.textContent =
      "Only the last 20 messages stay on this device until you leave the round. " +
      (host
        ? "Room mutes last this round."
        : "Mute hides a player’s chat and pings for you.");
    options.append(hint);
  }
  function update() {
    const { scores, me } = state();
    const silenced = scores[me].silenced;
    if (silenced) stopPoint();
    const key = JSON.stringify(
      scores.map((p) => [p.name, p.online, p.silenced]),
    );
    if (key !== rosterKey) {
      rosterKey = key;
      renderOptions();
    }
    $("#chatActions").hidden = preferences || quiet || !!silenced;
    if (quiet || silenced)
      status.textContent = quiet
        ? "Chat is muted. Open settings to turn it on."
        : "The host muted your chat for this round.";
    else if (
      status.textContent.startsWith("Chat is muted") ||
      status.textContent.startsWith("The host muted")
    )
      status.textContent = "";
  }
  function destroy() {
    abort.abort();
    hideFlash();
    stopPoint();
    close();
    panel.remove();
    open.hidden = true;
    open.onclick = cancel.onclick = null;
    for (const i of markers.keys()) removeMarker(i);
    board.positionPings = null;
    board.chat = null;
  }
  update();
  return { receive, error, update, destroy };
}
