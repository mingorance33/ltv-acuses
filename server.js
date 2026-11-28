// Servidor para la oficina: sirve public/ y la misma API. Sin dependencias.
// Uso:  SUPERVISOR_PIN=1234 node server.js     (puerto 3000 por defecto)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApi } from "./lib/core.js";
import { fsStore } from "./lib/store-fs.js";

const root = path.dirname(fileURLToPath(import.meta.url));
try { // .env sencillo (opcional)
  for (const l of fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}

const PORT = parseInt(process.env.PORT || "3000", 10);
const handle = createApi(fsStore(process.env.DATA_DIR || path.join(root, "data")));
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".pdf": "application/pdf", ".ico": "image/x-icon", ".png": "image/png", ".svg": "image/svg+xml" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname.startsWith("/api/")) {
      let body = {};
      if (req.method === "POST") {
        const chunks = []; let size = 0;
        for await (const c of req) { size += c.length; if (size > 30e6) throw new Error("Demasiado grande"); chunks.push(c); }
        try { body = JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch { body = {}; }
      }
      const r = await handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body, headers: req.headers });
      if (r.bin) { res.writeHead(r.status, { "Content-Type": r.contentType, "Cache-Control": "no-store" }); return res.end(r.bin); }
      res.writeHead(r.status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end(JSON.stringify(r.json));
    }
    let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[\/\\])+/, "");
    if (p === "/" || p === "\\") p = "/index.html";
    if (p === "/supervisor" || p === "/supervisor/") p = "/supervisor.html";
    const f = path.join(root, "public", p);
    if (!f.startsWith(path.join(root, "public"))) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end("No encontrado"); }
      res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
      res.end(data);
    });
  } catch (e) {
    console.error(e);
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Error interno" }));
  }
}).listen(PORT, () => {
  console.log(`LTV acuses en http://localhost:${PORT}`);
  if (!process.env.SUPERVISOR_PIN) console.warn("⚠ Falta SUPERVISOR_PIN: nadie podrá entrar como supervisor.");
});
