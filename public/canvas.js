import { magnet } from "./engine.js";
import { colors } from "./room.js";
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
export function mount(state, playing, move, image) {
  const canvas = document.querySelector("canvas"),
    ctx = canvas.getContext("2d");
  const { n, img, b } = state();
  const $ = (s) => document.querySelector(s);
  const tray = $("#tray"),
    cursors = new Map();
  let selected,
    edges = false,
    last = 0;
  const ids = b
    .slice()
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((p) => p.id);
  const thumbs = new Map();
  const batch = new Set(),
    drawer = $("#drawer"),
    submit = $("#sendPieces");
  const expanded = () => drawer.classList.contains("expanded");
  const sideTray = () =>
    getComputedStyle(drawer).getPropertyValue("--side-tray").trim() === "1";
  const overTray = (e) => {
    const bounds = drawer.getBoundingClientRect();
    return (
      e.clientX >= bounds.left &&
      e.clientX <= bounds.right &&
      e.clientY >= bounds.top &&
      e.clientY <= bounds.bottom
    );
  };
  $("#expand").onclick = () => {
    drawer.classList.toggle("expanded");
    $("#expand").setAttribute("aria-expanded", expanded());
    $("#expand").ariaLabel = expanded()
      ? "Collapse piece tray"
      : "Expand piece tray";
    batch.clear();
    selected = undefined;
    refresh();
  };
  const clearBatch = $("#clearBatch");
  clearBatch.onclick = () => {
    batch.clear();
    refresh();
  };
  submit.onclick = () => {
    if (!playing() || !batch.size) return;
    const selection = [...batch];
    $("#expand").click();
    fit();
    move("scatter", selection);
  };
  $("#brush").onclick = () => {
    if (!playing() || drag) return;
    selected = undefined;
    batch.clear();
    if (edges) $("#edges").click();
    if (expanded()) $("#expand").click();
    move("sweep");
    tray.scrollTo(0, 0);
  };

  // Lift a copy above the tray and board. Keep the original slot in the
  // scroll layout so neighboring pieces do not move under the pointer.
  const floating = document.createElement("canvas");
  floating.className = "liftedPiece";
  floating.setAttribute("aria-hidden", "true");
  function putAway() {
    floating.remove();
    tray.querySelector(".lifting")?.classList.remove("lifting");
  }
  function populate() {
    for (const id of ids) {
      const p = b[id],
        button = document.createElement("button");
      button.ariaLabel = "Piece " + (id + 1);
      const preview = document.createElement("canvas");
      preview.width = preview.height = 100;
      const c = preview.getContext("2d");
      c.translate(18, 18);
      c.scale(64, 64);
      c.save();
      c.clip(paths[id]);
      c.drawImage(tile, -p.c, -p.r, n, n);
      c.restore();
      // Trace the actual cut, including inward tabs, even on pure white artwork.
      c.strokeStyle = "rgba(40,31,74,0.58)";
      c.lineWidth = 1.65 / 64;
      c.stroke(paths[id]);
      button.append(preview);
      button.onclick = (e) => {
        if (!playing()) return;
        if (expanded()) {
          if (batch.has(id)) batch.delete(id);
          else batch.add(id);
        } else {
          selected = selected === id ? undefined : id;
          if (!e.detail && selected !== undefined) {
            canvas.focus();
            keyCell = { x: 0, y: 0 };
          }
        }
        refresh();
      };
      // Swipe along the tray to scroll and drag toward the board to pick up.
      let from,
        swiping = false,
        sliding = false;
      button.onpointerdown = (e) => {
        if (expanded()) {
          // Touch drags can end without a click. Don't suppress the next selection.
          swiping = sliding = false;
          return;
        }
        if (!playing() || drag || button.disabled || pointers.size) return;
        button.setPointerCapture(e.pointerId);
        const side = sideTray();
        from = {
          x: e.clientX,
          y: e.clientY,
          side,
          scroll: side ? tray.scrollTop : tray.scrollLeft,
        };
        swiping = false;
        sliding = false;
      };
      button.onpointermove = (e) => {
        if (!from || !button.hasPointerCapture(e.pointerId)) return;
        const q = state().b[id];
        const dx = from.x - e.clientX,
          dy = from.y - e.clientY;
        const along = from.side ? dy : dx,
          toward = from.side ? dx : dy;
        const scrollable = from.side
          ? tray.scrollHeight > tray.clientHeight
          : tray.scrollWidth > tray.clientWidth;
        if (
          !sliding &&
          scrollable &&
          overTray(e) &&
          (swiping ||
            (Math.abs(along) > 8 && Math.abs(along) > 1.5 * Math.abs(toward)))
        ) {
          swiping = true;
          if (from.side) tray.scrollTop = from.scroll + along;
          else tray.scrollLeft = from.scroll + along;
          return;
        }
        if (!sliding) {
          if (toward < 8 || drag) return;
          swiping = false;
          sliding = true;
          selected = undefined;
          drag = {
            p: { ...q },
            id: e.pointerId,
            g: q.g,
            dx: 0,
            dy: 0,
            lifted: true,
          };
          button.classList.remove("chosen");
          button.classList.add("lifting");
          floating.width = floating.height = preview.width;
          floating.getContext("2d").drawImage(preview, 0, 0);
          document.body.append(floating);
          move("grab", id);
        }
        const rect = canvas.getBoundingClientRect();
        const size = Math.min(
          Math.max(52, (scale * 100) / 64),
          Math.max(110, rect.height / 2),
        );
        floating.style.width = size + "px";
        floating.style.transform =
          "translate(" +
          (e.clientX - size / 2) +
          "px," +
          (e.clientY - size / 2) +
          "px)";
        follow(
          e,
          (e.clientX - rect.left - left) / scale - 0.5,
          (e.clientY - rect.top - top) / scale - 0.5,
        );
        draw();
      };
      button.onpointerup =
        button.onpointercancel =
        button.onlostpointercapture =
          (e) => {
            from = null;
            if (!sliding || drag?.id !== e.pointerId) return;
            putAway();
            const { p, pullX = 0, pullY = 0 } = drag;
            drag = null;
            const bounds = canvas.getBoundingClientRect();
            const cancel =
              e.type !== "pointerup" ||
              e.clientX < bounds.left ||
              e.clientX >= bounds.right ||
              e.clientY < bounds.top ||
              e.clientY >= bounds.bottom;
            if (cancel) move("cancel", id);
            else {
              const target = tablePoint(e);
              move(
                "drop",
                p.id,
                target.x - 0.5 + pullX,
                target.y - 0.5 + pullY,
              );
            }
            refresh();
          };
      button.addEventListener(
        "click",
        (e) => {
          if (sliding || swiping) {
            swiping = false;
            e.stopImmediatePropagation();
            sliding = false;
          }
        },
        true,
      );
      thumbs.set(id, button);
      tray.append(button);
    }
    refresh();
  }
  function refresh() {
    const { b, locks } = state();
    const hasEdges = b.some((p) => p.tray && p.g >= 0 && p.edges.includes(0));
    if (!hasEdges && edges) {
      edges = false;
      tray.scrollTo(0, 0);
    }
    $("#edges").disabled = !hasEdges;
    $("#edges").setAttribute("aria-pressed", edges);
    for (const [id, button] of thumbs) {
      const p = b[id];
      // Keep pointer capture on the invisible tray slot until release.
      if (drag?.lifted && drag.p.id === id) continue;
      const hide = !p.tray || p.g < 0 || (edges && !p.edges.includes(0));
      if (button.hidden !== hide) button.hidden = hide;
      if (button.disabled !== locks.includes(p.g))
        button.disabled = locks.includes(p.g);
      if ((button.hidden || button.disabled) && selected === id)
        selected = undefined;
      if (button.hidden || button.disabled) batch.delete(id);
      const chosen = expanded() ? batch.has(id) : id === selected;
      button.classList.toggle("chosen", chosen);
      if (button.getAttribute("aria-pressed") !== String(chosen))
        button.setAttribute("aria-pressed", chosen);
    }
    clearBatch.hidden = submit.hidden = !batch.size;
    submit.textContent = "Send to board (" + batch.size + ")";
    draw();
  }
  $("#edges").onclick = (e) => {
    edges = !edges;
    e.currentTarget.setAttribute("aria-pressed", edges);
    refresh();
  };
  $("#shuffle").onclick = () => {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    for (const id of ids) tray.append(thumbs.get(id));
    tray.scrollTo(0, 0);
  };
  const paths = b.map((p) => outline(p.edges));
  const tile = document.createElement("canvas");
  const side = img >= 12 ? image.naturalWidth : 358;
  tile.width = tile.height = side;
  tile
    .getContext("2d")
    .drawImage(
      image,
      img >= 12 ? 0 : (img % 3) * 362 + 2,
      img >= 12 ? 0 : Math.floor(img / 3) * 362 + 2,
      side,
      side,
      0,
      0,
      side,
      side,
    );
  let keyCell = null,
    frame;
  function scheduleDraw() {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      draw();
    });
  }
  const lease = state().code
    ? setInterval(() => {
        if (!document.hidden && drag?.p && playing()) move("hold", drag.p.id);
      }, 5000)
    : null;
  canvas.onkeydown = (e) => {
    if (!playing() || expanded() || drag || selected === undefined) return;
    if (e.key === "Escape") {
      keyCell = null;
      selected = undefined;
      refresh();
      return;
    }
    if (
      ![
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Enter",
        " ",
      ].includes(e.key)
    )
      return;
    e.preventDefault();
    keyCell ??= { x: 0, y: 0 };
    if (e.key === "Enter" || e.key === " ") {
      const id = selected;
      selected = undefined;
      move("grab", id);
      move("drop", id, keyCell.x, keyCell.y);
      keyCell = null;
      refresh();
      return;
    }
    keyCell.x = Math.max(
      0,
      Math.min(
        n - 1,
        keyCell.x + (e.key === "ArrowRight") - (e.key === "ArrowLeft"),
      ),
    );
    keyCell.y = Math.max(
      0,
      Math.min(
        n - 1,
        keyCell.y + (e.key === "ArrowDown") - (e.key === "ArrowUp"),
      ),
    );
    fit();
  };
  $("#fit").onclick = () => fit();
  let zoom = 1,
    ox = 0,
    oy = 0,
    scale,
    left,
    top,
    drag,
    order = [];
  function follow(e, x, y) {
    const { b, locks } = state();
    const { p } = drag;
    x += drag.pullX || 0;
    y += drag.pullY || 0;
    const rect = canvas.getBoundingClientRect();
    const half = zoom > 1 ? (n * scale) / zoom / 2 : Infinity;
    const onTable =
      Math.abs(e.clientX - rect.left - rect.width / 2) <
        Math.min(half, rect.width / 2) &&
      Math.abs(e.clientY - rect.top - rect.height / 2) <
        Math.min(half, rect.height / 2);
    const match =
      onTable &&
      !locks.includes(p.g) &&
      magnet(
        b,
        p.id,
        x,
        y,
        (g) => locks.includes(g) || drag.pending?.has(g),
        Math.min(e.pointerType === "touch" ? 0.2 : 0.16, 12 / scale),
      );
    if (match) {
      // Render immediately while the room server validates the join.
      drag.pending ??= new Set();
      for (const q of match.pieces) drag.pending.add(q.g);
      floating.remove();
      const shiftX = p.c + match.dx - x,
        shiftY = p.r + match.dy - y;
      drag.pullX = (drag.pullX || 0) + shiftX;
      drag.pullY = (drag.pullY || 0) + shiftY;
      x += shiftX;
      y += shiftY;
    }
    drag.dx = x - p.x;
    drag.dy = y - p.y;
    if (match) move("snap", p.id, x, y);
    if (match || performance.now() - last >= 100) {
      last = performance.now();
      move("cursor", p.id, x, y);
    }
  }
  // Keep the board centered. Fit distant groups when a save or teammate
  // comes from a differently shaped screen, including after rotation.
  let tableScale = Infinity;
  function draw() {
    const { b, locks } = state();
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = devicePixelRatio;
    const width = Math.round(w * d),
      height = Math.round(h * d);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    $("#fit").hidden = zoom === 1;
    const base = Math.min(w, h) / (n + 0.2);
    if (!drag) {
      let extentX = n / 2,
        extentY = n / 2,
        outside = false;
      for (const p of b) {
        if (p.tray || p.g < 0) continue;
        const x = Math.abs(p.x + 0.5 - n / 2),
          y = Math.abs(p.y + 0.5 - n / 2);
        outside ||= Math.max(x, y) > n / 2;
        extentX = Math.max(extentX, x + 0.5);
        extentY = Math.max(extentY, y + 0.5);
      }
      if (!outside) tableScale = Infinity;
      else
        tableScale = Math.min(tableScale, w / (2 * extentX), h / (2 * extentY));
    }
    const side = Math.min(base, tableScale) * n;
    // Clip the magnified view to the same square at every scale.
    const limit = (side * (zoom - 1)) / 2;
    ox = Math.max(-limit, Math.min(limit, ox));
    oy = Math.max(-limit, Math.min(limit, oy));
    scale = (side * zoom) / n;
    canvas.style.cursor = zoom > 1 ? "grab" : "default";
    $("#minus").disabled = zoom === 1;
    $("#plus").disabled = zoom === 8;

    left = (w - scale * n) / 2 + ox;
    top = (h - scale * n) / 2 + oy;
    refresh.positionPings?.(left, top, scale, side);
    ctx.scale(d, d);
    if (zoom > 1) {
      ctx.beginPath();
      ctx.rect((w - side) / 2, (h - side) / 2, side, side);
      ctx.clip();
    }
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#c6bdd8";
    ctx.fillRect(0, 0, n, n);
    ctx.lineWidth = 1 / scale;
    const owners = new Map(state().owners);
    const moving = (p) => p.g === drag?.g || drag?.pending?.has(p.g);
    const z = (p) => (p.g < 0 ? 0 : moving(p) || owners.has(p.g) ? 2 : 1);
    order = b.slice().sort((a, b) => z(a) - z(b));
    for (const p of order) {
      const owner = owners.get(p.g),
        remote = cursors.get(owner);
      const held = remote && b[remote.id]?.g === p.g ? b[remote.id] : null;
      const active = moving(p) && !locks.includes(p.g);
      if (active && drag.lifted && !drag.pending) continue;
      if (p.tray && !active && !held) continue;
      ctx.save();
      ctx.translate(
        active
          ? drag.p.x + drag.dx + p.c - drag.p.c
          : p.x + (held ? remote.x - held.x : 0),
        active
          ? drag.p.y + drag.dy + p.r - drag.p.r
          : p.y + (held ? remote.y - held.y : 0),
      );
      ctx.globalAlpha = locks.includes(p.g) ? 0.86 : 1;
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
      if (owner !== undefined || selected === p.id || active) {
        ctx.strokeStyle = colors[owner] || "#ff792a";
        ctx.lineWidth = 3 / scale;
      }
      ctx.stroke(paths[p.id]);
      ctx.restore();
    }
    if (
      keyCell &&
      selected !== undefined &&
      document.activeElement === canvas
    ) {
      ctx.strokeStyle = "#5533a0";
      ctx.lineWidth = 3 / scale;
      ctx.strokeRect(keyCell.x, keyCell.y, 1, 1);
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    for (const [i, c] of cursors) {
      if (!state().scores[i]?.online || state().done) continue;
      const x = left + scale * (c.x + (c.id === null ? 0 : 0.5)),
        y = top + scale * (c.y + (c.id === null ? 0 : 0.5));
      ctx.fillStyle = colors[i];
      ctx.font = "bold 13px Nunito";
      const name = state().scores[i].name;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 5, y + 17);
      ctx.lineTo(x + 16, y + 7);
      ctx.fill();
      ctx.fillRect(x + 6, y + 12, ctx.measureText(name).width + 12, 21);
      ctx.fillStyle = "white";
      ctx.fillText(name, x + 12, y + 27);
    }
    ctx.restore();
  }
  function fit() {
    zoom = 1;
    ox = oy = 0;
    draw();
  }
  const pointers = new Map();
  const center = () => ({
    x: canvas.clientWidth / 2,
    y: canvas.clientHeight / 2,
  });
  function change(f, anchor = center(), target = anchor) {
    const next = Math.min(8, Math.max(1, zoom * f));
    const mid = center();
    ox = target.x - mid.x + ((ox + mid.x - anchor.x) * next) / zoom;
    oy = target.y - mid.y + ((oy + mid.y - anchor.y) * next) / zoom;
    zoom = next;
    draw();
  }
  function pinch() {
    const [a, b] = pointers.values();
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }
  function tablePoint(e) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top;
    // A drop beyond the magnified square belongs on the surrounding table.
    if (
      zoom > 1 &&
      Math.max(Math.abs(x - rect.width / 2), Math.abs(y - rect.height / 2)) >
        (n * scale) / zoom / 2
    )
      fit();
    return { x: (x - left) / scale, y: (y - top) / scale };
  }
  function inside(e) {
    if (zoom === 1) return true;
    const mid = center(),
      half = (n * scale) / zoom / 2;
    return (
      Math.max(Math.abs(e.offsetX - mid.x), Math.abs(e.offsetY - mid.y)) <= half
    );
  }
  $("#plus").onclick = () => change(1.4);
  $("#minus").onclick = () => change(1 / 1.4);
  canvas.onwheel = (e) => {
    e.preventDefault();
    if (!drag && !pointers.size)
      change(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), {
        x: e.offsetX,
        y: e.offsetY,
      });
  };
  canvas.onpointerdown = (e) => {
    keyCell = null;
    if (
      !playing() ||
      expanded() ||
      pointers.size >= 2 ||
      (drag && !pointers.size)
    )
      return;
    if (refresh.point && !drag && !pointers.size) {
      refresh.point(
        (e.offsetX - left) / scale,
        (e.offsetY - top) / scale,
        inside(e),
      );
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pointers.size === 2) {
      if (drag?.p) move("cancel", drag.p.id);
      drawer.classList.remove("returning");
      drag = null;
      draw();
      return;
    }
    const x = (e.offsetX - left) / scale,
      y = (e.offsetY - top) / scale;
    const p =
      selected === undefined &&
      inside(e) &&
      order.findLast(
        (q) =>
          !q.tray &&
          q.g >= 0 &&
          !state().locks.includes(q.g) &&
          Math.abs(q.x + 0.5 - x) < 0.54 &&
          Math.abs(q.y + 0.5 - y) < 0.54,
      );
    drag = {
      id: e.pointerId,
      tap: selected !== undefined && inside(e),
      x: e.clientX,
      y: e.clientY,
      ox,
      oy,
      p: p && { ...p },
      g: p?.g,
      dx: 0,
      dy: 0,
    };
    if (p) move("grab", p.id);
    draw();
  };
  canvas.onpointermove = (e) => {
    if (pointers.has(e.pointerId)) {
      const before = pointers.size === 2 ? pinch() : null;
      pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (before) {
        const after = pinch();
        change(after.d / before.d, before, after);
        return;
      }
    }
    if (!drag && playing() && performance.now() - last >= 100) {
      last = performance.now();
      move(
        "cursor",
        null,
        (e.offsetX - left) / scale,
        (e.offsetY - top) / scale,
      );
    }
    if (drag?.id !== e.pointerId) return;
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (Math.hypot(x, y) > 6) drag.tap = false;
    if (drag.p) {
      drawer.classList.toggle("returning", overTray(e));
      follow(e, drag.p.x + x / scale, drag.p.y + y / scale);
    } else if (zoom > 1 && !drag.tap) {
      ox = drag.ox + x;
      oy = drag.oy + y;
    }
    scheduleDraw();
  };
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      (e) => {
        if (!pointers.delete(e.pointerId)) return;
        if (pointers.size) {
          const [[id, point]] = pointers;
          const rect = canvas.getBoundingClientRect();
          drag = { id, x: rect.left + point.x, y: rect.top + point.y, ox, oy };
          return;
        }
        if (drag?.id !== e.pointerId) return;
        if (
          drag.tap &&
          selected !== undefined &&
          e.type === "pointerup" &&
          inside(e)
        ) {
          const id = selected;
          selected = undefined;
          drag = null;
          move("grab", id);
          move(
            "drop",
            id,
            Math.floor((e.offsetX - left) / scale),
            Math.floor((e.offsetY - top) / scale),
          );
          refresh();
          return;
        }
        const { p, dx, dy } = drag;
        drag = null;
        drawer.classList.remove("returning");
        if (p) {
          const action =
            e.type !== "pointerup" ? "cancel" : overTray(e) ? "return" : "drop";
          if (action === "return" && edges) $("#edges").click();
          if (action === "drop" && zoom > 1 && !inside(e)) {
            const target = tablePoint(e);
            move(action, p.id, target.x - 0.5, target.y - 0.5);
          } else move(action, p.id, p.x + dx, p.y + dy);
        }
        draw();
      };
  // The reference floats over the board without blocking play.
  const picture = $("#picture");
  const togglePicture = () => {
    picture.hidden = !picture.hidden;
    $("#reference").setAttribute("aria-pressed", !picture.hidden);
  };
  $("#reference").onclick = picture.querySelector("button").onclick =
    togglePicture;
  let anchor;
  picture.onpointerdown = (e) => {
    if (e.target.closest("button")) return;
    picture.setPointerCapture(e.pointerId);
    anchor = [e.clientX - picture.offsetLeft, e.clientY - picture.offsetTop];
  };
  picture.onpointermove = (e) => {
    if (!picture.hasPointerCapture(e.pointerId) || !anchor) return;
    picture.style.left =
      Math.max(
        0,
        Math.min(
          canvas.clientWidth - picture.offsetWidth,
          e.clientX - anchor[0],
        ),
      ) + "px";
    picture.style.top =
      Math.max(
        0,
        Math.min(
          canvas.clientHeight - picture.offsetHeight,
          e.clientY - anchor[1],
        ),
      ) + "px";
  };
  const observer = new ResizeObserver(() => {
    tableScale = Infinity;
    picture.removeAttribute("style");
    draw();
  });
  observer.observe(canvas);
  refresh.cursor = (m) => {
    clearTimeout(cursors.get(m.cursor)?.timer);
    m.timer = setTimeout(() => {
      cursors.delete(m.cursor);
      draw();
    }, 2500);
    cursors.set(m.cursor, m);
    scheduleDraw();
  };
  refresh.reject = (id) => {
    if (drag?.p?.id !== id) return;
    putAway();
    drag = null;
    drawer.classList.remove("returning");
    move("cancel", id);
    refresh();
  };
  refresh.destroy = () => {
    refresh.chat?.destroy();
    putAway();
    picture.querySelector(".art")?.remove();
    picture.hidden = true;
    picture.removeAttribute("style");
    $("#reference").setAttribute("aria-pressed", false);
    clearInterval(lease);
    cancelAnimationFrame(frame);
    canvas.onkeydown = null;
    $("#fit").hidden = $("#undoSweep").hidden = clearBatch.hidden = true;
    observer.disconnect();
    tray.replaceChildren();
    for (const c of cursors.values()) clearTimeout(c.timer);
    drawer.classList.remove("returning");
    submit.hidden = true;
    $("#edges").setAttribute("aria-pressed", false);
  };
  populate();
  return refresh;
}
