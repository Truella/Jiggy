import endpoint from "./endpoint.js";
import { roster, lobby, podium } from "./room.js";
import { board, drop, sizes } from "./engine.js";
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
const categories = {
  "All puzzles": names.map((_, i) => i),
  Nature: [2, 5, 6, 11],
  Animals: [1, 4, 8, 10],
  Travel: [0, 2, 3, 7, 9],
  Favorites: JSON.parse(localStorage.favs || "[]"),
};
const icon = (i) => '<i style="--i:url(' + i + '.svg)"></i>';
const art = (i) =>
  '<span class="art" style="--pos:' +
  (i % 3) * 50 +
  "% " +
  (Math.floor(i / 3) * 100) / 3 +
  '%"></span>';
const fav = categories.Favorites;
function gallery(cat) {
  $("#filters").innerHTML = "";
  for (const c in categories) {
    const btn = document.createElement("button");
    btn.innerHTML = (c === "Favorites" ? icon("heart") : "") + c;
    btn.className = c === cat ? "active" : "";
    btn.onclick = () => gallery(c);
    $("#filters").append(btn);
  }
  $("#grid").innerHTML = categories[cat].length
    ? ""
    : "Save puzzles using the heart.";
  for (const i of categories[cat]) {
    const a = document.createElement("article");
    a.innerHTML =
      "<button class=card>" +
      art(i) +
      icon("arrow-up-right") +
      names[i] +
      '</button><button aria-label="Favorite ' +
      names[i] +
      '" aria-pressed="' +
      fav.includes(i) +
      '" class="like ' +
      (fav.includes(i) ? "on" : "") +
      '">' +
      icon("heart") +
      "</button>";
    a.firstChild.onclick = () => setup(i);
    a.lastChild.onclick = () => {
      if (fav.includes(i)) fav.splice(fav.indexOf(i), 1);
      else fav.push(i);
      localStorage.favs = JSON.stringify(fav);
      gallery(cat);
    };
    $("#grid").append(a);
  }
}
gallery("All puzzles");
if (!endpoint) {
  $("#join").hidden = true;
  $("#home p").textContent = "Choose a picture and a grid size to play solo.";
}
const dialog = $("dialog");
function modal(html) {
  $("#content").innerHTML = html;
  dialog.showModal();
}
$("#close").onclick = () => dialog.close();
$("#help").onclick = () =>
  modal(
    "<h2>How to play</h2><p>Pick a picture and a grid size. Drag each piece onto its spot in the faded picture, or join matching neighbors. Use + and − to zoom.</p><p>Choose Together for a shared puzzle, Race to finish first, or Timed for a timed contest. Share your room code with friends.</p>",
  );
dialog.oncancel = (e) => {
  if (socket && !view) location.href = "/";
};
$("#help").ariaLabel = "How to play";
const nickname =
  '<input id=nick placeholder="Nickname (optional)" maxlength=18>';
function setup(img) {
  modal(
    art(img) +
      "<h2>" +
      names[img] +
      '</h2><select id=size aria-label="Grid size">' +
      sizes
        .map(
          (n) =>
            "<option value=" +
            n +
            ">" +
            n +
            " × " +
            n +
            " · " +
            n * n +
            " pieces</option>",
        )
        .join("") +
      "</select><button id=solo class=primary>" +
      icon("user-round") +
      'Play solo</button><div id=roomOptions><hr style="border:1px solid #eee;margin:20px 0 6px">' +
      nickname +
      '<select id=mode aria-label="Multiplayer mode"><option>Together</option><option>Race</option><option value=Timed>Timed · 5 minutes</option></select><button id=create>' +
      icon("users-round") +
      "Create room</button></div>",
  );
  if (!endpoint) {
    $("#roomOptions").hidden = true;
    $("#solo").insertAdjacentHTML(
      "afterend",
      "<p>Multiplayer is unavailable on this site.</p>",
    );
  }
  const saved = JSON.parse(localStorage.solo || "null");
  if (saved?.img === img) {
    const resume = document.createElement("button");
    resume.textContent = "Resume solo · " + saved.n * saved.n + " pieces";
    resume.onclick = () =>
      update({ ...saved, start: Date.now() - saved.elapsed });
    $("#solo").after(resume);
  }
  $("#solo").onclick = () => {
    const n = +$("#size").value;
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
  $("#create").onclick = () =>
    connect({ img, n: +$("#size").value, mode: $("#mode").value });
}
function join(code = "") {
  if (!endpoint) {
    modal(
      "<h2>Multiplayer unavailable</h2><p>This site has no room server connected yet. Choose a puzzle to play solo.</p>",
    );
    return;
  }
  modal(
    '<h2>Join room</h2><input id=code placeholder="Room code" maxlength=6>' +
      nickname +
      "<button class=primary id=enter>Join room</button>",
  );
  $("#code").value = code;
  $("#enter").onclick = () => {
    const code = $("#code").value.trim().toUpperCase();
    if (code) connect({ code });
  };
}
$("#join").onclick = () => join();
const invite = new URLSearchParams(location.search).get("room");
if (invite) join(invite);
let socket,
  state,
  view,
  offset = 0;
const send = (m) => socket?.readyState === 1 && socket.send(JSON.stringify(m));
function connect(options, name = $("#nick").value) {
  const token = (sessionStorage.token ??= Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join(""));
  modal("<p>Connecting…</p>");
  const ws = (socket = new WebSocket(endpoint));
  ws.onopen = () => send({ ...options, name, token });
  let initial = true;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.error) {
      socket = null;
      if (state) state.done = Date.now();
      $("#close").onclick = () => (location.href = "/");
      ws.onclose = null;
      ws.close();
      modal("<p>" + m.error + "</p>");
      return;
    }
    if (m.cursor !== undefined) {
      view?.cursor(m);
      return;
    }
    if (initial) {
      dialog.close();
      initial = false;
    }
    offset = m.now - Date.now();
    update(m);
  };
  ws.onclose = (event) => {
    if (event.code === 4001) {
      location.href = "/";
      return;
    }
    if (state?.code) {
      view?.destroy();
      view = null;
      modal('<h2>Reconnecting…</h2><a href="/">Leave room</a>');
      setTimeout(() => connect({ code: state.code }, name), 1500);
      return;
    }
    modal("<h2>Disconnected</h2><button id=retry>Reconnect</button>");
    $("#retry").onclick = () => location.reload();
  };
}
function update(m) {
  if (!m.b) m.b = state.b;
  state = m;
  if (m.mode === "Solo") {
    if (m.done) localStorage.removeItem("solo");
    else
      localStorage.solo = JSON.stringify({
        ...m,
        elapsed: Date.now() - m.start,
      });
  }
  $("#home").hidden = true;
  $("#game").hidden = !m.start;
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
    dialog.close();
    $("#close").onclick = () => dialog.close();
    view = mount(
      () => state,
      () => Date.now() + offset >= state.start && !state.done,
      (type, id, x, y) => {
        if (socket && (type !== "cursor" || state.mode === "Together"))
          send({ type, id, x, y });
        else if (type === "drop") {
          drop(state.b, id, x, y);
          if (state.b.every((p) => p.g < 0)) state.done = Date.now();
          update(state);
        }
      },
    );
  }
  view();
  $("#reference").onclick = () =>
    modal(art(m.img) + "<h2>" + names[m.img] + "</h2>");
  const placed = m.b.filter((p) => p.g < 0).length;
  if (placed > lastPlaced && lastPlaced >= 0 && feedback) {
    if (audio) {
      const sound = audio.createOscillator(),
        gain = audio.createGain();
      sound.frequency.value = 720;
      gain.gain.value = 0.06;
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
      sound.connect(gain).connect(audio.destination);
      sound.start();
      sound.stop(audio.currentTime + 0.12);
    }
    navigator.vibrate?.(20);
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
    $("#details").prepend(
      Math.floor((m.done - m.start) / 1000) + "s · " + count + " pieces",
    );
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

let feedback = false,
  audio,
  lastPlaced = -1;
$("#feedback").onclick = (e) => {
  feedback = !feedback;
  e.currentTarget.setAttribute("aria-pressed", feedback);
  if (feedback && window.AudioContext) {
    audio ??= new AudioContext();
    audio.resume();
  }
};
$("#full").hidden = !document.fullscreenEnabled;
$("#full").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
