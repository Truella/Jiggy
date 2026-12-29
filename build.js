import { copyFile, cp, writeFile } from "node:fs/promises";

// Vercel serves this directory without starting the Node room server.
// Keep previews and independent static builds offline unless explicitly configured.
const endpoint =
  process.env.JIGGY_WS_URL?.trim() ??
  (process.env.VERCEL_ENV === "production"
    ? "wss://jiggy-server.onrender.com"
    : "");
if (endpoint) {
  const url = new URL(endpoint);
  if (url.protocol !== "wss:" || url.username || url.password || url.hash)
    throw new Error(
      "JIGGY_WS_URL must be a public wss:// URL without credentials or fragments.",
    );
}

await cp("public", "dist", { recursive: true });
await copyFile("node_modules/qrcode-generator/dist/qrcode.mjs", "dist/qr.js");
await writeFile(
  "dist/endpoint.js",
  "export default " + JSON.stringify(endpoint) + ";\n",
);
if (process.argv.includes("--cloudflare")) {
  await writeFile(
    "dist/endpoint.js",
    'export default location.origin.replace(/^http/, "ws") + "/ws";\n',
  );
}

const support = process.env.JIGGY_SUPPORT_URL?.trim();
if (support) {
  const url = new URL(support);
  if (url.protocol !== "https:" || url.username || url.password)
    throw Error("Use a public HTTPS support link.");
  await writeFile(
    "dist/support.js",
    "export default " + JSON.stringify(url.href) + ";\n",
  );
}
