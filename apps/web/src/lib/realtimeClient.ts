import type { PublicGameState, RoomSettings } from "@secret-hitler/shared-types";

export interface StoredPlayerSession {
  playerId: string;
  sessionToken: string;
  nickname: string;
}

export function getRealtimeHttpUrl(): string {
  return (process.env.NEXT_PUBLIC_REALTIME_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
}

export function getRealtimeWsUrl(roomCode: string, token: string): string {
  const httpUrl = getRealtimeHttpUrl();
  const wsBase = httpUrl.replace(/^http:/, "ws:").replace(/^https:/, "wss:");
  return `${wsBase}/ws/${encodeURIComponent(roomCode)}?token=${encodeURIComponent(token)}`;
}

/** Accepts "sh-8k29q", "8K29Q" or stray spaces and returns the canonical "SH-8K29Q". */
export function normalizeRoomCode(input: string): string {
  const code = input.toUpperCase().replace(/\s+/g, "");
  return code.startsWith("SH-") ? code : `SH-${code}`;
}

export function clearSession(roomCode: string): void {
  try {
    window.localStorage.removeItem(`sh_session_${roomCode.toUpperCase()}`);
  } catch {
    // Storage unavailable
  }
}

async function postJson<T>(path: string, body: unknown, fallback: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${getRealtimeHttpUrl()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not reach the game server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw new Error(data?.message ?? data?.error ?? fallback);
  }
  return data as T;
}

export function getSavedSession(roomCode: string): StoredPlayerSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`sh_session_${roomCode.toUpperCase()}`);
    return raw ? (JSON.parse(raw) as StoredPlayerSession) : null;
  } catch {
    return null;
  }
}

export function saveSession(roomCode: string, session: StoredPlayerSession): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`sh_session_${roomCode.toUpperCase()}`, JSON.stringify(session));
  } catch {
    // Storage unavailable: the session still works until this page is closed.
  }
}

export async function apiCreateRoom(
  nickname: string,
  settings: Partial<RoomSettings>,
): Promise<{ playerId: string; sessionToken: string; publicState: PublicGameState }> {
  return postJson("/api/rooms", { nickname, settings }, "Failed to create room.");
}

export async function apiJoinRoom(
  roomCode: string,
  nickname: string,
): Promise<{ playerId: string; sessionToken: string; publicState: PublicGameState }> {
  return postJson(
    `/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/join`,
    { nickname },
    "Failed to join room.",
  );
}
