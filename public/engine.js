export const sizes = [3, 5, 8, 10, 15, 20];
export function board(n, seed) {
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const slots = Array.from({ length: n * n }, (_, i) => i);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  let pieces = [];
  for (const [id, s] of slots.entries()) {
    const c = id % n,
      r = Math.floor(id / n),
      tab = () => (random() < 0.5 ? -1 : 1);
    pieces.push({
      id,
      c,
      r,
      g: id,
      tray: true,
      x: n + 0.7 + (s % n) * 1.32,
      y: Math.floor(s / n) * 1.32,
      edges: [
        r ? -pieces[id - n].edges[2] : 0,
        c < n - 1 ? tab() : 0,
        r < n - 1 ? tab() : 0,
        c ? -pieces[id - 1].edges[1] : 0,
      ],
    });
  }
  return pieces;
}
// A matching pair has the same offset from its solved position. Check
// only true horizontal/vertical neighbors of the held section.
export function magnet(b, id, x, y, locked = () => false, radius = 0.16) {
  const p = b[id],
    n = Math.sqrt(b.length);
  if (!p || p.g < 0 || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const candidates = [];
  let nearest,
    distance = radius;
  for (const q of b) {
    if (q.tray || q.g < 0 || q.g === p.g || locked(q.g)) continue;
    const dx = q.x - q.c,
      dy = q.y - q.r;
    const gap = Math.hypot(x - p.c - dx, y - p.r - dy);
    if (gap >= radius * 2) continue;
    if (!(
      (q.c > 0 && b[q.id - 1].g === p.g) ||
      (q.c < n - 1 && b[q.id + 1].g === p.g) ||
      b[q.id - n]?.g === p.g ||
      b[q.id + n]?.g === p.g
    ))
      continue;
    candidates.push(q);
    if (gap < distance) {
      nearest = q;
      distance = gap;
    }
  }
  if (!nearest) return;
  const dx = nearest.x - nearest.c,
    dy = nearest.y - nearest.r;
  const groups = new Set([p.g]);
  // A bridging piece can connect several already assembled sections.
  for (const q of candidates)
    if (Math.hypot(q.x - q.c - dx, q.y - q.r - dy) < radius) groups.add(q.g);
  const pieces = b.filter((q) => groups.has(q.g));
  if (!fits(pieces, dx, dy, n)) return;
  return { pieces, dx, dy, g: p.g };
}
function fits(pieces, dx, dy, n) {
  return pieces.every(
    (q) =>
      q.c + dx >= -n &&
      q.r + dy >= -n &&
      q.c + dx <= 2 * n - 1 &&
      q.r + dy <= 2 * n - 1,
  );
}
function place({ pieces, dx, dy, g }) {
  for (const q of pieces)
    Object.assign(q, { x: q.c + dx, y: q.r + dy, tray: false, g });
}
// Preserve the held group ID so the drag and multiplayer lock remain valid.
export function snap(b, id, x, y, locked) {
  const match = magnet(b, id, x, y, locked);
  if (!match) return false;
  sweeps.delete(b);
  place(match);
  return true;
}
export function drop(b, id, x, y, locked = () => false) {
  const p = b[id];
  if (!p || p.g < 0 || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
  sweeps.delete(b);
  const pieces = b.filter((q) => q.g === p.g);
  const dx = x - p.c,
    dy = y - p.r;
  if (Math.hypot(dx, dy) < 0.32) {
    place({ pieces, dx: 0, dy: 0, g: -1 });
    return pieces.length;
  }
  const match = magnet(b, id, x, y, locked, 0.23);
  if (match) place(match);
  else if (fits(pieces, dx, dy, Math.sqrt(b.length)))
    place({ pieces, dx, dy, g: p.g });
  return 0;
}

// Undo is deliberately short lived and never rolls back anyone else's move.
const sweeps = new WeakMap();
export function sweep(b, owner, locked = () => false) {
  const loose = b.filter((p) => !p.tray && p.g >= 0);
  returnPieces(b, null, locked);
  const pieces = loose.filter((p) => p.tray);
  if (pieces.length) sweeps.set(b, { owner, pieces, until: Date.now() + 8000 });
  return pieces.length;
}
export function undoSweep(b, owner, locked = () => false) {
  const last = sweeps.get(b);
  if (!last || last.owner !== owner || Date.now() > last.until) return false;
  sweeps.delete(b);
  for (const p of last.pieces) if (p.tray && !locked(p.g)) p.tray = false;
  return true;
}
// Only a deliberate drag to the tray can separate a joined section.
export function returnPieces(b, group = null, locked = () => false) {
  sweeps.delete(b);
  const counts = new Map();
  if (group === null) {
    for (const p of b)
      if (!p.tray && p.g >= 0) counts.set(p.g, (counts.get(p.g) || 0) + 1);
  }
  for (const p of b) {
    if (p.tray || p.g < 0 || locked(p.g)) continue;
    if (group === null ? counts.get(p.g) !== 1 : p.g !== group) continue;
    p.tray = true;
    p.g = p.id;
  }
}

// Reserve one distinct location per existing piece. Prefer the nearest cell
// for pieces already on the board, even when players have stacked them.
export function scatter(b, ids, locked = () => false) {
  if (!Array.isArray(ids) || ids.length > b.length) return;
  const batch = [...new Set(ids)]
    .filter(Number.isInteger)
    .map((id) => b[id])
    .filter((p) => p?.tray && p.g >= 0 && !locked(p.g));
  if (!batch.length) return;
  sweeps.delete(b);
  const cells = b.map((p) => p.id);
  for (const p of b) {
    if (p.tray) continue;
    let best = 0,
      distance = Infinity;
    for (const [i, id] of cells.entries()) {
      const q = b[id],
        d = (q.c - p.x) ** 2 + (q.r - p.y) ** 2;
      if (d < distance) {
        best = i;
        distance = d;
      }
    }
    cells.splice(best, 1);
  }
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  for (const [i, p] of batch.entries()) {
    if (cells[i] === p.id && cells.length > 1) {
      const j = (i + 1) % cells.length;
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
  }
  for (const [i, p] of batch.entries()) {
    const cell = b[cells[i]];
    p.x = cell.c;
    p.y = cell.r;
    p.tray = false;
    // Even the last available piece must remain loose until the player places it.
    if (cell === p) p.x += p.c === 0 ? 0.42 : -0.42;
  }
}
