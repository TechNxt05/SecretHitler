import { GameRoomDO, type Env } from "./GameRoomDO.js";

export { GameRoomDO };

function generateRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  const code = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return `SH-${code}`;
}

const ROOM_CODE = /^SH-[A-HJ-NP-Z2-9]{5}$/;

/** Uppercases and validates a code so junk URLs never spin up a Durable Object. */
function parseRoomCode(raw: string): string | null {
  const code = raw.toUpperCase();
  return ROOM_CODE.test(code) ? code : null;
}

/** ALLOWED_ORIGIN is "*" or a comma-separated list; trailing slashes are tolerated. */
function resolveOrigin(request: Request, env: Env): string {
  const allowed = (env.ALLOWED_ORIGIN || "*").split(",").map((o) => o.trim().replace(/\/+$/, ""));
  if (allowed.includes("*")) return "*";
  const origin = request.headers.get("Origin");
  return origin && allowed.includes(origin) ? origin : allowed[0]!;
}

function roomNotFound(origin: string): Response {
  return withCors(
    Response.json({ error: "ROOM_NOT_FOUND", message: "Room does not exist." }, { status: 404 }),
    origin,
  );
}

function withCors(response: Response, origin: string): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = resolveOrigin(request, env);
    try {
      return await handleRequest(request, env, origin);
    } catch (err) {
      console.error("Unhandled request error:", err);
      return withCors(
        Response.json(
          { error: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
          { status: 500 },
        ),
        origin,
      );
    }
  },
};

async function handleRequest(request: Request, env: Env, origin: string): Promise<Response> {
  if (request.method === "OPTIONS") {
    return withCors(new Response(null, { status: 204 }), origin);
  }

  const url = new URL(request.url);

  if (url.pathname === "/health") {
    return withCors(Response.json({ ok: true, service: "secret-hitler-realtime" }), origin);
  }

  // POST /api/rooms -> create new room with unique code
  if (request.method === "POST" && url.pathname === "/api/rooms") {
    const body = (await request.json().catch(() => null)) as {
      nickname?: string;
      settings?: Record<string, unknown>;
    } | null;
    if (!body?.nickname) {
      return withCors(
        Response.json(
          { error: "NICKNAME_REQUIRED", message: "Please enter a nickname." },
          { status: 400 },
        ),
        origin,
      );
    }
    // A freshly generated code can already be in use; try a few before giving up.
    for (let attempt = 0; ; attempt++) {
      const roomCode = generateRoomCode();
      const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(roomCode));
      const doRes = await stub.fetch("https://room/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomCode, nickname: body.nickname, settings: body.settings }),
      });
      if (doRes.status !== 409 || attempt >= 4) return withCors(doRes, origin);
    }
  }

  // POST /api/rooms/:code/join
  const joinMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9-]+)\/join$/);
  if (request.method === "POST" && joinMatch?.[1]) {
    const roomCode = parseRoomCode(joinMatch[1]);
    if (!roomCode) return roomNotFound(origin);
    const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(roomCode));
    const doRes = await stub.fetch("https://room/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: request.body,
    });
    return withCors(doRes, origin);
  }

  // GET /api/rooms/:code
  const infoMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9-]+)$/);
  if (request.method === "GET" && infoMatch?.[1]) {
    const roomCode = parseRoomCode(infoMatch[1]);
    if (!roomCode) return roomNotFound(origin);
    const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(roomCode));
    const doRes = await stub.fetch("https://room/info", { method: "GET" });
    return withCors(doRes, origin);
  }

  // GET /ws/:code?token=...
  const wsMatch = url.pathname.match(/^\/ws\/([A-Za-z0-9-]+)$/);
  if (wsMatch?.[1] && request.headers.get("Upgrade") === "websocket") {
    const roomCode = parseRoomCode(wsMatch[1]);
    if (!roomCode) return roomNotFound(origin);
    const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(roomCode));
    return stub.fetch(request);
  }

  return withCors(Response.json({ error: "NOT_FOUND" }, { status: 404 }), origin);
}
