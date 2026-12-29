import endpoint from "./endpoint.js";
import { roster, lobby, podium } from "./room.js";
import { board, drop, snap, sizes, returnPieces, scatter } from "./engine.js";
import { mount } from "./canvas.js";
const $ = (s) => document.querySelector(s);
const names = [
  "Amalfi Coast",
  "Sunny Siesta",
  "Mount Fuji",
  "Cappadocia",
  "Savanna Sunset",
  "Hidden Falls",
  "Moonlit Cabin",
  "Lagos Market",
  "Coral Kingdom",
  "Paris Café",
  "Tropical Duo",
  "Lavender Fields",
];
import { photos } from "./photos.js";
names.push(...photos.map((p) => p.name));
const saveKey = (img, n) => "save:" + img + ":" + n;
if (localStorage.solo) {
  const { img, n } = JSON.parse(localStorage.solo);
  localStorage.setItem(saveKey(img, n), localStorage.solo);
  localStorage.removeItem("solo");
}
const saves = Object.keys(localStorage)
  .filter((key) => key.startsWith("save:"))
  .map((key) => JSON.parse(localStorage.getItem(key)))
  .sort((a, b) => b.start - a.start);
const recordsFor = (img, n) =>
  JSON.parse(localStorage.getItem("times:" + img + ":" + n) || "{}");
const solved = (img, n) => Object.keys(recordsFor(img, n)).length > 0;
const fav = JSON.parse(localStorage.favs || "[]");
import { library } from "./library.js";
const date = new Date();
const { archive, categories, fresh, featured } = library(
  photos,
  date.toISOString().slice(0, 10),
);
function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
const icon = (i) => '<i style="--i:url(' + i + '.svg)"></i>';
const art = (i, thumb = false) =>
  i < 12
    ? '<span class="art" style="--pos:' +
      (i % 3) * 50 +
      "% " +
      (Math.floor(i / 3) * 100) / 3 +
      '%"></span>'
    : '<img class="art" alt="" ' +
      (thumb ? 'loading="lazy" ' : "") +
      'src="' +
      (thumb ? "thumb" : "photo") +
      i +
      '.webp">';
const feature = $("#feature");
feature.innerHTML =
  "<div class=featureCopy><span>" +
  icon("calendar-days") +
  "Daily puzzle · " +
  date.toLocaleDateString("en", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }) +
  "</span><strong>" +
  escapeHtml(names[featured]) +
  '</strong><span class="primary play">' +
  icon("play") +
  "Play now</span></div>" +
  art(featured);
feature.onclick = $("#daily").onclick = () => setup(featured);
function gallery(cat = "All", tab = "saved") {
  const mine = cat === "My puzzles";
  const completed = mine && tab === "completed";
  $("#collections").hidden = !mine;
  for (const button of $("#collections").children) {
    button.setAttribute("aria-pressed", button.id === tab);
    button.onclick = () => gallery(cat, button.id);
  }
  const entries = !mine
    ? categories[cat].map((img) => ({
        img,
        save: saves.find((s) => s.img === img),
      }))
    : completed
      ? archive.flatMap((img) =>
          sizes.filter((n) => solved(img, n)).map((n) => ({ img, n })),
        )
      : [
          ...saves.map((save) => ({ img: save.img, save })),
          ...fav
            .filter((img) => !saves.some((s) => s.img === img))
            .map((img) => ({ img })),
        ];
  feature.hidden = mine;
  $("#mine").classList.toggle("current", mine);
  $("#library").classList.toggle("current", !mine);
  $(".strip").hidden = mine;
  $("h1").textContent = mine ? cat : "Library";
  $("#total").textContent =
    entries.length + (entries.length === 1 ? " puzzle" : " puzzles");
  for (const btn of $("#filters").children)
    btn.classList.toggle("active", btn.textContent === cat);
  $("#grid").innerHTML = entries.length
    ? ""
    : completed
      ? "Finish a puzzle to see it here."
      : "Tap a heart to save a puzzle here.";
  for (const { img: i, n, save } of entries) {
    const a = document.createElement("article");
    const badge = completed
      ? n * n + " pcs · 100%"
      : save
        ? save.n * save.n +
          " pcs · " +
          Math.floor(
            (100 * save.b.filter((p) => p.g < 0).length) / save.b.length,
          ) +
          "%"
        : "";
    a.innerHTML =
      '<button class=card aria-label="' +
      escapeHtml(names[i]) +
      (badge ? " · " + badge : "") +
      '">' +
      art(i, true) +
      (!mine && fresh.includes(i) ? '<span class="newTag">New</span>' : "") +
      (badge ? "<span class=badge>" + badge + "</span>" : "") +
      '</button><button aria-label="Favorite ' +
      escapeHtml(names[i]) +
      '" aria-pressed="' +
      fav.includes(i) +
      '" class="like ' +
      (fav.includes(i) ? "on" : "") +
      '">' +
      icon("heart") +
      "</button>";
    a.firstChild.onclick = () => setup(i, n ?? save?.n);
    a.lastChild.onclick = () => {
      if (fav.includes(i)) fav.splice(fav.indexOf(i), 1);
      else fav.push(i);
      localStorage.favs = JSON.stringify(fav);
      if (mine) gallery(cat, tab);
      else {
        a.lastChild.classList.toggle("on", fav.includes(i));
        a.lastChild.setAttribute("aria-pressed", fav.includes(i));
      }
    };
    $("#grid").append(a);
  }
}
function filters(el) {
  for (const cat in categories) {
    const btn = document.createElement("button");
    btn.textContent = cat;
    btn.onclick = () => {
      dialog.close();
      gallery(cat);
      $("#filters .active").scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    };
    el.append(btn);
  }
}
filters($("#filters"));
$("#allcats").onclick = () => {
  modal("<h2>Categories</h2><div id=categories></div>");
  filters($("#categories"));
};
$("#mine").onclick = () => gallery("My puzzles");
$("#library").onclick = () => gallery();
gallery();
if (!endpoint) $("#join").hidden = true;
for (const [id, label, symbol] of [
  ["shuffle", "Shuffle tray", "shuffle"],
  ["edges", "Edge pieces only", "edge"],
  ["brush", "Sweep single pieces into the tray", "brush-cleaning"],
  ["reference", "View picture", "eye"],
  ["minus", "Zoom out", "zoom-out"],
  ["plus", "Zoom in", "zoom-in"],

  ["feedback", "Sound and vibration", "volume-2"],
]) {
  const button = document.createElement("button");
  button.id = id;
  const caption = {
    shuffle: "Shuffle",
    brush: "Sweep",
    reference: "Preview",
    minus: "Zoom out",
    plus: "Zoom in",
  }[id];
  if (caption) button.dataset.caption = caption;
  button.title = button.ariaLabel = label;
  button.innerHTML = icon(symbol) + (id === "edges" ? "Edges" : "");
  if (["edges", "reference", "feedback"].includes(id))
    button.setAttribute("aria-pressed", false);
  $("#tools").append(button);
}
const dialog = $("dialog");
function modal(html) {
  $("#content").innerHTML = html;
  dialog.showModal();
}
let cancelConnection;
function closeDialog() {
  cancelConnection?.();
  dialog.close();
}
$("#close").onclick = closeDialog;
$("#help").onclick = () =>
  modal(
    "<h2>How to play</h2><p>Pick a picture and a grid size. Drag pieces onto the blank board. Pinch to zoom, then drag an empty area with one finger to pan. Use the eye for a movable reference. Expand the tray to select several pieces and send them to the board. Drag matching edges close together and they snap into a group you can keep moving, even outside the grid. The brush sweeps single pieces into the tray. Drag a group to the tray to separate it. The speaker toggles sound and vibration when a piece locks.</p><p>Choose Together for a shared puzzle, Race to finish first, or Timed for a timed contest. Share your room code with friends.</p>",
  );
dialog.oncancel = (e) => {
  cancelConnection?.();
  if (socket && !view) location.href = "/";
};
$("#help").ariaLabel = "How to play";
async function warmServer(ref) {
  if (!navigator.onLine || !endpoint.startsWith("wss:")) return;
  const url = new URL("/healthz", endpoint);
  url.protocol = "https:";
  if (ref) url.searchParams.set("ref", ref);
  try {
    const response = await fetch(url, {
      credentials: "omit",
      cache: "no-store",
    });
    return response.ok && (await response.json()).status === "ok";
  } catch {
    return false;
  }
}
function duration(seconds) {
  const s = Math.floor(seconds);
  return (
    Math.floor(s / 60) + " min " + String(s % 60).padStart(2, "0") + " sec"
  );
}
function setup(img, initialSize) {
  const photo = photos[img - 12];
  const source =
    photo?.source ??
    "https://github.com/UbuntuBudgie/budgie-wallpapers/blob/59addcde4b70d37cfd0460a50c9b9cd9dda6952a/" +
      encodeURIComponent(photo?.file);
  const license =
    photo?.license === "CC0" ? "publicdomain/zero/1.0/" : "licenses/by-sa/4.0/";
  const credit = photo
    ? `<a target="_blank" rel="noopener" href="${escapeHtml(source)}">${escapeHtml(photo.author)}</a> · <a href="https://creativecommons.org/${license}" target="_blank" rel="noopener">${escapeHtml(photo.license)}</a> · Cropped`
    : "AI illustration · Jiggy";
  modal(`<div class="picker">
    <div class="puzzleSummary">${art(img)}
      <div><h2>${escapeHtml(names[img])}</h2><small>${credit}</small></div>
    </div>
    <div id="playStyle" role="group" aria-label="How to play" hidden>
      <button id="single" aria-pressed="true">${icon("user-round")}Solo</button>
      <button id="multi" aria-pressed="false">${icon("users-round")}Multiplayer</button>
    </div>
    <h3>Pieces</h3><div id="sizes"></div><small id="record"></small>
    <div id="soloOptions"><button id="solo" class="primary">Play solo</button></div>
    <form id="roomOptions" hidden>
      <label for="mode">Game mode</label>
      <select id="mode" aria-describedby="modeHint">
        <option>Together</option><option>Race</option><option value="Timed">Timed</option>
      </select>
      <small id="modeHint"></small>
      <label for="nick">Nickname <span>(optional)</span></label>
      <input id="nick" placeholder="Play as a guest" maxlength="18" autocomplete="nickname">
      <button id="create" class="primary">Create room</button>
    </form>
  </div>`);
  if (photo)
    $(".picker img").onerror = (e) => {
      e.target.onerror = null;
      e.target.src = "thumb" + img + ".webp";
    };
  let size = initialSize ?? saves.find((s) => s.img === img)?.n ?? 3;
  const resume = document.createElement("button");
  resume.className = "primary";
  resume.id = "resume";
  $("#solo").before(resume);
  function showRecord() {
    const saved = saves.find((s) => s.img === img && s.n === size);
    resume.hidden = !saved;
    $("#solo").classList.toggle("primary", !saved);
    resume.textContent = "Resume solo · " + size * size + " pieces";
    resume.onclick = () =>
      update({ ...saved, start: Date.now() - saved.elapsed });
    $("#solo").textContent = saved ? "Restart solo" : "Play solo";
    const records = recordsFor(img, size);
    $("#record").textContent = Object.entries(records)
      .map(
        ([mode, r]) =>
          mode + " · Last " + duration(r.last) + " · Best " + duration(r.best),
      )
      .join(" / ");
  }
  showRecord();
  for (const n of sizes) {
    const choice = document.createElement("button");
    choice.textContent = n * n;
    if (solved(img, n)) {
      const mark = document.createElement("small");
      mark.textContent = "100%";
      choice.append(mark);
    }
    choice.setAttribute("aria-pressed", n === size);
    choice.onclick = () => {
      size = n;
      showRecord();
      for (const b of $("#sizes").children)
        b.setAttribute("aria-pressed", choice === b);
    };
    $("#sizes").append(choice);
  }
  $("#playStyle").hidden = !endpoint;
  function chooseStyle(multi) {
    if (multi === !$("#roomOptions").hidden) return;
    cancelConnection?.();
    $("#single").setAttribute("aria-pressed", !multi);
    $("#multi").setAttribute("aria-pressed", multi);
    $("#soloOptions").hidden = multi;
    $("#roomOptions").hidden = !multi;
    if (multi) warmServer();
  }
  $("#single").onclick = () => chooseStyle(false);
  $("#multi").onclick = () => chooseStyle(true);
  const hints = {
    Together: "Work together to finish one shared puzzle.",
    Race: "Solve the same puzzle on separate boards. First to finish wins.",
    Timed:
      "Place the most pieces before time runs out. Set the timer in the lobby.",
  };
  $("#mode").onchange = () =>
    ($("#modeHint").textContent = hints[$("#mode").value]);
  $("#mode").onchange();
  $("#solo").onclick = () => {
    const n = size;
    update({
      img,
      n,
      mode: "Solo",
      start: Date.now(),
      b: board(n, Date.now()),
      scores: [],
      locks: [],
    });
  };
  $("#roomOptions").onsubmit = (event) => {
    event.preventDefault();
    connect({ img, n: size, mode: $("#mode").value });
  };
}
function join(code = "", name = "", error = "") {
  if (!endpoint) {
    modal(
      "<h2>Multiplayer unavailable</h2><p>This site has no room server connected yet. Choose a puzzle to play solo.</p>",
    );
    return;
  }
  modal(`
    <form id="joinForm" novalidate aria-labelledby="joinTitle">
      <h2 id="joinTitle">Join room</h2>
      <label for="code">Room code</label>
      <input id="code" required placeholder="A1B2C3" autocomplete="off"
        autocapitalize="characters" spellcheck="false" aria-describedby="codeHint codeError">
      <small id="codeHint">Enter the 6-character code from your host.</small>
      <span id="codeError" role="alert"></span>
      <label for="nick">Nickname <span>(optional)</span></label>
      <input id="nick" placeholder="Play as a guest" maxlength="18" autocomplete="nickname">
      <button type="submit" class="primary" id="enter">Join room</button>
    </form>`);
  $("#close").onclick = closeDialog;
  if (!error) warmServer();
  const field = $("#code");
  field.value = code;
  $("#nick").value = name;
  function feedback(message) {
    $("#codeError").textContent = message;
    $("#codeHint").hidden = !!message;
    field.setAttribute("aria-invalid", !!message);
    if (message) field.focus();
  }
  if (error) feedback(error);
  field.oninput = () => feedback("");
  $("#joinForm").onsubmit = (event) => {
    event.preventDefault();
    const value = field.value.trim().toUpperCase();
    if (!value) return feedback("Enter a room code to join.");
    if (!/^[A-F0-9]{6}$/.test(value))
      return feedback("Use 6 characters with numbers 0–9 and letters A–F.");
    connect({ code: value });
  };
}
$("#join").onclick = () => join();

let socket,
  state,
  view,
  offset = 0;
const send = (m) => socket?.readyState === 1 && socket.send(JSON.stringify(m));
// Keep the room secret out of invitation URLs. A new tab in the same
// browser can recover a seat without trusting player names.
const seatKey = (code) => "jiggy:seat:" + code;
function rememberedSeat(code) {
  if (!/^[A-F0-9]{6}$/.test(code)) return;
  try {
    const seat = JSON.parse(localStorage.getItem(seatKey(code)));
    if (seat?.expires > Date.now() && /^[a-f0-9]{32}$/.test(seat.token))
      return seat;
    if (seat) localStorage.removeItem(seatKey(code));
  } catch {}
}
for (const key of Object.keys(localStorage))
  if (key.startsWith("jiggy:seat:"))
    rememberedSeat(key.slice("jiggy:seat:".length));
const invite = new URLSearchParams(location.search)
  .get("room")
  ?.trim()
  .toUpperCase();
if (invite) {
  const seat = rememberedSeat(invite);
  join(invite, seat?.name);
  if (seat && endpoint) $("#joinForm").requestSubmit();
}
function connect(options, name = $("#nick").value, previousToken) {
  const seat = rememberedSeat(options.code);
  const token =
    previousToken ||
    seat?.token ||
    (options.code && sessionStorage.token) ||
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("");
  if (!name.trim() && seat) name = seat.name;
  const reconnecting = !!state?.code;
  const submit = options.code ? $("#enter") : $("#create");
  const label = options.code ? "Join room" : "Create room";
  let ws,
    timer,
    hint,
    attempts = 0;
  const ref = crypto
    .getRandomValues(new Uint32Array(1))[0]
    .toString(16)
    .padStart(8, "0");
  const address = new URL(endpoint);
  address.searchParams.set("ref", ref);
  if (options.code && address.pathname === "/ws")
    address.searchParams.set("room", options.code);
  const deadline = Date.now() + 90000;
  let healthy = false;
  function timeoutMessage() {
    return healthy
      ? "The server is online, but the live connection failed. Try switching between Wi-Fi and mobile data."
      : "The room server hasn’t responded after 90 seconds. Check your connection and try again.";
  }
  if (reconnecting) {
    modal('<h2>Reconnecting…</h2><a href="/">Leave room</a>');
    $("#close").onclick = () => (location.href = "/");
  } else {
    cancelConnection?.();
    submit.insertAdjacentHTML(
      "beforebegin",
      '<div id="networkStatus" role="status"></div>',
    );
    cancelConnection = () => {
      stop();
      $("#networkStatus")?.remove();
    };
    submit.closest("form").oninput = () => {
      if (!submit.disabled) cancelConnection?.();
    };
  }
  function lock(busy) {
    if (reconnecting) return;
    for (const el of dialog.querySelectorAll("#sizes button, input, select"))
      el.disabled = busy;
    submit.disabled = busy;
    submit.textContent = busy
      ? options.code
        ? "Joining room…"
        : "Creating room…"
      : label;
    submit.classList.toggle("busy", busy);
  }
  function status(text) {
    if (reconnecting) return;
    $("#networkStatus").textContent =
      attempts > 1 ? text + " · Ref " + ref : text;
    submit.scrollIntoView({ block: "nearest" });
  }
  function stop() {
    clearTimeout(timer);
    clearTimeout(hint);
    if (ws) {
      ws.onmessage = ws.onopen = ws.onclose = null;
      ws.close();
    }
    socket = null;
    lock(false);
    cancelConnection = undefined;
  }
  function failed(message) {
    stop();
    if (reconnecting) {
      modal(
        '<h2>Connection lost</h2><p id="roomError"></p><button id="retry" class="primary">Try again</button><a href="/">Leave room</a>',
      );
      $("#roomError").textContent = message;
      $("#retry").onclick = () => connect(options, name);
      return;
    }
    status(message);
    const notice = $("#networkStatus");
    notice.classList.add("failed");
    if (attempts <= 1) notice.append(" · Ref " + ref);
    const check = document.createElement("a");
    check.href = "/check.html";
    check.textContent = "Check connection";
    check.target = "_blank";
    check.rel = "noopener noreferrer";
    notice.append(document.createElement("br"), check);
    submit.textContent = "Try again";
    cancelConnection = () => {
      $("#networkStatus")?.remove();
      submit.textContent = label;
      cancelConnection = undefined;
    };
  }
  function attempt() {
    if (!navigator.onLine)
      return failed("You’re offline. Reconnect to play with friends.");
    const remaining = deadline - Date.now();
    if (remaining <= 0) return failed(timeoutMessage());
    attempts++;
    if (attempts === 3)
      warmServer(ref).then((ok) => {
        healthy = !!ok;
      });
    lock(true);
    status(
      attempts === 1
        ? "Contacting the room server…"
        : healthy
          ? "Room server online. Retrying the live connection…"
          : "Waiting for the room server… Retrying automatically.",
    );
    try {
      ws = socket = new WebSocket(address.href);
    } catch {
      return failed("Couldn’t connect to multiplayer. Try again later.");
    }
    hint = setTimeout(
      () =>
        status("The server may be waking up. This can take about a minute."),
      3000,
    );
    // A sleeping service can reject upgrades immediately. Give the server
    // the full wake-up window even when individual handshakes fail fast.
    let sent = false;
    timer = setTimeout(
      () => {
        if (Date.now() >= deadline) return failed(timeoutMessage());
        ws.close();
      },
      Math.min(20000, remaining),
    );
    ws.onopen = () => {
      clearTimeout(hint);
      clearTimeout(timer);
      sent = true;
      timer = setTimeout(
        () => failed("The server didn’t confirm your room. Please try again."),
        Math.min(15000, deadline - Date.now()),
      );
      status(
        options.code ? "Checking your room code…" : "Setting up your room…",
      );
      send({ ...options, name, token });
    };
    ws.onmessage = receive;
    ws.onclose = (event) => {
      clearTimeout(timer);
      clearTimeout(hint);
      if (event.code === 4001) {
        location.replace("/");
        return;
      }
      if (established) {
        view?.destroy();
        view = null;
        modal('<h2>Reconnecting…</h2><a href="/">Leave room</a>');
        $("#close").onclick = () => (location.href = "/");
        setTimeout(() => {
          // A background tab may only notice a lost connection after a
          // different tab has taken over. Do not reclaim it automatically.
          const current = rememberedSeat(state.code);
          if (current && current.owner !== ref) return location.replace("/");
          connect({ code: state.code }, name, token);
        }, 1500);
        return;
      }
      if (!navigator.onLine)
        return failed("You’re offline. Reconnect to play with friends.");
      if (event.code === 1008)
        return failed("Too many requests. Please wait a minute and try again.");
      // Do not automatically send a second create request if the first
      // may have reached the server before the reply was lost.
      if (sent && !options.code)
        return failed(
          "The connection closed before your room was confirmed. Please try again.",
        );
      const left = deadline - Date.now();
      if (left <= 0) return failed(timeoutMessage());
      status(
        healthy
          ? "Room server online. Retrying the live connection…"
          : "Connection interrupted. Retrying automatically…",
      );
      timer = setTimeout(attempt, Math.min(1500 * attempts, 5000, left));
    };
  }
  let established = false;
  attempt();
  function receive(e) {
    const m = JSON.parse(e.data);
    if (m.error) {
      if (m.error === "Room not found")
        localStorage.removeItem(seatKey(options.code));
      if (!reconnecting && options.code) {
        stop();
        const message =
          m.error === "Room not found"
            ? "Room not found. Check the code with your host."
            : m.error === "Room full or in progress"
              ? "This room is full or already playing. Try another code."
              : m.error;
        return join(options.code, name, message);
      }
      if (reconnecting && m.error === "Room not found") {
        stop();
        modal(
          '<p>This room expired or the server restarted. Create a new room to play again.</p><a href="/">Back to library</a>',
        );
        return;
      }
      return failed(m.error);
    }
    if (m.cursor !== undefined) {
      view?.cursor(m);
      return;
    }
    if (!established) {
      established = true;
      name = m.scores[m.me].name;
      try {
        localStorage.setItem(
          seatKey(m.code),
          JSON.stringify({
            token,
            name,
            owner: ref,
            expires: Date.now() + 86400000,
          }),
        );
      } catch {
        sessionStorage.token = token;
      }
      clearTimeout(timer);
      clearTimeout(hint);
      cancelConnection = undefined;
      dialog.close();
    }
    offset = m.now - Date.now();
    update(m);
  }
}
function update(m) {
  if (!m.b) m.b = state.b;
  state = m;
  if (m.mode === "Solo" && !view) {
    // Migrate positions saved before the tray had explicit membership.
    for (const p of m.b)
      if (p.tray === undefined) {
        p.tray = p.g >= 0 && (p.x > m.n - 0.75 || p.y > m.n - 0.75);
        if (p.tray) p.g = p.id;
      }
  }
  if (m.mode === "Solo") {
    const key = saveKey(m.img, m.n);
    if (m.done) localStorage.removeItem(key);
    else
      localStorage[key] = JSON.stringify({
        ...m,
        elapsed: Date.now() - m.start,
      });
  }
  $("#home").hidden = true;
  $("#game").hidden = !m.start;
  document.body.classList.toggle("playing", !!m.start);
  $("#join").style.display = "none";
  if (m.code && !location.search.includes(m.code))
    history.replaceState(null, "", "/?room=" + m.code);
  $("#title").textContent =
    names[m.img] + " · " + m.mode + (m.code ? " · " + m.code : "");
  roster($("#scores"), m);
  if (!m.start) {
    view?.destroy();
    view = null;
    lobby(m, send, modal, art);
    $("#close").onclick = () => (location.href = "/");
    return;
  }
  if (!view) {
    if ($("#drawer").classList.contains("expanded")) $("#expand").click();
    dialog.close();
    $("#close").onclick = () => dialog.close();
    $("#picture").insertAdjacentHTML("beforeend", art(m.img));
    lastPlaced = m.b.filter((p) => p.g < 0).length;
    view = mount(
      () => state,
      () => Date.now() + offset >= state.start && !state.done,
      (type, id, x, y) => {
        if (socket && (type !== "cursor" || state.mode === "Together"))
          send({ type, id, x, y });
        else if (type === "sweep" || type === "scatter" || type === "return") {
          if (type === "scatter") scatter(state.b, id);
          else returnPieces(state.b, type === "return" ? state.b[id].g : null);
          update(state);
        } else if (type === "snap") {
          if (snap(state.b, id, x, y)) update(state);
        } else if (type === "drop") {
          drop(state.b, id, x, y);
          if (state.b.every((p) => p.g < 0)) state.done = Date.now();
          update(state);
        }
      },
    );
  }
  view();

  const placed = m.b.filter((p) => p.g < 0).length;
  if (placed > lastPlaced && lastPlaced >= 0 && feedback) {
    if (audio) {
      const sound = audio.createOscillator(),
        gain = audio.createGain();
      sound.frequency.value = 560;
      gain.gain.value = 0.035;
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
      sound.connect(gain).connect(audio.destination);
      sound.start();
      sound.stop(audio.currentTime + 0.12);
    }
    navigator.vibrate?.(12);
  }
  lastPlaced = placed;
  const count = m.b.filter((p) => p.g < 0).length;
  $("#progress").textContent = count + " / " + m.b.length;
  tick();
  if (m.done) {
    const best = Math.max(...m.scores.map((p) => p.score));
    const winners = m.scores.filter((p) => p.score === best).map((p) => p.name);
    modal(
      art(m.img) +
        "<h2 id=result></h2><p id=details></p><button class=primary id=again>More puzzles</button>",
    );
    $("#result").textContent = ["Race", "Timed"].includes(m.mode)
      ? (winners.length > 1 ? "Tie · " : "Winner · ") + winners.join(", ")
      : "Puzzle complete!";
    if (["Race", "Timed"].includes(m.mode)) $("#details").before(podium(m));
    roster($("#details"), m);
    const elapsed = (m.done - m.start) / 1000;
    $("#details").prepend(duration(elapsed) + " · " + count + " pieces");
    if (count === m.b.length) {
      const key = "times:" + m.img + ":" + m.n;
      const records = JSON.parse(localStorage.getItem(key) || "{}");
      const best = Math.min(records[m.mode]?.best ?? Infinity, elapsed);
      records[m.mode] = { last: elapsed, best };
      localStorage.setItem(key, JSON.stringify(records));
    }
    if (m.code && m.me === m.scores.findIndex((p) => p.online)) {
      const again = document.createElement("button");
      again.textContent = "Rematch";
      again.id = "rematch";
      again.onclick = () => send({ type: "rematch" });
      $("#again").before(again);
    }
    $("#again").onclick = () => (location.href = "/");
  }
}
function tick() {
  if (!state?.start) return;
  const now = state.done || Date.now() + offset;
  const s = Math.max(
    0,
    Math.floor((state.end ? state.end - now : now - state.start) / 1000),
  );
  const countdown = $("#countdown");
  countdown.hidden = now >= state.start;
  if (!countdown.hidden)
    countdown.textContent = Math.ceil((state.start - now) / 1000);
  $("#time").textContent =
    now < state.start
      ? "Ready in " + Math.ceil((state.start - now) / 1000)
      : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
setInterval(tick, 200);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");

let feedback = localStorage.feedback !== "off",
  audio,
  lastPlaced = -1;
function unlockSound() {
  if (!feedback || !window.AudioContext) return;
  audio ??= new AudioContext();
  if (audio.state === "suspended") audio.resume();
}
document.addEventListener("click", () => {
  if (view) unlockSound();
});
$("#game").addEventListener("pointerdown", unlockSound);
function showFeedback() {
  const button = $("#feedback");
  button.setAttribute("aria-pressed", feedback);
  button.innerHTML = icon(feedback ? "volume-2" : "volume-x");
  button.title = feedback
    ? "Placement sound and vibration on"
    : "Placement sound and vibration off";
}
showFeedback();
$("#feedback").onclick = () => {
  feedback = !feedback;
  localStorage.feedback = feedback ? "on" : "off";
  showFeedback();
};
