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
export function drop(b, id, x, y, locked = () => false) {
  const p = b[id],
    n = Math.sqrt(b.length);
  if (!p || p.g < 0 || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
  const group = b.filter((q) => q.g === p.g);
  let dx = x - p.c,
    dy = y - p.r,
    g = p.g;
  if (Math.hypot(dx, dy) < 0.32) {
    dx = dy = 0;
    g = -1;
  } else {
    const near = b.find(
      (q) =>
        !q.tray &&
        q.g >= 0 &&
        q.g !== g &&
        !locked(q.g) &&
        Math.hypot(q.x - q.c - dx, q.y - q.r - dy) < 0.23 &&
        group.some((t) => Math.abs(t.c - q.c) + Math.abs(t.r - q.r) === 1),
    );
    if (near) {
      dx = near.x - near.c;
      dy = near.y - near.r;
      g = near.g;
    }
  }
  // The table extends a board width past each edge. Keep the same logical
  // coordinates for different screen shapes and for saved games.
  if (
    group.some(
      (q) =>
        q.c + dx < -n ||
        q.r + dy < -n ||
        q.c + dx > 2 * n - 1 ||
        q.r + dy > 2 * n - 1,
    )
  )
    return 0;
  if (g >= 0 && g !== p.g) {
    // A bridging piece can join more than one existing section.
    const joined = new Set([p.g, g]);
    for (const q of b) {
      if (q.tray || q.g < 0 || joined.has(q.g) || locked(q.g)) continue;
      if (
        Math.hypot(q.x - q.c - dx, q.y - q.r - dy) < 0.23 &&
        group.some((t) => Math.abs(t.c - q.c) + Math.abs(t.r - q.r) === 1)
      )
        joined.add(q.g);
    }
    for (const q of b)
      if (!q.tray && q.g !== p.g && joined.has(q.g)) group.push(q);
  }
  for (const q of group)
    Object.assign(q, { x: q.c + dx, y: q.r + dy, tray: false, g });
  return g < 0 ? group.length : 0;
}

// Only a deliberate drag to the tray can separate a joined section.
export function returnPieces(b, group = null, locked = () => false) {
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
