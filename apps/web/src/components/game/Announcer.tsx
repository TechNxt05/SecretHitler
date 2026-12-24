"use client";

import { PolicyCard } from "@/components/Emblem";
import type { PublicGameEvent, PublicGameState } from "@secret-hitler/shared-types";
import { useEffect, useRef, useState } from "react";

const TITLES: Partial<Record<PublicGameEvent["type"], string>> = {
  ELECTION_PASSED: "Government elected",
  ELECTION_FAILED: "Government rejected",
  CHAOS_POLICY_ENACTED: "The country is in chaos",
  POLICY_ENACTED: "Policy enacted",
  VETO_REQUESTED: "Veto requested",
  VETO_ACCEPTED: "Agenda vetoed",
  VETO_REJECTED: "Veto refused",
  POWER_INVESTIGATE: "Under investigation",
  POWER_SPECIAL_ELECTION: "Special election",
  POWER_POLICY_PEEK: "Policy peek",
  POWER_EXECUTION: "Executed",
};

/** Reads out what just happened, one thing at a time. */
export function Announcer({ pub }: { pub: PublicGameState }) {
  const latest = pub.events.at(-1)?.seq ?? -1;
  const heard = useRef({ game: pub.gameId, seq: latest });
  const [queue, setQueue] = useState<PublicGameEvent[]>([]);
  useEffect(() => {
    if (heard.current.game !== pub.gameId) heard.current = { game: pub.gameId, seq: -1 };
    const from = heard.current.seq;
    heard.current.seq = Math.max(from, latest);
    const fresh = pub.events.filter((e) => e.seq > from && TITLES[e.type]);
    if (fresh.length) setQueue((q) => [...q, ...fresh].slice(-2));
  }, [latest, pub.events, pub.gameId]);

  const event = queue[0];
  useEffect(() => {
    if (!event) return;
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), queue.length > 1 ? 1800 : 3400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- each event gets one full turn
  }, [event]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none flex justify-center px-3">
      {event && (
        <div key={event.id} className="stamp paper flex max-w-md items-center gap-4 rounded-sm px-5 py-3">
          {event.policy && <PolicyCard policy={event.policy} className="w-16 shrink-0 text-[10px] [&_span]:text-[13px]" />}
          <div>
            <p className="font-display text-3xl uppercase leading-none">{TITLES[event.type]}</p>
            <p className="mt-1 leading-snug">{event.summary.replace(/LIBERAL/g, "Liberal").replace(/FASCIST/g, "Fascist").replace("Policy ", "policy ")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
