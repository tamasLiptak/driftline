// DRIFTLINE: a minimal RFC 6455 WebSocket server on node:http 'upgrade'. No dependencies.
// Text messages only (that is all the room protocol needs). Client frames must be masked.
const crypto = require('node:crypto');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OP = { CONT: 0, TEXT: 1, BINARY: 2, CLOSE: 8, PING: 9, PONG: 10 };
const MAX_BUFFERED_WRITE = 1 << 20; // a client that does not read more than 1 MB behind is dropped
const MAX_FRAGMENTS = 64;           // frames per fragmented message; more closes with 1009

/** Sec-WebSocket-Accept for a Sec-WebSocket-Key. */
function acceptKey(key) {
  return crypto.createHash('sha1').update(key + GUID).digest('base64');
}

function frame(opcode, payload) {
  const len = payload.length;
  let head;
  if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
  else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  head[0] = 0x80 | opcode;
  return Buffer.concat([head, payload]);
}

function refuse(socket, status, text) {
  try { socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); } catch { /* gone */ }
  socket.destroy();
}

/** Origin, when the browser sends one, must be the page's own host (no cross-site use of the relay). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

/**
 * Accept WebSocket connections on `path` of an http server.
 * @param {import('node:http').Server} server
 * @param {string} path
 * @param {(ws: { send(text: string): void, close(code?: number): void, onMessage(fn: (text: string) => void): void,
 *   onClose(fn: () => void): void, remoteAddress: string|undefined }) => void} onConnection
 * @param {{ maxPayload?: number, idleMs?: number, maxConnections?: number, maxPerAddress?: number }} [opts]
 *   maxConnections: open sockets in all (more get 503); maxPerAddress: open sockets per remote address (more get 429)
 * @returns {{ sockets: Set<import('node:net').Socket>, closeAll(): void }}
 */
function attachWebSocket(server, path, onConnection,
  { maxPayload = 4096, idleMs = 30000, maxConnections = 64, maxPerAddress = 8 } = {}) {
  const sockets = new Set();
  /** @type {Map<string, number>} open sockets per remote address */
  const perAddress = new Map();

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    const url = (req.url || '').split('?')[0];
    if (url !== path) return refuse(socket, 404, 'Not Found');
    const key = req.headers['sec-websocket-key'];
    if (req.method !== 'GET' || String(req.headers.upgrade).toLowerCase() !== 'websocket'
      || req.headers['sec-websocket-version'] !== '13' || typeof key !== 'string'
      || Buffer.from(key, 'base64').length !== 16) return refuse(socket, 400, 'Bad Request');
    if (!sameOrigin(req)) return refuse(socket, 403, 'Forbidden');
    const addr = socket.remoteAddress || '?';
    if (sockets.size >= maxConnections) return refuse(socket, 503, 'Service Unavailable');
    if ((perAddress.get(addr) || 0) >= maxPerAddress) return refuse(socket, 429, 'Too Many Requests');
    perAddress.set(addr, (perAddress.get(addr) || 0) + 1);
    socket.once('close', () => {
      const n = (perAddress.get(addr) || 1) - 1;
      if (n > 0) perAddress.set(addr, n); else perAddress.delete(addr);
    });

    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
    socket.setNoDelay(true);
    sockets.add(socket);
    connection(socket, req, head);
  });

  function connection(socket, req, head) {
    const messageFns = [], closeFns = [];
    let buf = Buffer.alloc(0);
    let parts = null, partsLen = 0; // fragmented text message in progress (parts.length <= MAX_FRAGMENTS)
    let open = true, closed = false, idle = null, killer = null;
    const decoder = new TextDecoder('utf-8', { fatal: true });

    const resetIdle = () => {
      clearTimeout(idle);
      idle = setTimeout(() => close(1001), idleMs);
    };

    /** Every write goes through here: a client more than MAX_BUFFERED_WRITE behind on reading is dropped. */
    function write(data) {
      if (socket.destroyed) return false;
      if (socket.writableLength > MAX_BUFFERED_WRITE) { open = false; socket.destroy(); return false; }
      try { socket.write(data); return true; } catch { return false; }
    }

    function close(code = 1000) {
      if (!open) return;
      open = false;
      clearTimeout(idle);
      const body = Buffer.alloc(2); body.writeUInt16BE(code, 0);
      if (write(frame(OP.CLOSE, body))) try { socket.end(); } catch { /* gone */ }
      killer = setTimeout(() => socket.destroy(), 2000);
      killer.unref?.();
    }

    function send(text) {
      if (!open) return;
      write(frame(OP.TEXT, Buffer.from(String(text), 'utf8')));
    }

    function deliver(payload) {
      let text;
      try { text = decoder.decode(payload); } catch { close(1007); return; }
      for (const fn of messageFns) {
        try { fn(text); } catch (e) { console.error('[ws] handler error', e); }
      }
    }

    /** Parse as many whole frames as the buffer holds. */
    function parse() {
      while (open && buf.length >= 2) {
        const b0 = buf[0], b1 = buf[1];
        const fin = (b0 & 0x80) !== 0, opcode = b0 & 0x0f;
        if (b0 & 0x70) return close(1002);           // no extensions negotiated
        if (!(b1 & 0x80)) return close(1002);        // client frames must be masked
        let len = b1 & 0x7f, off = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2); off = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          const big = buf.readBigUInt64BE(2);
          if (big > BigInt(maxPayload)) return close(1009);
          len = Number(big); off = 10;
        }
        const control = opcode >= 8;
        if (control && (!fin || len > 125)) return close(1002);
        if (!control && len > maxPayload) return close(1009);
        if (buf.length < off + 4 + len) return;     // wait for the rest
        const mask = buf.subarray(off, off + 4);
        const payload = Buffer.from(buf.subarray(off + 4, off + 4 + len));
        for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
        buf = buf.subarray(off + 4 + len);

        switch (opcode) {
          case OP.TEXT:
            if (parts) return close(1002);
            if (fin) deliver(payload);
            else { parts = [payload]; partsLen = len; }
            break;
          case OP.CONT:
            if (!parts) return close(1002);
            partsLen += len;
            if (partsLen > maxPayload || parts.length >= MAX_FRAGMENTS) return close(1009);
            parts.push(payload);
            if (fin) { const whole = Buffer.concat(parts); parts = null; partsLen = 0; deliver(whole); }
            break;
          case OP.BINARY:
            return close(1003);
          case OP.CLOSE: {
            let code = 1000;
            if (len >= 2) {
              const c = payload.readUInt16BE(0);
              if ((c >= 1000 && c <= 1003) || (c >= 1007 && c <= 1011) || (c >= 3000 && c <= 4999)) code = c;
            }
            return close(code);
          }
          case OP.PING:
            if (!write(frame(OP.PONG, payload))) return;
            break;
          case OP.PONG:
            break;
          default:
            return close(1002);
        }
      }
    }

    socket.on('data', (chunk) => {
      if (!open) return;
      resetIdle();
      // A frame's header says its length and parse() refuses one over maxPayload, so the buffer stays small.
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      parse();
    });

    // FIN without a close frame (half-open): nothing more will come, so drop the connection now.
    socket.on('end', () => { if (open) { open = false; socket.destroy(); } });

    socket.on('close', () => {
      open = false;
      clearTimeout(idle); clearTimeout(killer);
      sockets.delete(socket);
      if (closed) return;
      closed = true;
      for (const fn of closeFns) {
        try { fn(); } catch (e) { console.error('[ws] close handler error', e); }
      }
    });

    resetIdle();
    try {
      onConnection({
        send, close,
        onMessage: (fn) => { messageFns.push(fn); },
        onClose: (fn) => { closeFns.push(fn); },
        remoteAddress: socket.remoteAddress,
      });
    } catch (e) {
      console.error('[ws] connection handler error', e);
      close(1011);
      return;
    }
    if (head && head.length) socket.emit('data', head);
  }

  return {
    sockets,
    closeAll() { for (const s of sockets) s.destroy(); sockets.clear(); },
  };
}

module.exports = { attachWebSocket, acceptKey };
