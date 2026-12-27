const name = "jiggy-v3";
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(name)
      .then((c) =>
        c.addAll([
          "/",
          "/style.css",
          "/app.js",
          "/room.js",
          "/endpoint.js",
          "/qr.js",
          "/canvas.js",
          "/engine.js",
          "/gallery.webp",
          "/font.woff2",
          "/puzzle.svg",
          "/heart.svg",
          "/circle-help.svg",
          "/users-round.svg",
          "/arrow-up-right.svg",
          "/user-round.svg",
          "/app.webmanifest",
        ]),
      ),
  );
self.onfetch = (e) => {
  if (e.request.method === "GET")
    e.respondWith(
      fetch(e.request).catch(() =>
        caches.open(name).then((c) => c.match(e.request)),
      ),
    );
};
