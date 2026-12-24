"use client";

import { Chat, Record as GameRecord } from "@/components/room/ChatAndHistory";
import { PlayerTable } from "@/components/room/PlayerTable";
import { PolicyBoards } from "@/components/room/PolicyBoards";
import type { ChatMessage, PublicGameState } from "@secret-hitler/shared-types";
import { X } from "lucide-react";
import { useState } from "react";

export type Tab = "players" | "boards" | "talk" | "record";
const LABEL: Record<Tab, string> = { players: "Players", boards: "Boards", talk: "Talk", record: "Record" };

export function SidePanel({
  pub,
  selfId,
  chat,
  onClose,
}: {
  pub: PublicGameState;
  selfId: string;
  chat?: { messages: ChatMessage[]; onSend: (text: string) => boolean };
  onClose: () => void;
}) {
  const tabs = (["players", "boards", "talk", "record"] as Tab[]).filter((t) => t !== "talk" || chat);
  const [tab, setTab] = useState<Tab>(chat ? "talk" : "players");
  return (
    <aside className="panel-surface touch flex h-full flex-col" aria-label="Players and talk">
      <div className="flex items-stretch border-b border-ivory/15" role="tablist">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-12 flex-1 px-1 font-semibold ${tab === t ? "text-gold shadow-[inset_0_-2px_0_#d3a95f]" : "text-ivory/80 hover:text-ivory"}`}>
            {LABEL[t]}
          </button>
        ))}
        <button type="button" onClick={onClose} aria-label="Close panel" className="grid w-11 place-items-center text-ivory/80 hover:text-ivory">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">
        {tab === "players" && <PlayerTable state={pub} myPlayerId={selfId} />}
        {tab === "boards" && <PolicyBoards state={pub} />}
        {tab === "talk" && chat && <Chat {...chat} />}
        {tab === "record" && <GameRecord events={pub.events} />}
      </div>
    </aside>
  );
}
