// Serves public/ the way Netlify does, so links without .html work.
// Usage: npm run preview (this computer only) or npm run preview -- --wifi (phones on the same Wi-Fi too)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.png': 'image/png', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.pdf': 'application/pdf',
};

function findFile(url) {
  let route;
  try {
    route = decodeURIComponent(new URL(url, 'http://site').pathname);
  } catch (error) {
    return null;
  }
  return [route, `${route}.html`, `${route}/index.html`]
    .map((name) => path.join(publicDir, name))
    .find((file) => file.startsWith(publicDir + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile());
}

export function createSiteServer() {
  return http.createServer((request, response) => {
    const file = findFile(request.url);
    if (!file) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(response);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.argv.includes('--wifi') ? '0.0.0.0' : '127.0.0.1';
  createSiteServer().listen(4180, host, () => console.log(`Preview running on http://${host}:4180`));
}
