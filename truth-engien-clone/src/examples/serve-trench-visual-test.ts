import http from "node:http";
import path from "node:path";
import fs from "node:fs/promises";

const PORT = Number(process.env.PORT ?? 4179);
const root = path.resolve(process.cwd(), "artifacts");

const server = http.createServer(async (req, res) => {
  const url = req.url ?? "/";
  const target = url === "/" ? "trench-visual-test.html" : url.replace(/^\//, "");
  const filePath = path.resolve(root, target);

  // Prevent path traversal.
  if (!filePath.startsWith(root)) {
    res.writeHead(403, { "content-type": "text/plain" });
    res.end("Forbidden");
    return;
  }

  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath);
    const type = ext === ".html"
      ? "text/html; charset=utf-8"
      : ext === ".json"
      ? "application/json; charset=utf-8"
      : "application/octet-stream";

    res.writeHead(200, {
      "content-type": type,
      "cache-control": "no-store"
    });
    res.end(data);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  }
});

server.listen(PORT, () => {
  console.log(`Trench visual test server: http://localhost:${PORT}`);
  console.log("Serving files from:", root);
});
