import qr from "./qr.js";
import { sizes } from "./engine.js";
export const colors = [
  "#cb4920",
  "#355bc4",
  "#007a65",
  "#8836ae",
  "#a27e00",
  "#ac3167",
  "#23728b",
  "#435224",
];
const $ = (s) => document.querySelector(s);
export function roster(el, m, send) {
  el.replaceChildren();
  const entries = m.scores.map((p, i) => ({ ...p, i }));
  if (m.start) entries.sort((a, b) => b.score - a.score);
  for (const { name, i, score, ready, online } of entries) {
    const row = document.createElement("div");
    row.className = "player";
    row.style.setProperty("--player", colors[i]);
    const fraction = score / (m.n * m.n);
    row.innerHTML = "<strong></strong><b></b><span></span>";
    row.children[0].textContent = Array.from(name)[0].toUpperCase();
    row.children[1].textContent = name + (i === m.me ? " (you)" : "");
    row.children[2].textContent = !online
      ? !m.start && !i
        ? "Host · away"
        : "Away"
      : m.start
        ? score + " · " + Math.floor(fraction * 100) + "%"
        : !i
          ? "Host"
          : ready
            ? "Ready"
            : "Waiting";
    if (online && !m.start && m.scores[i].loading)
      row.children[2].textContent = "Loading…";
    if (m.start && m.mode === "Together" && online)
      row.children[2].textContent = score + (score === 1 ? " pc" : " pcs");
    if (m.start && m.mode !== "Together") {
      const progress = document.createElement("progress");
      progress.value = fraction;
      row.append(progress);
    } else if (!m.start && !m.me && i) {
      const kick = document.createElement("button");
      kick.textContent = "×";
      kick.ariaLabel = "Remove " + name;
      kick.onclick = () => send({ type: "remove", index: i });
      row.append(kick);
    }
    el.append(row);
  }
}
export function lobby(m, send, modal, art) {
  const host = m.me === 0;
  const reuse = $("dialog[open] .lobby") && !!$("#start") === host;
  if (!reuse)
    modal(
      "<div class=lobby>" +
        art(m.img) +
        "<h2>Room " +
        m.code +
        "</h2><div id=settings></div><div class=invite><button id=copy>Copy invite link</button><button id=qr>QR code</button></div><div id=scan></div><h3>Players · " +
        m.scores.length +
        "/8</h3><div id=guests></div><p id=hostStatus role=status hidden>Waiting for the host to reconnect. The next player takes over after 90 seconds.</p>" +
        (host
          ? "<button class=primary id=start>Start game</button>"
          : "<button class=primary id=ready></button>") +
        "</div>",
    );
  $(".lobby h3").textContent = "Players · " + m.scores.length + "/8";
  roster($("#guests"), m, send);
  $("#hostStatus").hidden = m.scores[0].online;
  if (!reuse && navigator.share) {
    const share = document.createElement("button");
    share.textContent = "Share invite";
    share.id = "share";
    share.onclick = async () => {
      try {
        await navigator.share({
          title: "Jiggy",
          text: "Join my puzzle",
          url: location.href,
        });
      } catch (e) {
        if (e.name !== "AbortError") $("#copy").click();
      }
    };
    $("#scan").before(share);
  }
  if (host) {
    if (m.mode !== "Timed") $("#settings [aria-label=Minutes]")?.remove();
    for (const [key, list, label] of [
      ["mode", ["Together", "Race", "Timed"], "Game mode"],
      ["n", sizes, "Pieces"],
      ["minutes", [1, 3, 5, 10, 15], "Minutes"],
    ]) {
      if (key === "minutes" && m.mode !== "Timed") continue;
      const existing = $("#settings").querySelector(
        '[aria-label="' + label + '"]',
      );
      const field = existing || document.createElement("select");
      field.ariaLabel = label;
      if (!existing)
        for (const v of list)
          field.add(
            new Option(
              key === "n" ? v * v + " pcs" : key === "minutes" ? v + " min" : v,
              v,
            ),
          );
      field.value = m[key];
      field.onchange = () =>
        send({
          type: "settings",
          n: m.n,
          mode: m.mode,
          minutes: m.minutes,
          [key]: key === "mode" ? field.value : +field.value,
        });
      if (!existing) $("#settings").append(field);
    }
    const start = $("#start");
    start.textContent = "Start game";
    const loading = m.scores.some((p) => p.loading);
    start.disabled =
      loading || m.scores.length < 2 || m.scores.slice(1).some((p) => !p.ready);
    if (start.disabled)
      start.textContent = loading
        ? "Loading pictures…"
        : m.scores.length < 2
          ? "Waiting for friends…"
          : "Waiting for ready players…";
    start.onclick = () => send({ type: "start" });
  } else {
    $("#settings").textContent =
      m.mode +
      " · " +
      m.n * m.n +
      " pieces" +
      (m.mode === "Timed" ? " · " + m.minutes + " min" : "");
    $("#ready").textContent = m.scores[m.me].ready
      ? "Ready ✓ · Undo"
      : "I'm ready";
    $("#ready").onclick = () => send({ type: "ready" });
  }
  $("#copy").onclick = async (e) => {
    const button = e.currentTarget;
    try {
      await navigator.clipboard.writeText(location.href);
      button.textContent = "Copied!";
    } catch {
      prompt("Invite link", location.href);
    }
  };
  $("#qr").onclick = () => {
    const scan = $("#scan");
    if (scan.childNodes.length) return scan.replaceChildren();
    const code = qr(0, "M");
    code.addData(location.href);
    code.make();
    scan.innerHTML =
      code.createSvgTag(4) +
      "<small>Scan on a device with access to this server.</small>";
  };
}

export function podium(m) {
  const ranked = m.scores.slice().sort((a, b) => b.score - a.score);
  const stage = document.createElement("div");
  stage.className = "podium";
  for (const player of ranked.slice(0, 3)) {
    const place = ranked.findIndex((p) => p.score === player.score) + 1;
    const column = document.createElement("div");
    column.style.height = 100 - place * 16 + "px";
    column.dataset.place = place;
    const name = document.createElement("b");
    name.textContent = player.name;
    column.append(name, "#" + place);
    stage.append(column);
  }
  return stage;
}
