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
const dialog = $("dialog");
function modal(html) {
  $("#content").innerHTML = html;
  dialog.showModal();
}
$("#close").onclick = () => dialog.close();
$("#help").onclick = () =>
  modal(
    "<h2>How to play</h2><p>Pick a picture and a grid size. Drag each piece onto its spot in the faded picture, or join matching neighbors. Use + and − to zoom.</p><p>Choose Together for a shared puzzle, Race to finish first, or Timed for a five-minute contest. Share your room code with friends.</p>",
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
      'Play solo</button><hr style="border:1px solid #eee;margin:20px 0 6px">' +
      nickname +
      '<select id=mode aria-label="Multiplayer mode"><option>Together</option><option>Race</option><option value=Timed>Timed · 5 minutes</option></select><button id=create>' +
      icon("users-round") +
      "Create room</button>",
  );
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
function connect(options) {
  const name = $("#nick").value;
  const token = (sessionStorage.token ??= Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join(""));
  modal("<p>Connecting…</p>");
  const ws = (socket = new WebSocket(location.origin.replace(/^http/, "ws")));
  ws.onopen = () => send({ ...options, name, token });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.error) {
      ws.onclose = null;
      ws.close();
      modal("<p>" + m.error + "</p>");
      return;
    }
    offset = m.now - Date.now();
    update(m);
  };
  ws.onclose = () => {
    modal("<h2>Disconnected</h2><button id=retry>Reconnect</button>");
    $("#retry").onclick = () => location.reload();
  };
}
function standings() {
  return state.scores
    .map(
      (p, i) =>
        p.name +
        (p.online ? "" : " (away)") +
        (i === state.me ? " (you)" : "") +
        " · " +
        p.score,
    )
    .join("   /   ");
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
  $("#game").hidden = false;
  $("#join").style.display = "none";
  if (m.code) history.replaceState(null, "", "/?room=" + m.code);
  $("#title").textContent =
    names[m.img] + " · " + m.mode + (m.code ? " · " + m.code : "");
  $("#scores").textContent = standings();
  if (!m.start) {
    modal(
      art(m.img) +
        "<h2>Room " +
        m.code +
        "</h2><div>" +
        m.mode +
        " · " +
        m.n * m.n +
        " pieces</div><p id=guests></p><button id=copy>Copy invite link</button>" +
        (m.me === 0 && m.scores.length >= 2
          ? "<button class=primary id=start>Start game</button>"
          : "<p>Waiting for " + (m.me ? "host" : "friends") + "…</p>"),
    );
    $("#guests").textContent = m.scores.map((p) => p.name).join(" · ");
    $("#copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        $("#copy").textContent = "Copied!";
      } catch {
        prompt("Invite link", location.href);
      }
    };
    if ($("#start")) $("#start").onclick = () => send({ type: "start" });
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
        if (socket) send({ type, id, x, y });
        else if (type === "drop") {
          drop(state.b, id, x, y);
          if (state.b.every((p) => p.g < 0)) state.done = Date.now();
          update(state);
        }
      },
    );
  }
  view();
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
    $("#details").textContent =
      $("#time").textContent + " · " + (standings() || count + " pieces");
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
  $("#time").textContent =
    now < state.start
      ? "Ready in " + Math.ceil((state.start - now) / 1000)
      : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
setInterval(tick, 200);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
