"use client";

import type { ChatMessage, PublicGameEvent } from "@secret-hitler/shared-types";
import { Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function Chat({ messages, onSend }: { messages: ChatMessage[]; onSend: (text: string) => boolean }) {
  const [draft, setDraft] = useState("");
  // Follow new messages, unless the reader has scrolled up to older ones.
  const listRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);
  useEffect(() => {
    const list = listRef.current;
    if (list && pinnedRef.current) list.scrollTop = list.scrollHeight;
  }, [messages]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={listRef}
        role="log"
        onScroll={(e) => {
          const el = e.currentTarget;
          pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3 leading-snug"
      >
        {messages.length === 0 && <p className="text-ivory/75">Nothing said yet. Accuse someone.</p>}
        {messages.map((m) => (
          <p key={m.id} className="break-words">
            <strong className="text-gold">{m.nickname}</strong> {m.text}
          </p>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim() && onSend(draft)) setDraft("");
        }}
        className="flex gap-2 border-t border-ivory/15 p-3"
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={500} aria-label="Message" placeholder="Say something" className="field min-w-0 flex-1" />
        <button type="submit" aria-label="Send message" className="btn btn-gold px-3.5">
          <Send className="h-5 w-5" />
        </button>
      </form>
    </div>
  );
}

export function Record({ events }: { events: PublicGameEvent[] }) {
  if (events.length === 0) return <p className="px-4 py-3 text-ivory/75">Nothing has happened yet.</p>;
  return (
    <ol className="space-y-2 px-4 py-3 leading-snug">
      {[...events].reverse().map((e) => (
        <li key={e.id} className="flex gap-3">
          <span className="shrink-0 text-gold">Round {e.roundNumber}</span>
          <span className={e.policy === "LIBERAL" ? "text-liberal" : e.policy === "FASCIST" ? "text-fascist" : ""}>{e.summary}</span>
        </li>
      ))}
    </ol>
  );
}
