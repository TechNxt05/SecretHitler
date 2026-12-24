"use client";

import { ActionPanel } from "@/components/room/ActionPanel";
import { choiceFor } from "@/lib/targets";
import type { ChatMessage, GameAction, PrivatePlayerState, PublicGameState } from "@secret-hitler/shared-types";
import { Eye, PanelRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Announcer } from "./Announcer";
import { PolicyTrack } from "./PolicyTrack";
import { RoleCard, RoleReveal } from "./RoleReveal";
import { SidePanel } from "./SidePanel";
import { useTable } from "./useTable";

const NONE: string[] = [];
const WIDE = "(min-width: 1024px)";

/** The table during a match. The room and the practice game both use it. */
export function GameTable({
  pub,
  priv,
  now,
  onAction,
  chat,
  left,
  notice,
}: {
  pub: PublicGameState;
  priv: PrivatePlayerState;
  now: number;
  onAction: (action: GameAction) => void;
  chat?: { messages: ChatMessage[]; onSend: (text: string) => boolean };
  /** Top left of the header. */
  left: ReactNode;
  /** Warnings and tips under the header. */
  notice?: ReactNode;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [wide, setWide] = useState(false);
  const [side, setSide] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [read, setRead] = useState(chat?.messages.length ?? 0);
  const total = chat?.messages.length ?? 0;
  useEffect(() => {
    if (side) setRead(total);
  }, [side, total]);
  const unread = side ? 0 : Math.max(0, total - read);

  useEffect(() => {
    const q = matchMedia(WIDE);
    const update = () => {
      setWide(q.matches);
      setSide(q.matches);
    };
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);

  // The choice is a new object on every state change; only its ids matter here.
  const ids = choiceFor(pub, priv)?.ids.join() ?? "";
  const selectable = useMemo(() => (ids ? ids.split(",") : NONE), [ids]);
  useEffect(() => setPicked(null), [pub.phase, pub.roundNumber]);
  const onSelect = useCallback((id: string) => setPicked((now) => (now === id ? null : id)), []);

  const foot = useRef<HTMLDivElement>(null);
  const [bottom, setBottom] = useState(0);
  const revealing = pub.phase === "IDENTITY_REVEAL";
  useEffect(() => {
    if (!foot.current) return setBottom(0);
    const watch = new ResizeObserver(([e]) => setBottom(Math.round((e?.contentRect.height ?? 0) / 20) * 20));
    watch.observe(foot.current);
    return () => watch.disconnect();
  }, [revealing]);
  const right = side && wide ? 360 : 0;
  const inset = useMemo(() => ({ top: 104, right, bottom: Math.min(bottom, 340) }), [bottom, right]);
  useTable({ pub, selfId: priv.playerId, selectable, selectedId: picked, onSelect, inset });

  return (
    <div className="over-stage fixed inset-0 z-10 flex flex-col">
      <header className="touch flex items-center gap-2 bg-midnight/80 px-2 py-1.5 sm:px-4">
        {left}
        <span className="ml-auto whitespace-nowrap max-sm:hidden">Round {pub.roundNumber}</span>
        {priv.role && !revealing && pub.phase !== "GAME_OVER" && (
          <button type="button" onClick={() => setRoleOpen(true)} className="btn btn-line min-h-11 px-3 max-sm:ml-auto">
            <Eye className="h-5 w-5" /> My role
          </button>
        )}
        <button type="button" onClick={() => setSide((v) => !v)} aria-expanded={side} className={`btn btn-line relative min-h-11 px-3 ${revealing || pub.phase === "GAME_OVER" ? "max-sm:ml-auto" : ""}`}>
          <PanelRight className="h-5 w-5" />
          <span className="max-sm:sr-only">{chat ? "Talk" : "Details"}</span>
          {unread > 0 && (
            <span className="rounded-full bg-fascist-deep px-1.5 text-[15px] leading-5" aria-label={`${unread} new messages`}>
              {unread}
            </span>
          )}
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col" style={{ marginRight: right }}>
        <div className="flex flex-col items-center gap-2 px-2 pt-2">
          <PolicyTrack pub={pub} />
          {notice && <div className="touch w-full max-w-xl space-y-2">{notice}</div>}
        </div>
        <div className="pointer-events-none relative z-10 order-1 mt-auto pb-2">{!revealing && <Announcer pub={pub} />}</div>
        {revealing ? (
          <div className="grid min-h-0 flex-1 place-items-center">
            <RoleReveal priv={priv} playerCount={pub.players.length} onAcknowledge={() => onAction({ type: "ACKNOWLEDGE_IDENTITY" })} />
          </div>
        ) : (
          <div ref={foot} className="touch order-2 mx-auto w-full max-w-xl px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <ActionPanel pub={pub} priv={priv} now={now} targetId={picked} onTarget={setPicked} onAction={onAction} />
          </div>
        )}
      </div>

      {side && (
        <div className="fixed inset-x-0 bottom-0 top-[4rem] z-20 lg:left-auto lg:right-2 lg:bottom-2 lg:w-[348px]">
          <SidePanel pub={pub} selfId={priv.playerId} chat={chat} onClose={() => setSide(false)} />
        </div>
      )}
      {roleOpen && <RoleDialog priv={priv} playerCount={pub.players.length} onClose={() => setRoleOpen(false)} />}
    </div>
  );
}

function RoleDialog({ priv, playerCount, onClose }: { priv: PrivatePlayerState; playerCount: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()} className="touch w-[min(21rem,calc(100vw-2rem))] bg-transparent p-0 text-ivory backdrop:bg-midnight/80">
      <div className="h-[min(30rem,calc(100dvh-8rem))]">
        <RoleCard priv={priv} playerCount={playerCount} />
      </div>
      <button type="button" onClick={() => ref.current?.close()} className="btn btn-gold mt-3 w-full">
        Hide it again
      </button>
    </dialog>
  );
}
