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
import { photos } from "./photos.js";
names.push(...photos.map((p) => p.name));
const savedGame = JSON.parse(localStorage.solo || "null");
const fav = JSON.parse(localStorage.favs || "[]");
const photographs = photos.map((_, i) => i + 12);
const categories = {
  All: [...photographs, ...names.slice(0, 12).map((_, i) => i)],
};
for (const tag of [
  "Nature",
  "Animals",
  "Colors",
  "Travel",
  "Flowers",
  "Food",
  "Objects",
  "Water",
  "Art",
]) {
  const ids = photographs.filter((i) => photos[i - 12].tags.includes(tag));
  if (ids.length) categories[tag] = ids;
}
categories.Illustrations = names.slice(0, 12).map((_, i) => i);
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
const date = new Date();
const featured =
  12 +
  (Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000,
  ) %
    photos.length);
const feature = $("#feature");
feature.innerHTML =
  "<div class=featureCopy><span>" +
  icon("calendar-days") +
  "Daily puzzle · " +
  date.toLocaleDateString("en", { month: "short", day: "numeric" }) +
  "</span><strong>" +
  names[featured] +
  '</strong><span class="primary play">' +
  icon("play") +
  "Play now</span></div>" +
  art(featured);
feature.onclick = $("#daily").onclick = () => setup(featured);
function gallery(cat = "All") {
  const mine = cat === "My puzzles";
  const ids = mine
    ? [...new Set([...(savedGame ? [savedGame.img] : []), ...fav])]
    : categories[cat];
  feature.hidden = mine;
  $("#mine").classList.toggle("current", mine);
  $("#library").classList.toggle("current", !mine);
  $(".strip").hidden = mine;
  $("h1").textContent = mine ? cat : "Library";
  $("#total").textContent = ids.length + " puzzles";
  for (const btn of $("#filters").children)
    btn.classList.toggle("active", btn.textContent === cat);
  $("#grid").innerHTML = ids.length ? "" : "Tap a heart to save a puzzle here.";
  for (const i of ids) {
    const a = document.createElement("article");
    const saved = savedGame?.img === i;
    a.innerHTML =
      '<button class=card aria-label="' +
      names[i] +
      '">' +
      art(i, true) +
      (saved
        ? "<span class=badge>Resume · " +
          Math.round(
            (savedGame.b.filter((p) => p.g < 0).length / savedGame.b.length) *
              100,
          ) +
          "%</span>"
        : "") +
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
      if (mine) gallery(cat);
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
  ["edges", "Edge pieces", "frame"],
  ["guide", "Show guide", "image"],
  ["reference", "View picture", "eye"],
  ["minus", "Zoom out", "zoom-out"],
  ["plus", "Zoom in", "zoom-in"],
  ["fit", "Fit board", "scan"],
  ["feedback", "Sound and vibration", "volume-2"],
  ["full", "Fullscreen", "maximize"],
]) {
  const button = document.createElement("button");
  button.id = id;
  button.title = button.ariaLabel = label;
  button.innerHTML = icon(symbol);
  if (["edges", "guide", "feedback"].includes(id))
    button.setAttribute("aria-pressed", id === "guide");
  $("#tools").append(button);
}
$("#expand").onclick = () => {
  const expanded = $("#drawer").classList.toggle("expanded");
  $("#expand").setAttribute("aria-expanded", expanded);
  $("#expand").ariaLabel = expanded
    ? "Collapse piece tray"
    : "Expand piece tray";
};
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
  const photo = photos[img - 12];
  const credit = photo
    ? '<a target="_blank" rel="noopener" href="https://github.com/UbuntuBudgie/budgie-wallpapers/blob/59addcde4b70d37cfd0460a50c9b9cd9dda6952a/' +
      photo.file +
      '">' +
      photo.author +
      '</a> · <a href="https://creativecommons.org/' +
      (photo.license === "CC0"
        ? "publicdomain/zero/1.0"
        : "licenses/by-sa/4.0") +
      '/" target="_blank" rel="noopener">' +
      photo.license +
      "</a> · Cropped"
    : "AI illustration · Jiggy";
  modal(
    "<div class=picker><h2>" +
      names[img] +
      "</h2>" +
      art(img) +
      "<small>" +
      credit +
      "</small><h3>Choose pieces</h3><div id=sizes></div><button id=solo class=primary>Play solo</button></div><div id=roomOptions hidden>" +
      nickname +
      '<select id=mode aria-label="Multiplayer mode"><option>Together</option><option>Race</option><option value=Timed>Timed</option></select><button id=create>Create room</button></div>',
  );
  if (photo)
    $(".picker img").onerror = (e) => {
      e.target.onerror = null;
      e.target.src = "thumb" + img + ".webp";
    };
  let size = 3;
  for (const n of sizes) {
    const choice = document.createElement("button");
    choice.textContent = n * n;
    choice.setAttribute("aria-pressed", n === size);
    choice.onclick = () => {
      size = n;
      for (const b of $("#sizes").children)
        b.setAttribute("aria-pressed", choice === b);
    };
    $("#sizes").append(choice);
  }
  if (endpoint) $("#roomOptions").hidden = false;
  const saved = JSON.parse(localStorage.solo || "null");
  if (saved?.img === img) {
    const resume = document.createElement("button");
    resume.textContent = "Resume solo · " + saved.n * saved.n + " pieces";
    resume.onclick = () =>
      update({ ...saved, start: Date.now() - saved.elapsed });
    $("#solo").after(resume);
  }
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
  $("#create").onclick = () =>
    connect({ img, n: size, mode: $("#mode").value });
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
