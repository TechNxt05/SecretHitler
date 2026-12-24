"use client";

import { GameTable } from "@/components/game/GameTable";
import { Lobby } from "@/components/game/Lobby";
import { useDirectStage } from "@/components/stage/store";
import { useGameSocket } from "@/hooks/useGameSocket";
import {
  apiJoinRoom,
  clearSession,
  getSavedSession,
  saveSession,
  type StoredPlayerSession,
} from "@/lib/realtimeClient";
import { Check, Copy, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const DOORWAY = { place: "chamber", view: "vista", mood: "evening" } as const;

/** The empty chamber, behind the join form and while connecting. */
function Doorway({ children }: { children: React.ReactNode }) {
  useDirectStage(DOORWAY);
  return <main className="relative z-10 grid min-h-dvh place-items-center px-4 py-8">{children}</main>;
}

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const roomCode = (params.code ?? "").toUpperCase();

  const [session, setSession] = useState<StoredPlayerSession | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [joinNickname, setJoinNickname] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [copied, setCopied] = useState(false);
  const [localNow, setLocalNow] = useState(() => Date.now());
  const router = useRouter();
  const leavingRef = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setLocalNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleSessionEnded = useCallback(
    (reason: string) => {
      clearSession(roomCode);
      setSession(null);
      if (leavingRef.current) {
        router.push("/");
      } else {
        setJoinError(reason);
      }
    },
    [roomCode, router],
  );

  useEffect(() => {
    setSession(getSavedSession(roomCode));
    setHydrated(true);
  }, [roomCode]);

  const { publicState, privateState, chatHistory, status, clockOffset, error, clearError, sendAction, sendChat } =
    useGameSocket(roomCode, session, handleSessionEnded);
  const serverNow = localNow + clockOffset;

  async function handleJoinViaLink(e: React.FormEvent) {
    e.preventDefault();
    if (!joinNickname.trim()) return;
    setJoining(true);
    setJoinError(null);
    try {
      const res = await apiJoinRoom(roomCode, joinNickname.trim());
      const nextSession: StoredPlayerSession = {
        playerId: res.playerId,
        sessionToken: res.sessionToken,
        nickname: joinNickname.trim(),
      };
      saveSession(roomCode, nextSession);
      setSession(nextSession);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Could not join room.");
    } finally {
      setJoining(false);
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      window.prompt("Copy this invite link:", window.location.href);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (!hydrated) return <Doorway>{null}</Doorway>;

  // Someone opened an invite link
  if (!session) {
    return (
      <Doorway>
        <form onSubmit={handleJoinViaLink} className="panel-surface w-full max-w-md p-5 sm:p-6">
          <h1 className="font-display text-5xl uppercase leading-none">Take a seat</h1>
          <p className="mt-2 leading-snug text-ivory/85">
            You are joining room <strong className="whitespace-nowrap text-ivory">{roomCode}</strong>.
          </p>
          {joinError && (
            <p role="alert" className="mt-4 border-l-4 border-fascist bg-fascist-deep/40 px-3 py-2">
              {joinError}
            </p>
          )}
          <label className="mt-5 block">
            <span className="label">Your name at the table</span>
            <input required autoFocus maxLength={24} value={joinNickname} onChange={(e) => setJoinNickname(e.target.value)} autoComplete="nickname" className="field" />
          </label>
          <button type="submit" disabled={joining} className="btn btn-gold mt-4 w-full text-lg">
            {joining ? "Opening the doors" : "Join the room"}
          </button>
          <Link href="/" className="btn mt-1 w-full">
            Back to the start
          </Link>
        </form>
      </Doorway>
    );
  }

  if (!publicState || !privateState) {
    return (
      <Doorway>
        <p role="status" className="panel-surface px-6 py-4 text-lg">
          {status === "reconnecting" ? "The connection dropped. Trying again." : `Entering room ${roomCode}`}
        </p>
      </Doorway>
    );
  }

  const me = publicState.players.find((p) => p.id === privateState.playerId);
  const inLobby = publicState.phase === "WAITING_LOBBY";
  const offlinePlayers = inLobby || publicState.phase === "GAME_OVER" ? [] : publicState.players.filter((p) => p.alive && !p.connected && p.id !== me?.id);
  const graceMs = publicState.settings.reconnectGraceSeconds * 1000;
  const waitSeconds = Math.max(0, Math.ceil(Math.min(...offlinePlayers.map((p) => (p.disconnectedAt ?? serverNow) + graceMs - serverNow)) / 1000));

  const invite = (
    <button type="button" onClick={copyInvite} className="btn btn-line min-h-11 px-3" aria-label={`Copy the invite link for room ${publicState.roomCode}`}>
      {copied ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
      {copied ? "Link copied" : publicState.roomCode}
    </button>
  );
  const notice = (
    <>
      {status !== "connected" && (
        <p role="status" className="border-l-4 border-warning bg-midnight/95 px-3 py-2">
          The connection dropped. Trying again.
        </p>
      )}
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 border-l-4 border-fascist bg-midnight/95 pl-3">
          <span className="py-2">{error}</span>
          <button type="button" onClick={clearError} aria-label="Dismiss error" className="grid h-11 w-11 shrink-0 place-items-center">
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
      {offlinePlayers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-l-4 border-warning bg-midnight/95 px-3 py-2 leading-snug">
          <span className="min-w-0 flex-1">
            {offlinePlayers.map((p) => p.nickname).join(", ")} went offline and can come back in the same browser.
            {me?.isHost && waitSeconds > 0 && ` You can end the match in ${waitSeconds} seconds.`}
          </span>
          {me?.isHost && waitSeconds === 0 && (
            <button
              type="button"
              className="btn btn-line"
              onClick={() => {
                if (window.confirm("End this match for everyone and go back to the lobby?")) sendAction({ type: "ABORT_GAME" });
              }}
            >
              End the match
            </button>
          )}
        </div>
      )}
    </>
  );
  const chat = { messages: chatHistory, onSend: sendChat };

  return inLobby ? (
    <Lobby
      pub={publicState}
      selfId={privateState.playerId}
      invite={invite}
      notice={notice}
      chat={chat}
      onAction={sendAction}
      onLeave={() => {
        leavingRef.current = true;
        sendAction({ type: "LEAVE_ROOM" });
      }}
    />
  ) : (
    <GameTable pub={publicState} priv={privateState} now={serverNow} onAction={sendAction} chat={chat} left={invite} notice={notice} />
  );
}
