// Local server with no dependencies: `node server.js`, then open http://localhost:3000
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chat, health } from "./lib/handler.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const PUBLIC = ["index.html", "lib/", "data/"];

const server = http.createServer(async (req, res) => {
  const send = (status, json) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(json)); };
  if (req.url === "/api/health") { const o = health(); return send(o.status, o.json); }
  if (req.url === "/api/chat" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) { raw += chunk; if (raw.length > 20000) break; }
    let body = {};
    try { body = JSON.parse(raw || "{}"); } catch { return send(400, { error: "Invalid JSON" }); }
    const o = await chat(body);
    return send(o.status, o.json);
  }
  const path = req.url.split("?")[0] === "/" ? "index.html" : normalize(req.url.split("?")[0]).replace(/^[/\\]+/, "");
  if (!PUBLIC.some((p) => path === p || path.startsWith(p)) || path.includes("..")) { res.writeHead(404); return res.end("Not found"); }
  try {
    const file = await readFile(join(root, path));
    res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream" });
    res.end(file);
  } catch { res.writeHead(404); res.end("Not found"); }
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => console.log(`ShopNest support agent on http://localhost:${port}`));
