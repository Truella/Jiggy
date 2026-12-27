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
  if (
    group.some(
      (q) =>
        q.c + dx < -0.25 ||
        q.r + dy < -0.25 ||
        q.c + dx > 2.32 * n ||
        q.r + dy > 1.32 * n - 0.5,
    )
  )
    return 0;
  for (const q of group) Object.assign(q, { x: q.c + dx, y: q.r + dy, g });
  return g < 0 ? group.length : 0;
}
