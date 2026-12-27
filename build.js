import { copyFile, cp, writeFile } from "node:fs/promises";

// Vercel serves this directory without starting the Node room server.
const endpoint = process.env.JIGGY_WS_URL?.trim() || "";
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
