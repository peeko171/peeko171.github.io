// RTC signaling + TURN credentials worker (Cloudflare Workers + Durable Objects)
//
// Existing link-cable/chat routes remain unchanged:
//   POST /api/rooms
//   GET  /api/rooms/:code?role=host|join
//   POST /api/turn
//
// Direct spectator streaming routes:
//   POST /api/spectator/rooms
//   GET  /api/spectator/rooms/:code?role=host|viewer
//
// Spectator signaling uses this Worker only for small SDP/ICE messages.
// Video is sent peer-to-peer by WebRTC. Spectator PCs use STUN only (no TURN).
//
// Secret: TURNIX_API_TOKEN (Turnix credentials API)
// Durable Object binding: ROOMS (class Room)

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_PATTERN = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const ROOM_IDLE_MS = 30 * 60 * 1000;
const MAX_SPECTATORS = 8;
const ALLOWED_ORIGIN = "*";

const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400"
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders }
  });
}

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let code = "";
  for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

async function createRoom(env, spectator = false) {
  if (!env.ROOMS) throw new Error("Missing Durable Object binding: ROOMS");
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode();
    const idName = spectator ? `spectator-${code}` : code;
    const stub = env.ROOMS.get(env.ROOMS.idFromName(idName));
    const path = spectator ? "/spectator/init" : "/init";
    const res = await stub.fetch(`https://room${path}`, { method: "POST" });
    if (res.status === 200) return code;
    if (res.status !== 409) break;
  }
  return null;
}

async function turnCredentials(env, request) {
  if (!env.TURNIX_API_TOKEN) {
    return json({ error: "TURN is not configured" }, 500);
  }

  const headers = {
    "Authorization": `Bearer ${env.TURNIX_API_TOKEN}`,
    "Content-Type": "application/json"
  };
  const clientIp = request.headers.get("CF-Connecting-IP");
  if (clientIp) headers["X-TURN-CLIENT-IP"] = clientIp;

  const response = await fetch("https://turnix.io/api/v1/credentials/ice", {
    method: "POST",
    headers,
    body: JSON.stringify({ ttl: 3600 })
  });
  if (!response.ok) {
    return json({ error: "Could not get Turnix credentials" }, 502);
  }
  const data = await response.json();
  if (!Array.isArray(data.iceServers) || data.iceServers.length === 0) {
    return json({ error: "Turnix returned no ICE servers" }, 502);
  }
  return json({ iceServers: data.iceServers });
}

const worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (url.pathname === "/api/turn" && request.method === "POST") {
      try {
        return await turnCredentials(env, request);
      } catch {
        return json({ error: "Could not get TURN credentials" }, 502);
      }
    }

    if (url.pathname === "/api/rooms" && request.method === "POST") {
      try {
        const code = await createRoom(env, false);
        if (!code) return json({ error: "Could not create room" }, 500);
        return json({ code });
      } catch (error) {
        return json({ error: error?.message || "Could not create room" }, 500);
      }
    }

    if (url.pathname === "/api/spectator/rooms" && request.method === "POST") {
      try {
        const code = await createRoom(env, true);
        if (!code) return json({ error: "Could not create spectator room" }, 500);
        return json({ code });
      } catch (error) {
        return json({ error: error?.message || "Could not create spectator room" }, 500);
      }
    }

    const spectatorMatch = url.pathname.match(/^\/api\/spectator\/rooms\/([A-Za-z0-9]{6})$/);
    if (spectatorMatch) {
      const code = spectatorMatch[1].toUpperCase();
      if (!CODE_PATTERN.test(code)) return json({ error: "Invalid spectator code" }, 400);
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return json({ error: "Expected a WebSocket upgrade" }, 426);
      }
      const role = url.searchParams.get("role");
      if (role !== "host" && role !== "viewer") {
        return json({ error: "Invalid spectator role" }, 400);
      }
      const stub = env.ROOMS.get(env.ROOMS.idFromName(`spectator-${code}`));
      return stub.fetch(request);
    }

    const match = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{6})$/);
    if (match) {
      const code = match[1].toUpperCase();
      if (!CODE_PATTERN.test(code)) return json({ error: "Invalid room code" }, 400);
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return json({ error: "Expected a WebSocket upgrade" }, 426);
      }
      const role = url.searchParams.get("role");
      if (role !== "host" && role !== "join") {
        return json({ error: "Invalid role" }, 400);
      }
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(request);
    }

    if ((url.pathname === "/" || url.pathname === "/health") && request.method === "GET") {
      return json({
        ok: true,
        service: "GBA Emulator RTC Worker",
        turnProvider: "Turnix",
        turnConfigured: Boolean(env.TURNIX_API_TOKEN),
        features: {
          roomSignaling: true,
          turnCredentials: true,
          spectatorSignaling: true,
          spectatorVideo: "direct-webrtc-p2p-only",
          spectatorTurnRelay: false
        },
        spectator: "signaling only; video is direct peer-to-peer; TURN is disabled for spectators",
        timestamp: new Date().toISOString()
      });
    }

    return json({ error: "Not found" }, 404);
  }
};

class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/init") {
      if (await this.state.storage.get("created")) {
        return new Response("exists", { status: 409 });
      }
      await this.state.storage.put("created", true);
      await this.state.storage.put("roomType", "normal");
      await this.state.storage.setAlarm(Date.now() + ROOM_IDLE_MS);
      return new Response("ok");
    }

    if (url.pathname === "/spectator/init") {
      if (await this.state.storage.get("created")) {
        return new Response("exists", { status: 409 });
      }
      await this.state.storage.put("created", true);
      await this.state.storage.put("roomType", "spectator");
      await this.state.storage.setAlarm(Date.now() + ROOM_IDLE_MS);
      return new Response("ok");
    }

    if (!(await this.state.storage.get("created"))) {
      return new Response("Room not found", { status: 404 });
    }

    if (url.pathname.startsWith("/api/spectator/")) {
      return this.acceptSpectatorSocket(request, url);
    }

    return this.acceptNormalSocket(request, url);
  }

  acceptNormalSocket(request, url) {
    const role = url.searchParams.get("role");
    if (role !== "host" && role !== "join") {
      return new Response("Invalid role", { status: 400 });
    }
    if (this.state.getWebSockets(role).length > 0) {
      return new Response(role === "host" ? "Room already has a host" : "Room is full", { status: 409 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server, [role]);
    server.serializeAttachment({ mode: "normal", role });

    if (role === "host") {
      this.safeSend(server, { type: "waiting" });
    } else {
      const hosts = this.state.getWebSockets("host");
      if (!hosts.length) {
        this.safeSend(server, { type: "error", error: "Other player is not connected yet" });
      } else {
        this.safeSend(server, { type: "joined" });
        for (const host of hosts) this.safeSend(host, { type: "peer-joined" });
      }
    }

    this.touchRoom();
    return new Response(null, { status: 101, webSocket: client });
  }

  acceptSpectatorSocket(request, url) {
    const role = url.searchParams.get("role");
    if (role !== "host" && role !== "viewer") {
      return new Response("Invalid spectator role", { status: 400 });
    }

    if (role === "host" && this.state.getWebSockets("spectator-host").length > 0) {
      return new Response("Spectator stream already has a host", { status: 409 });
    }
    if (role === "viewer" && this.state.getWebSockets("spectator-viewer").length >= MAX_SPECTATORS) {
      return new Response(`Spectator room is full (maximum ${MAX_SPECTATORS})`, { status: 409 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const viewerId = role === "viewer" ? crypto.randomUUID() : null;
    const tag = role === "host" ? "spectator-host" : "spectator-viewer";

    this.state.acceptWebSocket(server, [tag]);
    server.serializeAttachment({ mode: "spectator", role, viewerId });

    if (role === "host") {
      this.safeSend(server, { type: "spectator-waiting", viewerCount: 0 });
    } else {
      const hosts = this.state.getWebSockets("spectator-host");
      if (!hosts.length) {
        this.safeSend(server, { type: "error", error: "The streamer is not online" });
        try { server.close(4404, "Streamer is offline"); } catch {}
      } else {
        this.safeSend(server, { type: "spectator-ready", viewerId });
        for (const host of hosts) {
          this.safeSend(host, { type: "spectator-viewer-joined", viewerId });
          this.safeSend(host, {
            type: "spectator-count",
            viewerCount: this.state.getWebSockets("spectator-viewer").length
          });
        }
      }
    }

    this.touchRoom();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, message) {
    const attachment = socket.deserializeAttachment() || {};
    if (attachment.mode === "spectator") {
      await this.handleSpectatorMessage(socket, attachment, message);
      return;
    }

    const role = attachment.role;
    if (!role) return;
    const targetRole = role === "host" ? "join" : "host";

    let data;
    try {
      data = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    } catch {
      return;
    }
    if (!data || typeof data.type !== "string") return;

    if (data.type === "leave") {
      this.notifyPeer(role, { type: "peer-left" });
      try { socket.close(1000, "Left room"); } catch {}
      return;
    }

    if (!["offer", "answer", "ice"].includes(data.type)) return;
    const relay = { type: data.type, from: role };

    if (data.type === "offer" || data.type === "answer") {
      if (!data.description || typeof data.description.sdp !== "string") return;
      relay.description = data.description;
    } else {
      relay.candidate = data.candidate ?? null;
    }

    const peers = this.state.getWebSockets(targetRole);
    if (!peers.length) {
      this.safeSend(socket, { type: "error", error: "Other player is not connected yet" });
      return;
    }
    for (const peer of peers) this.safeSend(peer, relay);
    this.touchRoom();
  }

  async handleSpectatorMessage(socket, attachment, message) {
    const { role, viewerId } = attachment;
    let data;
    try {
      data = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    } catch {
      return;
    }
    if (!data || typeof data.type !== "string") return;

    if (data.type === "keepalive") {
      await this.touchRoom();
      return;
    }

    if (data.type === "leave") {
      if (role === "host") {
        for (const viewer of this.state.getWebSockets("spectator-viewer")) {
          this.safeSend(viewer, { type: "spectator-ended" });
          try { viewer.close(1000, "Stream ended"); } catch {}
        }
      } else {
        this.notifySpectatorHost({ type: "spectator-viewer-left", viewerId });
      }
      try { socket.close(1000, "Left spectator room"); } catch {}
      return;
    }

    if (!["offer", "answer", "ice"].includes(data.type)) return;

    const relay = { type: data.type, from: role, viewerId: role === "viewer" ? viewerId : data.to };
    if (data.type === "offer" || data.type === "answer") {
      if (!data.description || typeof data.description.sdp !== "string") return;
      relay.description = data.description;
    } else {
      relay.candidate = data.candidate ?? null;
    }

    if (role === "host") {
      const targetId = typeof data.to === "string" ? data.to : "";
      if (!targetId) return;
      const viewer = this.state.getWebSockets("spectator-viewer")
        .find((ws) => ws.deserializeAttachment()?.viewerId === targetId);
      if (!viewer) {
        this.safeSend(socket, { type: "error", error: "Spectator disconnected during setup" });
        return;
      }
      this.safeSend(viewer, relay);
    } else {
      this.notifySpectatorHost(relay);
    }
    this.touchRoom();
  }

  notifySpectatorHost(data) {
    for (const host of this.state.getWebSockets("spectator-host")) {
      this.safeSend(host, data);
    }
  }

  notifyPeer(fromRole, message) {
    const targetRole = fromRole === "host" ? "join" : "host";
    for (const peer of this.state.getWebSockets(targetRole)) this.safeSend(peer, message);
  }

  webSocketClose(socket, code, reason) {
    const attachment = socket.deserializeAttachment() || {};
    if (attachment.mode === "spectator") {
      if (attachment.role === "host") {
        for (const viewer of this.state.getWebSockets("spectator-viewer")) {
          this.safeSend(viewer, { type: "spectator-ended" });
          try { viewer.close(1000, "Stream ended"); } catch {}
        }
      } else {
        this.notifySpectatorHost({
          type: "spectator-viewer-left",
          viewerId: attachment.viewerId
        });
        this.notifySpectatorHost({
          type: "spectator-count",
          viewerCount: Math.max(0, this.state.getWebSockets("spectator-viewer").length - 1)
        });
      }
      try { socket.close(code === 1005 || code === 1006 ? 1000 : code, reason || "closed"); } catch {}
      return;
    }

    const role = attachment.role;
    if (role) this.notifyPeer(role, { type: "peer-left" });
    try { socket.close(code === 1005 || code === 1006 ? 1000 : code, reason || "closed"); } catch {}
  }

  webSocketError(socket) {
    this.webSocketClose(socket, 1006, "socket error");
  }

  async alarm() {
    for (const socket of this.state.getWebSockets()) {
      try { socket.close(4000, "Room expired"); } catch {}
    }
    await this.state.storage.deleteAll();
  }

  async touchRoom() {
    await this.state.storage.setAlarm(Date.now() + ROOM_IDLE_MS);
  }

  safeSend(socket, data) {
    try { socket.send(JSON.stringify(data)); } catch {}
  }
}

export { Room, worker_default as default };
