"use strict";

const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const tests = ["field_watercolor_primary", "calendar_watercolor_primary", "outlook_primary", "management_watercolor_primary", "ui_rhythm_mobile"];
const types = { ".html":"text/html; charset=utf-8", ".webmanifest":"application/manifest+json", ".css":"text/css", ".js":"text/javascript", ".webp":"image/webp", ".png":"image/png", ".jpg":"image/jpeg", ".svg":"image/svg+xml" };

// Only serve the application, never the checkout, attachments or backups.
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const name = decodeURIComponent(url.pathname.slice(1)) || "index.html";
    const file = path.resolve(root, name);
    const type = types[path.extname(name)];
    if (!type || (!["index.html","mobile.html","manifest.webmanifest","service-worker.js"].includes(name)
        && !file.startsWith(path.join(root, "assets") + path.sep))) throw Error("Not an app asset");
    const bytes = await readFile(file);
    res.writeHead(200, {"Content-Type": type});
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
});

async function main() {
  const selected = process.argv.slice(2);
  // Existing UI tests share this loopback address and must run in sequence.
  server.listen(4182, "127.0.0.1");
  await once(server, "listening");
  try {
    for (const name of selected.length ? selected : tests) {
      if (!/^[a-z0-9_]+$/.test(name)) throw Error("Invalid test name");
      const child = spawn(process.execPath, ["tools/check_" + name + ".cjs"], { cwd:root, stdio:"inherit" });
      const [code, signal] = await once(child, "exit");
      if (code !== 0) throw Error(name + " failed: " + (signal || code));
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
