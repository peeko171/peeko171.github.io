const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const TURNIX_ICE_URL = 'https://turnix.io/api/v1/credentials/ice';
const TURNIX_EU_REGION = 'eu-central';
const EXPRESSTURN_URLS = [
  'turn:free.expressturn.com:3478?transport=udp',
  'turn:free.expressturn.com:3478?transport=tcp',
];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function generateRoomCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function randomToken(bytesLen = 16) {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function handleTurnRequest(request, env) {
  if (!env.TURNIX_API_TOKEN) {
    return jsonResponse({ error: 'TURNIX_API_TOKEN is not configured' }, 500);
  }

  const region = env.TURNIX_REGION || TURNIX_EU_REGION;
  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    '';

  const headers = {
    Authorization: `Bearer ${env.TURNIX_API_TOKEN}`,
    'Content-Type': 'application/json',
  };
  if (clientIp) {
    headers['X-TURN-CLIENT-IP'] = clientIp;
  }

  const turnRes = await fetch(TURNIX_ICE_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ttl: 3600,
      fixed_region: region,
      preferred_region: region,
    }),
  });

  const rawText = await turnRes.text();
  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = null;
  }

  if (!turnRes.ok || !parsed?.iceServers) {
    return jsonResponse(
      {
        error: parsed?.error || parsed?.message || `Turnix API error (HTTP ${turnRes.status})`,
      },
      502
    );
  }

  return jsonResponse({
    region,
    iceServers: parsed.iceServers,
    expiresAt: parsed.expiresAt ?? null,
  });
}

function handleSpectatorTurnRequest(env) {
  const username = env.EXPRESSTURN_USERNAME;
  const password = env.EXPRESSTURN_PASSWORD;
  if (!username || !password) {
    return jsonResponse(
      { error: 'EXPRESSTURN_USERNAME / EXPRESSTURN_PASSWORD is not configured' },
      500
    );
  }

  return jsonResponse({
    provider: 'expressturn',
    iceServers: [
      {
        urls: EXPRESSTURN_URLS,
        username,
        credential: password,
      },
    ],
  });
}

export class RoomDurableObject {
  constructor(state, env) {
    this.state = state;
    this.env = env;

    // WebRTC signaling sockets
    this.hostSocket = null;
    this.joinSocket = null;

    // Spectator state (HTTP polling)
    this.spectatorActive = false;
    this.spectatorHostToken = null;
    this.spectatorHostQueue = [];
    this.spectatorViewers = new Map(); // viewerId -> { queue: [] }
  }

  sendSocket(ws, payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {}
  }

  pushHostSpectatorMsg(msg) {
    this.spectatorHostQueue.push(msg);
  }

  pushViewerSpectatorMsg(viewerId, msg) {
    const viewer = this.spectatorViewers.get(viewerId);
    if (viewer) viewer.queue.push(msg);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // --- WebSocket Signaling for Room Chat / Hot-Seat / Link Cable ---
    if (path.endsWith('/ws')) {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426, headers: CORS_HEADERS });
      }

      const role = url.searchParams.get('role');
      if (role !== 'host' && role !== 'join') {
        return new Response('Invalid role', { status: 400, headers: CORS_HEADERS });
      }

      if (role === 'host' && this.hostSocket) {
        return new Response('Host already connected', { status: 409, headers: CORS_HEADERS });
      }
      if (role === 'join' && this.joinSocket) {
        return new Response('Room already has a peer', { status: 409, headers: CORS_HEADERS });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();

      if (role === 'host') {
        this.hostSocket = server;
        this.sendSocket(server, { type: 'waiting' });
        if (this.joinSocket) {
          this.sendSocket(server, { type: 'peer-joined' });
        }
      } else {
        this.joinSocket = server;
        this.sendSocket(server, { type: 'joined' });
        if (this.hostSocket) {
          this.sendSocket(this.hostSocket, { type: 'peer-joined' });
        }
      }

      server.addEventListener('message', (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        if (data?.type === 'leave') {
          server.close(1000, 'Left room');
          return;
        }
        const peer = role === 'host' ? this.joinSocket : this.hostSocket;
        this.sendSocket(peer, data);
      });

      const onClose = () => {
        if (role === 'host' && this.hostSocket === server) {
          this.hostSocket = null;
          this.sendSocket(this.joinSocket, { type: 'peer-left' });
        } else if (role === 'join' && this.joinSocket === server) {
          this.joinSocket = null;
          this.sendSocket(this.hostSocket, { type: 'peer-left' });
        }
      };

      server.addEventListener('close', onClose);
      server.addEventListener('error', onClose);

      return new Response(null, { status: 101, webSocket: client });
    }

    // --- Spectator HTTP Polling Endpoints ---
    if (path.endsWith('/spectator/create') && request.method === 'POST') {
      this.spectatorActive = true;
      this.spectatorHostToken = randomToken(16);
      this.spectatorHostQueue = [];
      this.spectatorViewers.clear();
      return jsonResponse({
        ok: true,
        hostToken: this.spectatorHostToken,
      });
    }

    if (path.endsWith('/spectator/join') && request.method === 'POST') {
      if (!this.spectatorActive) {
        return jsonResponse({ error: 'Spectator stream is not live' }, 404);
      }
      const viewerId = randomToken(8);
      this.spectatorViewers.set(viewerId, { queue: [] });
      this.pushHostSpectatorMsg({
        type: 'spectator-viewer-joined',
        viewerId,
      });
      this.pushHostSpectatorMsg({
        type: 'spectator-count',
        viewerCount: this.spectatorViewers.size,
      });
      return jsonResponse({ viewerId });
    }

    if (path.endsWith('/spectator/signal') && request.method === 'POST') {
      if (!this.spectatorActive) {
        return jsonResponse({ error: 'Spectator stream is not live' }, 404);
      }
      let payload;
      try {
        payload = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid JSON' }, 400);
      }

      if (payload?.role === 'host') {
        if (!payload.token || payload.token !== this.spectatorHostToken) {
          return jsonResponse({ error: 'Unauthorized host token' }, 403);
        }
        if (!payload.to || !this.spectatorViewers.has(payload.to)) {
          return jsonResponse({ error: 'Unknown viewerId' }, 404);
        }
        this.pushViewerSpectatorMsg(payload.to, {
          type: payload.type,
          description: payload.description,
          candidate: payload.candidate,
        });
        return jsonResponse({ ok: true });
      }

      if (payload?.role === 'viewer') {
        if (!payload.viewerId || !this.spectatorViewers.has(payload.viewerId)) {
          return jsonResponse({ error: 'Unknown viewerId' }, 404);
        }
        this.pushHostSpectatorMsg({
          type: payload.type,
          viewerId: payload.viewerId,
          description: payload.description,
          candidate: payload.candidate,
        });
        return jsonResponse({ ok: true });
      }

      return jsonResponse({ error: 'Invalid signal role' }, 400);
    }

    if (path.endsWith('/spectator/poll') && request.method === 'GET') {
      const role = url.searchParams.get('role');
      if (role === 'host') {
        const token = url.searchParams.get('token');
        if (!this.spectatorActive) {
          return jsonResponse({ error: 'Spectator room closed' }, 404);
        }
        if (!token || token !== this.spectatorHostToken) {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
        const messages = this.spectatorHostQueue.splice(0, this.spectatorHostQueue.length);
        return jsonResponse({ messages });
      }

      if (role === 'viewer') {
        const viewerId = url.searchParams.get('viewerId');
        if (!this.spectatorActive) {
          return jsonResponse({ error: 'Spectator room closed' }, 404);
        }
        const viewer = viewerId ? this.spectatorViewers.get(viewerId) : null;
        if (!viewer) {
          return jsonResponse({ error: 'Viewer session not found' }, 404);
        }
        const messages = viewer.queue.splice(0, viewer.queue.length);
        return jsonResponse({ messages });
      }

      return jsonResponse({ error: 'Invalid poll role' }, 400);
    }

    if (path.endsWith('/spectator/leave') && request.method === 'POST') {
      let payload = {};
      try {
        payload = await request.json();
      } catch {
        payload = {};
      }

      if (payload?.role === 'host') {
        if (payload.token && payload.token === this.spectatorHostToken) {
          for (const viewer of this.spectatorViewers.values()) {
            viewer.queue.push({ type: 'spectator-ended' });
          }
          this.spectatorActive = false;
          this.spectatorHostToken = null;
          this.spectatorHostQueue = [];
        }
        return jsonResponse({ ok: true });
      }

      if (payload?.role === 'viewer' && payload.viewerId) {
        if (this.spectatorViewers.delete(payload.viewerId)) {
          this.pushHostSpectatorMsg({
            type: 'spectator-viewer-left',
            viewerId: payload.viewerId,
          });
          this.pushHostSpectatorMsg({
            type: 'spectator-count',
            viewerCount: this.spectatorViewers.size,
          });
        }
        return jsonResponse({ ok: true });
      }

      return jsonResponse({ ok: true });
    }

    return new Response('Not found', { status: 404, headers: CORS_HEADERS });
  }
}

export { RoomDurableObject as Room };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (path === '/health' && request.method === 'GET') {
      const region = env.TURNIX_REGION || TURNIX_EU_REGION;
      return jsonResponse({
        ok: true,
        service: 'gbaemu-rtc-worker',
        turnProvider: 'turnix',
        turnRegion: region,
        turnConfigured: Boolean(env.TURNIX_API_TOKEN),
        spectatorTurnProvider: 'expressturn',
        spectatorTurnConfigured: Boolean(env.EXPRESSTURN_USERNAME && env.EXPRESSTURN_PASSWORD),
        features: {
          roomSignaling: true,
          spectatorSignaling: true,
          spectatorTurnRelay: true,
        },
      });
    }

    // Turnix credentials for chat / hot-seat / link-cable (unchanged).
    if (path === '/api/turn' && request.method === 'POST') {
      return handleTurnRequest(request, env);
    }

    // ExpressTURN credentials for spectator streaming only.
    if (path === '/api/spectator/turn' && request.method === 'POST') {
      return handleSpectatorTurnRequest(env);
    }

    if (path === '/api/rooms' && request.method === 'POST') {
      const code = generateRoomCode();
      return jsonResponse({ code });
    }

    const roomWsMatch = path.match(/^\/api\/rooms\/([A-Z2-9]{6})$/i);
    if (roomWsMatch) {
      const code = roomWsMatch[1].toUpperCase();
      if (!CODE_REGEX.test(code)) {
        return jsonResponse({ error: 'Invalid room code' }, 400);
      }
      const id = env.ROOMS.idFromName(`room:${code}`);
      const stub = env.ROOMS.get(id);
      const doUrl = new URL(request.url);
      doUrl.pathname = `/room/${code}/ws`;
      return stub.fetch(new Request(doUrl.toString(), request));
    }

    if (path === '/api/spectator/rooms' && request.method === 'POST') {
      const code = generateRoomCode();
      const id = env.ROOMS.idFromName(`room:${code}`);
      const stub = env.ROOMS.get(id);
      const res = await stub.fetch(
        new Request(`${url.origin}/room/${code}/spectator/create`, { method: 'POST' })
      );
      const data = await res.json();
      if (!res.ok) return jsonResponse(data, res.status);
      return jsonResponse({ code, hostToken: data.hostToken });
    }

    const specMatch = path.match(/^\/api\/spectator\/rooms\/([A-Z2-9]{6})\/(join|signal|poll|leave)$/i);
    if (specMatch) {
      const code = specMatch[1].toUpperCase();
      const action = specMatch[2].toLowerCase();
      if (!CODE_REGEX.test(code)) {
        return jsonResponse({ error: 'Invalid spectator code' }, 400);
      }
      const id = env.ROOMS.idFromName(`room:${code}`);
      const stub = env.ROOMS.get(id);
      const doUrl = new URL(request.url);
      doUrl.pathname = `/room/${code}/spectator/${action}`;
      return stub.fetch(new Request(doUrl.toString(), request));
    }

    return jsonResponse({ error: 'Not found' }, 404);
  },
};
