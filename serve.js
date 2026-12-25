// Gives the app to this computer and to phones on the same Wi-Fi. Nothing else in the Lab can be reached.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)), port = Number(process.env.PORT) || 4747;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
createServer(async (q, a) => {
  try {
    let path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path === '/') path = '/index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep) || !types[extname(file)]) throw 0;
    const body = await readFile(file);
    a.writeHead(200, { 'content-type': types[extname(file)], 'cache-control': 'no-cache' }).end(body);
  } catch { a.writeHead(404).end('Not found'); }
}).listen(port, process.env.HOST || '0.0.0.0', () => {
  console.log(`\n  Mutate is running.\n\n  On this computer:  http://localhost:${port}`);
  for (const list of Object.values(networkInterfaces())) for (const n of list) if (n.family === 'IPv4' && !n.internal) console.log(`  On your phone:     http://${n.address}:${port}`);
  console.log('\n  The phone has to be on the same Wi-Fi. Close this window to stop.\n');
});
