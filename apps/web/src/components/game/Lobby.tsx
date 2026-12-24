"use client";

import { Chat } from "@/components/room/ChatAndHistory";
import { personFor } from "@/lib/people";
import type { ChatMessage, GameAction, PublicGameState } from "@secret-hitler/shared-types";
import { X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTable } from "./useTable";

const NONE: string[] = [];
const ignore = () => {};

/** Players take their chairs as they arrive. */
export function Lobby({
  pub,
  selfId,
  invite,
  notice,
  chat,
  onAction,
  onLeave,
}: {
  pub: PublicGameState;
  selfId: string;
  invite: ReactNode;
  notice: ReactNode;
  chat: { messages: ChatMessage[]; onSend: (text: string) => boolean };
  onAction: (action: GameAction) => void;
  onLeave: () => void;
}) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const q = matchMedia("(min-width: 1024px)");
    const update = () => setWide(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  const inset = useMemo(() => ({ top: 56, right: wide ? 420 : 0, bottom: wide ? 0 : Math.round(innerHeight * 0.52) }), [wide]);
  useTable({ pub, selfId, selectable: NONE, selectedId: null, onSelect: ignore, inset });

  const me = pub.players.find((p) => p.id === selfId);
  const { maxPlayers, discussionTimerSeconds } = pub.settings;
  const missing = Math.max(0, 5 - pub.players.length);
  const notReady = pub.players.filter((p) => !p.isReady || !p.connected).length;
  const canStart = missing === 0 && notReady === 0;

  return (
    <div className="relative z-10 lg:fixed lg:inset-0">
      <div className="flex items-center gap-2 bg-midnight/80 px-2 py-1.5 sm:px-4">
        {invite}
        <button type="button" onClick={onLeave} className="btn ml-auto min-h-11 px-3 hover:text-gold">
          Leave
        </button>
      </div>
      <div className="mx-auto max-w-xl space-y-2 px-3 pt-2 lg:absolute lg:left-3 lg:mx-0">{notice}</div>
      <main className="mt-[34vh] flex flex-col gap-3 px-2 pb-3 lg:absolute lg:bottom-2 lg:right-2 lg:top-[4rem] lg:mt-0 lg:w-[408px] lg:overflow-y-auto lg:p-0">
        <section className="panel-surface shrink-0 p-4 sm:p-5">
          <h1 className="font-display text-5xl uppercase leading-none">{missing > 0 ? "Waiting for players" : "The table is set"}</h1>
          <p className="mt-2 leading-snug text-ivory/85">
            {missing > 0
              ? `You need ${missing} more. Send your friends the link, or the code ${pub.roomCode}.`
              : notReady > 0
                ? `${notReady} still ${notReady === 1 ? "needs" : "need"} to be ready.`
                : me?.isHost
                  ? "Everyone is ready."
                  : "Everyone is ready. The host can start."}
          </p>
          <ul className="mt-3 lg:max-h-[max(11rem,calc(100dvh-35rem))] lg:overflow-y-auto divide-y divide-ivory/10 border-y border-ivory/10">
            {pub.players.map((p) => (
              <li key={p.id} className="flex min-h-12 items-center gap-3 py-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/art/person-${personFor(p.seatIndex)}.webp`} alt="" className="h-9 w-9 rounded-full bg-slatePanel object-cover" />
                <span className="min-w-0 flex-1 truncate font-semibold">{p.nickname}</span>
                <span className={!p.connected ? "text-warning" : p.isReady ? "text-success" : "text-ivory/75"}>{!p.connected ? "Away" : p.isHost ? "Host" : p.isReady ? "Ready" : "Not ready"}</span>
                {me?.isHost && p.id !== selfId && (
                  <button type="button" onClick={() => onAction({ type: "KICK_PLAYER", targetId: p.id })} aria-label={`Remove ${p.nickname}`} className="-mr-2 grid h-11 w-11 place-items-center hover:text-fascist">
                    <X className="h-5 w-5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {me?.isHost ? (
            <>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label>
                  <span className="label">Seats</span>
                  <select value={maxPlayers} onChange={(e) => onAction({ type: "UPDATE_SETTINGS", settings: { maxPlayers: Number(e.target.value) } })} className="field">
                    {[5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n} disabled={n < pub.players.length}>
                        {n} players
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="label">Time to talk</span>
                  <select value={discussionTimerSeconds} onChange={(e) => onAction({ type: "UPDATE_SETTINGS", settings: { discussionTimerSeconds: Number(e.target.value) as 0 | 30 | 60 | 90 } })} className="field">
                    <option value={0}>No limit</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>60 seconds</option>
                    <option value={90}>90 seconds</option>
                  </select>
                </label>
              </div>
              <button type="button" disabled={!canStart} onClick={() => onAction({ type: "START_GAME" })} className="btn btn-gold mt-3 w-full text-lg">
                Deal the roles
              </button>
            </>
          ) : (
            me && (
              <button type="button" onClick={() => onAction({ type: "TOGGLE_READY", ready: !me.isReady })} className={`btn mt-3 w-full text-lg ${me.isReady ? "btn-line" : "btn-gold"}`}>
                {me.isReady ? "Wait, I am not ready" : "I am ready"}
              </button>
            )
          )}
        </section>
        <section className="panel-surface flex h-72 shrink-0 flex-col lg:h-auto lg:min-h-[13rem] lg:flex-1" aria-label="Talk">
          <Chat {...chat} />
        </section>
      </main>
    </div>
  );
}
