"use client";

import { useDirectStage, type CastMember, type Mood, type StageState } from "@/components/stage/store";
import { personFor } from "@/lib/people";
import type { PublicGameState } from "@secret-hitler/shared-types";
import { useEffect, useMemo, useRef, useState } from "react";

function moodFor(pub: PublicGameState): Mood {
  if (pub.phase === "GAME_OVER") return pub.winner === "LIBERAL" ? "liberalWin" : "fascistWin";
  if (pub.phase === "ELECTION_VOTING") return "vote";
  if (pub.phase.startsWith("LEGISLATIVE")) return "session";
  if (pub.phase === "PRESIDENTIAL_POWER") return "power";
  return "evening";
}

function talking(pub: PublicGameState, id: string) {
  if (pub.phase === "ELECTION_NOMINATION" || pub.phase === "PRESIDENTIAL_POWER") return id === pub.currentPresidentId;
  if (pub.phase === "ELECTION_VOTING") return id === pub.currentPresidentId || id === pub.chancellorCandidateId;
  return false;
}

/**
 * Sets the 3D table from the public state alone, so a hidden role can never
 * reach the scene.
 */
export function useTable({
  pub,
  selfId,
  selectable,
  selectedId,
  onSelect,
  inset,
}: {
  pub: PublicGameState;
  selfId: string;
  selectable: string[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  inset: StageState["inset"];
}) {
  // A death puts the lights out; the chair is empty when they return.
  const dead = pub.players.filter((p) => !p.alive).map((p) => p.id).join();
  const [gone, setGone] = useState(dead);
  const [blackout, setBlackout] = useState(0);
  const before = useRef(dead);
  useEffect(() => {
    if (before.current === dead) return;
    const more = dead.length > before.current.length;
    before.current = dead;
    if (!more) return setGone(dead);
    setBlackout((n) => n + 1);
    const timer = setTimeout(() => setGone(dead), 800);
    return () => clearTimeout(timer);
  }, [dead]);

  // The counted ballots stay on the table for a while.
  const result = pub.lastElectionResult;
  const count = result ? `${pub.gameId}-${result.roundNumber}-${result.presidentId}-${result.chancellorId}` : "";
  const [counted, setCounted] = useState("");
  const seen = useRef(count);
  useEffect(() => {
    if (seen.current === count) return;
    seen.current = count;
    if (!count) return;
    setCounted(count);
    const timer = setTimeout(() => setCounted(""), 9000);
    return () => clearTimeout(timer);
  }, [count]);

  const patch = useMemo<Partial<StageState>>(() => {
    const lobby = pub.phase === "WAITING_LOBBY";
    const cast = pub.players.map((p): CastMember => {
      const vote = pub.phase === "ELECTION_VOTING" ? (p.hasVoted ? "cast" : undefined) : counted && counted === count ? result?.votes[p.id] : undefined;
      return {
        id: p.id,
        name: p.nickname,
        model: personFor(p.seatIndex),
        pose: gone.split(",").includes(p.id) ? "gone" : talking(pub, p.id) ? "talk" : "idle",
        office: lobby || pub.phase === "GAME_OVER" ? undefined : p.id === pub.currentPresidentId ? "President" : p.id === pub.chancellorCandidateId ? "Chancellor" : undefined,
        status: !p.connected ? "Away" : lobby ? (p.isHost ? "Host" : p.isReady ? "Ready" : "Not ready") : pub.phase === "ELECTION_VOTING" && p.hasVoted ? "Voted" : undefined,
        away: !p.connected,
        ballot: vote,
      };
    });
    return {
      place: "chamber",
      view: "table",
      mood: moodFor(pub),
      cast,
      table: lobby ? null : { playerCount: pub.players.length, liberal: pub.liberalPolicies, fascist: pub.fascistPolicies, tracker: pub.electionTracker, draw: pub.drawPileCount, discard: pub.discardPileCount },
      selfId,
      selectable,
      selectedId,
      onSelect,
      blackout,
      inset,
    };
  }, [blackout, count, counted, gone, inset, onSelect, pub, result, selectable, selectedId, selfId]);
  useDirectStage(patch);
}
