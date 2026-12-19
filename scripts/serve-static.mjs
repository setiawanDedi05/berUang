import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';

const port = Number(process.env.PORT ?? 4173);
const rootDir = path.resolve(process.cwd(), 'out');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

async function resolveFile(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0] ?? '/');
  const normalized = path.posix.normalize(cleanPath);
  const relative = normalized.startsWith('/') ? normalized.slice(1) : normalized;
  const candidate = path.resolve(rootDir, relative);

  if (!candidate.startsWith(rootDir)) {
    return null;
  }

  try {
    const stat = await fs.stat(candidate);
    if (stat.isFile()) {
      return candidate;
    }
    if (stat.isDirectory()) {
      const indexFile = path.join(candidate, 'index.html');
      await fs.access(indexFile);
      return indexFile;
    }
  } catch {
    // Try <path>/index.html or <path>.html
  }

  const indexCandidate = path.join(candidate, 'index.html');
  try {
    await fs.access(indexCandidate);
    return indexCandidate;
  } catch {
    // Fall through
  }

  const htmlCandidate = `${candidate}.html`;
  try {
    await fs.access(htmlCandidate);
    return htmlCandidate;
  } catch {
    return null;
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const filePath = await resolveFile(req.url ?? '/');
    if (!filePath) {
      const notFoundPath = path.join(rootDir, '404.html');
      try {
        const body = await fs.readFile(notFoundPath);
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(body);
        return;
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
    const body = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(body);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal server error');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Serving static export on http://127.0.0.1:${port}`);
});
