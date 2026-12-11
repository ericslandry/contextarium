import { createHash, randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeClientFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let headerLen = 2;
  if (len >= 65536) headerLen = 10;
  else if (len >= 126) headerLen = 4;

  const maskKey = randomBytes(4);
  const frame = Buffer.allocUnsafe(headerLen + 4 + len);
  frame[0] = 0x80 | (opcode & 0x0f);
  if (len < 126) {
    frame[1] = 0x80 | len;
  } else if (len < 65536) {
    frame[1] = 0x80 | 126;
    frame.writeUInt16BE(len, 2);
  } else {
    frame[1] = 0x80 | 127;
    frame.writeBigUInt64BE(BigInt(len), 2);
  }
  maskKey.copy(frame, headerLen);
  for (let i = 0; i < len; i++) {
    frame[headerLen + 4 + i] = payloadBuf[i] ^ maskKey[i & 3];
  }
  return frame;
}

class NodeLoopbackWebSocket extends EventTarget {
  #socket;
  #buffer = Buffer.alloc(0);
  #fragments = [];
  #closed = false;

  constructor(socket, head) {
    super();
    this.#socket = socket;
    if (head?.length) this.#onData(head);
    socket.on('data', chunk => this.#onData(chunk));
    socket.on('close', () => this.#emitClose());
    socket.on('error', err => {
      const event = new Event('error');
      Object.assign(event, { error: err });
      this.dispatchEvent(event);
    });
  }

  #emitClose() {
    if (this.#closed) return;
    this.#closed = true;
    this.dispatchEvent(new Event('close'));
  }

  #onData(chunk) {
    this.#buffer = this.#buffer.length ? Buffer.concat([this.#buffer, chunk]) : chunk;
    while (this.#buffer.length >= 2) {
      const first = this.#buffer[0];
      const second = this.#buffer[1];
      const fin = (first & 0x80) !== 0;
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;
      let len = second & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (this.#buffer.length < 4) return;
        len = this.#buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.#buffer.length < 10) return;
        const bigLen = this.#buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(Number.MAX_SAFE_INTEGER)) {
          this.close();
          return;
        }
        len = Number(bigLen);
        offset = 10;
      }

      const maskOffset = offset;
      if (masked) offset += 4;
      if (this.#buffer.length < offset + len) return;

      let payload = this.#buffer.subarray(offset, offset + len);
      if (masked) {
        const unmasked = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) {
          unmasked[i] = payload[i] ^ this.#buffer[maskOffset + (i & 3)];
        }
        payload = unmasked;
      }
      this.#buffer = this.#buffer.subarray(offset + len);

      if (opcode === 0x8) {
        try { this.#socket.end(encodeClientFrame(0x8, Buffer.alloc(0))); } catch {}
        this.#emitClose();
        return;
      }
      if (opcode === 0x9) {
        try { this.#socket.write(encodeClientFrame(0xA, payload)); } catch {}
        continue;
      }
      if (opcode === 0xA) continue;
      if (opcode === 0x1 || opcode === 0x0) {
        this.#fragments.push(Buffer.from(payload));
        if (fin) {
          const text = Buffer.concat(this.#fragments).toString('utf8');
          this.#fragments.length = 0;
          this.dispatchEvent(new MessageEvent('message', { data: text }));
        }
      }
    }
  }

  send(data) {
    if (this.#closed) return;
    const payload = Buffer.from(String(data), 'utf8');
    this.#socket.write(encodeClientFrame(0x1, payload));
  }

  close() {
    if (this.#closed) return;
    try { this.#socket.end(encodeClientFrame(0x8, Buffer.alloc(0))); } catch {}
    try { this.#socket.destroy(); } catch {}
    this.#emitClose();
  }
}

function openFallbackWebSocket(wsUrl) {
  const parsed = new URL(wsUrl);
  if (parsed.protocol !== 'ws:') {
    throw new Error(`Unsupported CDP WebSocket protocol: ${parsed.protocol}`);
  }
  const key = randomBytes(16).toString('base64');
  const expectedAccept = createHash('sha1').update(key + WS_GUID).digest('base64');

  return new Promise((resolve, reject) => {
    const req = httpRequest({
      host: parsed.hostname,
      port: Number(parsed.port) || 80,
      path: `${parsed.pathname}${parsed.search}`,
      method: 'GET',
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': key,
      },
    });
    let settled = false;
    req.on('upgrade', (res, socket, head) => {
      if (settled) return;
      if (res.headers['sec-websocket-accept'] !== expectedAccept) {
        settled = true;
        socket.destroy();
        reject(new Error('Invalid WebSocket handshake accept header'));
        return;
      }
      settled = true;
      resolve(new NodeLoopbackWebSocket(socket, head));
    });
    req.on('response', res => {
      if (settled) return;
      settled = true;
      res.resume();
      reject(new Error(`Unexpected WebSocket upgrade HTTP ${res.statusCode}`));
    });
    req.on('error', err => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    req.end();
  });
}

export async function openCdpWebSocket(wsUrl, { forceFallback = false } = {}) {
  if (!forceFallback && typeof globalThis.WebSocket === 'function') {
    return new Promise((resolve, reject) => {
      const socket = new globalThis.WebSocket(wsUrl);
      const onOpen = () => {
        cleanup();
        resolve(socket);
      };
      const onError = () => {
        cleanup();
        reject(new Error(`Failed to open CDP WebSocket: ${wsUrl}`));
      };
      const cleanup = () => {
        socket.removeEventListener('open', onOpen);
        socket.removeEventListener('error', onError);
      };
      socket.addEventListener('open', onOpen);
      socket.addEventListener('error', onError);
    });
  }
  return openFallbackWebSocket(wsUrl);
}
