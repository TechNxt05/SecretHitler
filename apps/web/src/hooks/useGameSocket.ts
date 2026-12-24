"use client";

import { getRealtimeWsUrl, type StoredPlayerSession } from "@/lib/realtimeClient";
import {
  WS_CLOSE_INVALID_SESSION,
  WS_CLOSE_REMOVED,
  WS_CLOSE_ROOM_NOT_FOUND,
  WS_PING,
  type ChatMessage,
  type GameAction,
  type PrivatePlayerState,
  type PublicGameState,
} from "@secret-hitler/shared-types";
import { useCallback, useEffect, useRef, useState } from "react";

export type SocketStatus = "connecting" | "connected" | "reconnecting" | "disconnected";

const PING_INTERVAL_MS = 25_000;
const PONG_TIMEOUT_MS = 10_000;

/** Close codes that mean this session is over; reconnecting would never succeed. */
const TERMINAL_CLOSE_REASONS: Record<number, string> = {
  [WS_CLOSE_INVALID_SESSION]: "Your previous session is no longer valid. Join again to continue.",
  [WS_CLOSE_REMOVED]: "You are no longer in this room.",
  [WS_CLOSE_ROOM_NOT_FOUND]: "This room does not exist or has expired.",
};

export function useGameSocket(roomCode: string,
  session: StoredPlayerSession | null,
  onSessionEnded: (reason: string) => void,
) {
  const [publicState, setPublicState] = useState<PublicGameState | null>(null);
  const [privateState, setPrivateState] = useState<PrivatePlayerState | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<SocketStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);

  /** Server clock minus local clock, so countdowns agree across devices. */
  const [clockOffset, setClockOffset] = useState(0);
  const onSessionEndedRef = useRef(onSessionEnded);
  useEffect(() => {
    onSessionEndedRef.current = onSessionEnded;
  });

  const wsRef = useRef<WebSocket | null>(null);
  const versionRef = useRef<number>(0);

  useEffect(() => {
    if (!session) return;

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let pongTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    function connect() {
      if (cancelled || !session) return;
      setStatus(attempt === 0 ? "connecting" : "reconnecting");

      const ws = new WebSocket(getRealtimeWsUrl(roomCode, session.sessionToken));
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setStatus("connected");
        setError(null);
        pingTimer = setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          ws.send(WS_PING);
          // A dead mobile connection can look open for minutes; no reply means reconnect.
          if (pongTimer) clearTimeout(pongTimer);
          pongTimer = setTimeout(() => {
            handleClose();
            ws.close();
          }, PONG_TIMEOUT_MS);
        }, PING_INTERVAL_MS);
      };

      ws.onmessage = (event) => {
        if (cancelled || wsRef.current !== ws) return;
        if (pongTimer) clearTimeout(pongTimer);
        try {
          const msg = JSON.parse(event.data as string);
          if (msg.type === "STATE_SYNC") {
            setPublicState(msg.publicState);
            setPrivateState(msg.privateState);
            setChatHistory(msg.chatHistory ?? []);
            setClockOffset(msg.serverTime - Date.now());
            versionRef.current = msg.publicState.stateVersion;
          } else if (msg.type === "CHAT_MESSAGE") {
            setChatHistory((prev) => [...prev.slice(-99), msg.message]);
          } else if (msg.type === "ACTION_ERROR") {
            setError(msg.message ?? "Action rejected.");
          }
        } catch {
          // Ignore malformed frame
        }
      };

      let closed = false;
      function handleClose(code?: number) {
        if (closed) return;
        closed = true;
        if (pingTimer) clearInterval(pingTimer);
        if (pongTimer) clearTimeout(pongTimer);
        if (cancelled) return;
        const reason = code === undefined ? undefined : TERMINAL_CLOSE_REASONS[code];
        if (reason) {
          setStatus("disconnected");
          setPublicState(null);
          setPrivateState(null);
          setChatHistory([]);
          onSessionEndedRef.current(reason);
          return;
        }
        setStatus("reconnecting");
        attempt++;
        const delay = Math.min(1000 * 2 ** Math.min(attempt, 4), 10000);
        reconnectTimer = setTimeout(connect, delay);
      }
      ws.onclose = (event) => handleClose(event.code);
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (pongTimer) clearTimeout(pongTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [roomCode, session]);

  const sendAction = useCallback((action: GameAction) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError("Not connected to room server.");
      return;
    }
    setError(null);
    ws.send(
      JSON.stringify({
        kind: "ACTION",
        actionId: crypto.randomUUID(),
        expectedVersion: versionRef.current,
        action,
      }),
    );
  }, []);

  /** Returns false when the message could not be sent, so the caller can keep the draft. */
  const sendChat = useCallback((text: string): boolean => {
    const ws = wsRef.current;
    if (!text.trim()) return false;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError("Not connected to room server.");
      return false;
    }
    ws.send(
      JSON.stringify({
        kind: "CHAT",
        messageId: crypto.randomUUID(),
        text: text.trim(),
      }),
    );
    return true;
  }, []);

  return {
    publicState,
    privateState,
    chatHistory,
    status,
    clockOffset,
    error,
    clearError: () => setError(null),
    sendAction,
    sendChat,
  };
}
