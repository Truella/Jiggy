const name = "jiggy-v17";
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(name)
      .then((c) =>
        c.addAll([
          "/",
          "/photos.js",
          "/library.js",
          "/daily.json",
          ...Array.from(
            { length: 48 },
            (_, i) => "/thumb" + (12 + i) + ".webp",
          ),
          ..."book-open calendar-days chevron-up arrow-left eye edge shuffle volume-2 volume-x brush-cleaning play zoom-in zoom-out layout-grid"
            .split(" ")
            .map((i) => "/" + i + ".svg"),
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
      )
      .then(async () => {
        const c = await caches.open(name);
        const daily = await (await c.match("/daily.json")).json();
        await c.addAll(
          daily.map((_, i) => "/thumb" + (60 + i) + ".webp").slice(-100),
        );
      }),
  );
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("jiggy-") && key !== name)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
self.onfetch = (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(name);
      const photo = /^\/photo(\d+)\.webp$/.exec(url.pathname);
      try {
        const res = await fetch(request);
        if (res.ok) {
          if (
            photo ||
            /^\/thumb\d+\.webp$/.test(url.pathname) ||
            url.pathname === "/daily.json"
          )
            await cache.put(request, res.clone()).catch(() => {});
          return res;
        }
        if (!photo) return res;
      } catch {}
      return (
        (await cache.match(request)) ||
        (photo && (await cache.match("/thumb" + photo[1] + ".webp"))) ||
        Response.error()
      );
    })(),
  );
};
