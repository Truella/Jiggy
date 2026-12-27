function outline(edges) {
  const path = new Path2D();
  path.moveTo(0, 0);
  edges.forEach((e, i) => {
    const point = (x, y) =>
      [
        [x, y],
        [1 - y, x],
        [1 - x, 1 - y],
        [y, 1 - x],
      ][i];
    path.lineTo(...point(0.35, 0));
    if (e) {
      path.bezierCurveTo(
        ...point(0.53, 0),
        ...point(0.25, -0.23 * e),
        ...point(0.5, -0.23 * e),
      );
      path.bezierCurveTo(
        ...point(0.75, -0.23 * e),
        ...point(0.47, 0),
        ...point(0.65, 0),
      );
    }
    path.lineTo(...point(1, 0));
  });
  path.closePath();
  return path;
}
export function mount(state, playing, move) {
  const canvas = document.querySelector("canvas"),
    ctx = canvas.getContext("2d");
  const { n, img, b } = state();
  const image = new Image();
  const paths = b.map((p) => outline(p.edges));
  const tile = document.createElement("canvas");
  tile.width = tile.height = 358;
  image.onload = () => {
    tile
      .getContext("2d")
      .drawImage(
        image,
        (img % 3) * 362 + 2,
        Math.floor(img / 3) * 362 + 2,
        358,
        358,
        0,
        0,
        358,
        358,
      );
    draw();
  };
  image.src = "gallery.webp";
  let zoom = 1,
    ox = 0,
    oy = 0,
    scale,
    left,
    top,
    drag,
    order = [];
  function draw() {
    const { b, locks } = state();
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = devicePixelRatio;
    canvas.width = w * d;
    canvas.height = h * d;
    scale = zoom * Math.min(w / (2.32 * n + 1.4), h / (1.32 * n + 0.8));
    left = w / 2 - (scale * (2.32 * n + 0.4)) / 2 + ox;
    top = h / 2 - (scale * (1.32 * n - 0.32)) / 2 + oy;
    ctx.scale(d, d);
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 0.24;
    ctx.drawImage(tile, 0, 0, n, n);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1 / scale;
    ctx.strokeStyle = "#212a4640";
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) ctx.strokeRect(i, j, 1, 1);
    const z = (p) => (p.g < 0 ? 0 : p.g === drag?.g ? 2 : 1);
    order = b.slice().sort((a, b) => z(a) - z(b));
    for (const p of order) {
      const active = p.g === drag?.g;
      ctx.save();
      ctx.translate(p.x + (active ? drag.dx : 0), p.y + (active ? drag.dy : 0));
      ctx.globalAlpha = locks.includes(p.g) ? 0.55 : 1;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, 1, 1);
      // Use a continuous closed contour for clipping the artwork.
      ctx.clip(paths[p.id]);
      ctx.drawImage(tile, -p.c, -p.r, n, n);
      ctx.restore();
      ctx.strokeStyle = active
        ? "#ff792a"
        : p.g < 0
          ? "#ffffff44"
          : "#172a4866";
      ctx.stroke(paths[p.id]);
      ctx.restore();
    }
  }
  function fit() {
    zoom = 1;
    ox = oy = 0;
    draw();
  }
  function change(f) {
    const next = Math.min(8, Math.max(0.6, zoom * f));
    ox *= next / zoom;
    oy *= next / zoom;
    zoom = next;
    draw();
  }
  document.querySelector("#fit").onclick = fit;
  document.querySelector("#plus").onclick = () => change(1.4);
  document.querySelector("#minus").onclick = () => change(1 / 1.4);
  canvas.onwheel = (e) => {
    e.preventDefault();
    change(e.deltaY > 0 ? 0.88 : 1.14);
  };
  canvas.onpointerdown = (e) => {
    if (drag || !playing()) return;
    canvas.setPointerCapture(e.pointerId);
    const x = (e.offsetX - left) / scale,
      y = (e.offsetY - top) / scale;
    const p = order.findLast(
      (q) =>
        q.g >= 0 &&
        !state().locks.includes(q.g) &&
        Math.abs(q.x + 0.5 - x) < 0.54 &&
        Math.abs(q.y + 0.5 - y) < 0.54,
    );
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      ox,
      oy,
      p,
      g: p?.g,
      dx: 0,
      dy: 0,
    };
    if (p) move("grab", p.id);
    draw();
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (drag.p) {
      drag.dx = x / scale;
      drag.dy = y / scale;
    } else {
      ox = drag.ox + x;
      oy = drag.oy + y;
    }
    draw();
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => {
    if (drag?.id !== e.pointerId) return;
    const { p, dx, dy } = drag;
    drag = null;
    if (p) move("drop", p.id, p.x + dx, p.y + dy);
    draw();
  };
  new ResizeObserver(draw).observe(canvas);
  return draw;
}
