// Keep a bad entry isolated and leave the original available for recovery.
export function notice(text, duration = 4800) {
  const el = document.querySelector("#notice");
  (document.querySelector("dialog[open]") || document.body).append(el);
  el.textContent = text;
  el.hidden = false;
  clearTimeout(notice.timer);
  notice.timer = setTimeout(() => {
    el.hidden = true;
  }, duration);
}
function limited() {
  notice(
    "Saving is unavailable. Keep this tab open and free some browser storage.",
    9000,
  );
}
export function keys() {
  try {
    return Object.keys(localStorage);
  } catch {
    limited();
    return [];
  }
}
export function read(key, fallback = null, valid = () => true) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = JSON.parse(raw);
    if (valid(value)) return value;
  } catch {}
  notice(
    "Some saved data couldn’t be opened. Your other puzzles are still available.",
  );
  return fallback;
}
export function write(key, value) {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    limited();
    return false;
  }
}
export function validBoard(m, count, sizes) {
  const n = m?.n;
  return (
    sizes.includes(n) &&
    Number.isInteger(m.img) &&
    m.img >= 0 &&
    m.img < count &&
    m.mode === "Solo" &&
    Number.isFinite(m.elapsed) &&
    m.elapsed >= 0 &&
    Array.isArray(m.b) &&
    m.b.length === n * n &&
    m.b.every(
      (p, i) =>
        p?.id === i &&
        p.c === i % n &&
        p.r === Math.floor(i / n) &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        Number.isInteger(p.g) &&
        p.g >= -1 &&
        p.g < n * n &&
        Array.isArray(p.edges) &&
        p.edges.length === 4 &&
        p.edges.every((e) => [-1, 0, 1].includes(e)),
    )
  );
}
