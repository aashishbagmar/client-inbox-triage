import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const assets = new Map([
  ["/", ["public/index.html", "text/html; charset=utf-8"]],
  ["/app.css", ["public/app.css", "text/css; charset=utf-8"]],
  ["/app.js", ["public/app.js", "text/javascript; charset=utf-8"]],
  ["/sample-data.js", ["public/sample-data.js", "text/javascript; charset=utf-8"]],
  ["/src/triage-core.js", ["src/triage-core.js", "text/javascript; charset=utf-8"]]
]);
const port = Number(process.env.PORT ?? 4173);

function send(res, status, type, body) {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer"
  });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const expectedHost = `${req.headers.host ?? ""}`;
  if (!new Set([`127.0.0.1:${port}`, `localhost:${port}`]).has(expectedHost)) {
    return send(res, 403, "text/plain; charset=utf-8", "Local requests only.");
  }

  const pathname = new URL(req.url, `http://${expectedHost}`).pathname;
  if (req.method === "GET" && assets.has(pathname)) {
    const [file, type] = assets.get(pathname);
    try {
      return send(res, 200, type, await readFile(join(root, file)));
    } catch {
      return send(res, 500, "text/plain; charset=utf-8", "Unable to load the local app.");
    }
  }

  return send(res, 404, "text/plain; charset=utf-8", "Not found.");
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`Local triage UI: http://127.0.0.1:${port}\n`);
  process.stdout.write("Data stays on this machine; no model API or email sending.\n");
});

server.on("error", (error) => {
  process.stderr.write(`server: ${error.message}\n`);
  process.exitCode = 1;
});
