// Static server for test/fixture on http://localhost:8811 (also 127.0.0.1).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixture");
const types = { ".html": "text/html; charset=utf-8", ".webm": "video/webm", ".vtt": "text/vtt", ".srt": "text/plain; charset=utf-8", ".js": "text/javascript" };
http.createServer((req, res) => {
  const p = path.join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  const size = fs.statSync(p).size, type = types[path.extname(p)] || "application/octet-stream";
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || "");
  const cors = { "Access-Control-Allow-Origin": "*" };
  if (range) {
    const a = +range[1], b = range[2] ? +range[2] : size - 1;
    res.writeHead(206, { ...cors, "Content-Type": type, "Content-Range": `bytes ${a}-${b}/${size}`, "Accept-Ranges": "bytes", "Content-Length": b - a + 1 });
    fs.createReadStream(p, { start: a, end: b }).pipe(res);
  } else {
    res.writeHead(200, { ...cors, "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": size });
    fs.createReadStream(p).pipe(res);
  }
}).listen(8811, () => console.log("serving", dir, "on :8811"));
