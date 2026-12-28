// The link with the simulator open in the browser. Everything stays in this
// computer: the page asks for commands at 127.0.0.1 and sends back the results.
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';

const MAX_BODY = 1024 * 1024;
const secret = () => randomBytes(24).toString('hex');
const same = (a, b) => !!a && !!b && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// `origin` is the only site that may connect. `poll` is how long a request waits
// for a command, and `grace` how long the tab may be away, as in a reload.
export async function createLink({ origin, poll = 25000, grace = 5000 }) {
  let key, session, waiting, lost, arrive, next = 0, patience = grace;
  const queue = [], pending = new Map();
  const connected = () => !!session && (!!waiting || !!lost);

  function drop(message) {
    clearTimeout(lost);
    lost = session = undefined;
    queue.length = 0;
    for (const { reject } of pending.values()) reject(Error(message));
    pending.clear();
  }
  function away() {
    clearTimeout(lost);
    lost = setTimeout(() => drop('The simulator tab was closed or disconnected.'), patience);
  }
  function deliver() {
    if (!waiting || !queue.length) return;
    const { response, timer } = waiting;
    clearTimeout(timer);
    waiting = undefined;
    away(); // Until the next request of the page.
    send(response, 200, queue.shift());
  }
  function send(response, status, value) {
    response.writeHead(status, value && { 'Content-Type': 'application/json' });
    response.end(value && JSON.stringify(value));
  }
  function release() {
    if (!waiting) return;
    clearTimeout(waiting.timer);
    const { response } = waiting;
    waiting = undefined;
    send(response, 204);
  }

  const server = createServer(async (request, response) => {
    // Another site, or a domain that points here, gets nothing.
    if (request.headers.host !== '127.0.0.1:' + server.address().port || request.headers.origin !== origin) return send(response, 403);
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'OPTIONS') {
      response.setHeader('Access-Control-Allow-Methods', 'POST');
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      response.setHeader('Access-Control-Allow-Private-Network', 'true');
      response.setHeader('Access-Control-Max-Age', '600');
      return send(response, 204);
    }
    if (request.method !== 'POST') return send(response, 405);
    let body = '';
    try {
      request.setEncoding('utf8');
      for await (const chunk of request) {
        body += chunk;
        if (body.length > MAX_BODY) return send(response, 413);
      }
      body = body ? JSON.parse(body) : {};
    } catch { return send(response, 400); }
    const token = request.headers.authorization?.replace(/^Bearer /, '');

    if (request.url === '/connect') {
      // The key of the link works once. A reload comes back with its session.
      if (!same(token, key) && !same(token, session)) return send(response, 403);
      if (same(token, key)) key = undefined;
      release();
      patience = grace;
      session = secret();
      away();
      send(response, 200, { session });
      arrive?.();
      return;
    }
    if (!same(token, session)) return send(response, 403);
    if (request.url === '/poll') {
      release();
      clearTimeout(lost);
      lost = undefined;
      waiting = { response, timer: setTimeout(() => { away(); release(); }, poll) };
      response.on('close', () => { if (waiting?.response === response) { clearTimeout(waiting.timer); waiting = undefined; away(); } });
      return deliver();
    }
    if (request.url === '/result') {
      const call = pending.get(body?.id);
      pending.delete(body?.id);
      if (body?.error) call?.reject(Error(String(body.error)));
      else call?.resolve(body?.result);
      return send(response, 204);
    }
    if (request.url === '/bye') {
      release();
      drop('The user disconnected the simulator.');
      return send(response, 204);
    }
    send(response, 404);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));

  return {
    connected,
    // What goes after the # of the address, so it never reaches the web server.
    invite() {
      key = secret();
      return server.address().port + '.' + key;
    },
    arrival(ms) {
      if (connected()) return Promise.resolve(true);
      return new Promise(resolve => {
        const timer = setTimeout(() => { arrive = undefined; resolve(false); }, ms);
        arrive = () => { clearTimeout(timer); arrive = undefined; resolve(true); };
      });
    },
    // The tab is going to another page of the site, which connects again when it is ready.
    moved(ms) {
      patience = ms + 60000; // A slow page may still arrive after the answer.
      away();
      return new Promise(resolve => {
        const timer = setTimeout(() => { arrive = undefined; resolve(false); }, ms);
        arrive = () => { clearTimeout(timer); arrive = undefined; resolve(true); };
      });
    },
    call(command, ms = 90000) {
      if (!connected()) return Promise.reject(Error('The simulator is not open.'));
      const id = ++next;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(Error('The simulator did not answer in time.')); }, ms);
        const end = done => value => { clearTimeout(timer); done(value); };
        pending.set(id, { resolve: end(resolve), reject: end(reject) });
        queue.push({ id, ...command });
        deliver();
      });
    },
    close() {
      drop('Closed');
      release();
      server.close();
      server.closeAllConnections?.();
    },
  };
}
