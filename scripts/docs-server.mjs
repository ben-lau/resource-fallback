import { createServer } from 'node:http';
import { access, readFile, stat } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export async function serveDocs({ port = 0, host = '127.0.0.1' } = {}) {
  const root = fileURLToPath(new URL('../docs/.vitepress/dist/', import.meta.url));
  const base = '/resource-fallback/';
  await access(resolve(root, 'index.html'));
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
  };
  const server = createServer(async (request, response) => {
    response.setHeader('cache-control', 'no-store');
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      const redirect = (pathname) => {
        response.writeHead(308, { location: pathname + url.search });
        response.end();
      };
      if (url.pathname === base.slice(0, -1)) return redirect(base);
      if (!url.pathname.startsWith(base)) throw new Error('outside base');
      let path = resolve(root, decodeURIComponent(url.pathname.slice(base.length)));
      if (path !== root.slice(0, -1) && !path.startsWith(root)) throw new Error('outside output');
      // Resolve against the current build, including pages added after preview started.
      const entry = await stat(path).catch(() => undefined);
      if (entry?.isDirectory()) {
        if (!url.pathname.endsWith('/')) return redirect(url.pathname + '/');
        path = resolve(path, 'index.html');
      } else if (!entry && !extname(path)) {
        path += '.html';
      }
      const body = await readFile(path);
      response.writeHead(200, {
        'content-type': mime[extname(path)] || 'application/octet-stream',
      });
      response.end(body);
    } catch {
      if (request.headers.accept?.includes('text/html')) {
        const body = await readFile(resolve(root, '404.html')).catch(() => undefined);
        if (body) {
          response.writeHead(404, { 'content-type': mime['.html'] });
          return response.end(body);
        }
      }
      response.writeHead(404);
      response.end('Not found');
    }
  });
  await new Promise((accept, reject) => {
    server.once('error', reject);
    server.listen(port, host, accept);
  });
  return {
    url: `http://${host.includes(':') ? '[' + host + ']' : host}:${server.address().port}${base}`,
    close: () =>
      new Promise((accept, reject) => server.close((error) => (error ? reject(error) : accept()))),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      port: { type: 'string', default: '4173' },
      host: { type: 'string', default: '127.0.0.1' },
    },
  });
  const server = await serveDocs({ port: Number(values.port), host: values.host });
  console.log(`Built site served at ${server.url}`);
}
