import { createServer } from 'node:http';

// Exercise real HTTP failures for page requests and service-worker fetches.
createServer((_request, response) => {
  response.writeHead(503, {
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  });
  response.end();
}).listen(Number(process.argv[2]), '127.0.0.1');
