"use client";

import { GameTable } from "@/components/game/GameTable";
import { useDirectStage } from "@/components/stage/store";
import {
  addPlayerToRoom,
  applyGameAction,
  createInitialRoomState,
  toPrivateState,
  toPublicState,
  type ServerGameState,
} from "@secret-hitler/game-engine";
import type { GameAction, PublicGameState } from "@secret-hitler/shared-types";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";


function createTutorialState(): ServerGameState {
  let state = createInitialRoomState("TUTORIAL", "you", "You", { maxPlayers: 5 });
  const bots = [
    ["b1", "Elena"],
    ["b2", "Marcus"],
    ["b3", "Clara"],
    ["b4", "Viktor"],
  ] as const;
  for (const [id, name] of bots) {
    const joined = addPlayerToRoom(state, id, name);
    if (joined.ok) state = joined.state;
    const ready = applyGameAction(state, id, { type: "TOGGLE_READY", ready: true });
    if (ready.ok) state = ready.state;
  }
  const started = applyGameAction(state, "you", { type: "START_GAME" });
  if (started.ok) state = started.state;
  for (const [id] of bots) {
    const ack = applyGameAction(state, id, { type: "ACKNOWLEDGE_IDENTITY" });
    if (ack.ok) state = ack.state;
  }
  // Ensure "You" start as President for the guided walkthrough
  return {
    ...state,
    currentPresidentIndex: 0,
  };
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

/** Plays one step for whichever bot must act, or returns null when it is the learner's turn. */
function stepBots(state: ServerGameState): ServerGameState | null {
  const p = toPublicState(state);
  const presId = p.currentPresidentId!;
  const chancId = state.chancellorCandidateId;
  const act = (id: string, action: Parameters<typeof applyGameAction>[2]) => {
    if (id === "you") return null;
    const res = applyGameAction(state, id, action);
    return res.ok ? res.state : null;
  };
  // Bots never investigate or execute the learner, so the walkthrough always continues.
  const targets = p.players
    .filter(
      (t) =>
        t.alive && t.id !== presId && t.id !== "you" && !p.investigatedPlayerIds.includes(t.id),
    )
    .map((t) => t.id);

  switch (state.phase) {
    case "ELECTION_NOMINATION":
      return act(presId, {
        type: "NOMINATE_CHANCELLOR",
        chancellorId: pickRandom(p.eligibleChancellorIds),
      });
    case "ELECTION_VOTING": {
      if (state.votes["you"] === undefined) return null;
      const voter = state.players.find((plr) => plr.alive && state.votes[plr.id] === undefined);
      return voter ? act(voter.id, { type: "SUBMIT_VOTE", vote: "JA" }) : null;
    }
    case "LEGISLATIVE_PRESIDENT":
      return act(presId, { type: "PRESIDENT_DISCARD_POLICY", discardIndex: 0 });
    case "LEGISLATIVE_CHANCELLOR":
      return act(chancId!, { type: "CHANCELLOR_ENACT_POLICY", enactIndex: 0 });
    case "LEGISLATIVE_VETO_VOTE":
      return act(presId, { type: "PRESIDENT_RESPOND_VETO", accept: false });
    case "PRESIDENTIAL_POWER":
      return state.activePower === "POLICY_PEEK"
        ? act(presId, { type: "ACKNOWLEDGE_POLICY_PEEK" })
        : act(presId, { type: "EXECUTE_PLAYER", targetId: pickRandom(targets) });
    default:
      return null;
  }
}

/** What to notice at each step, from the learner's side of the table. */
function tipFor(pub: PublicGameState): string | null {
  const president = pub.currentPresidentId === "you";
  switch (pub.phase) {
    case "ELECTION_NOMINATION":
      return president && pub.roundNumber === 1 ? "You are the first President. Click somebody at the table, or use the list below." : null;
    case "ELECTION_VOTING":
      return "More than half must vote Ja. After three rejected governments in a row, the top policy passes by itself.";
    case "LEGISLATIVE_PRESIDENT":
      return president ? "The deck holds 11 Fascist and 6 Liberal policies, so a bad hand is common. That makes lying easy." : null;
    case "LEGISLATIVE_CHANCELLOR":
      return "The others only see the policy you enact, never the one you were forced to throw away.";
    case "PRESIDENTIAL_POWER":
      return "Fascist policies give the President powers. They must be used before the next election.";
    default:
      return null;
  }
}

const CHAMBER = { place: "chamber", view: "vista", mood: "evening" } as const;
function Dealing() {
  useDirectStage(CHAMBER);
  return null;
}

export default function TutorialPage() {
  // Roles are random, so the game is dealt in the browser to match the prerendered page.
  const [state, setState] = useState<ServerGameState | null>(null);
  useEffect(() => setState(createTutorialState()), []);
  return state ? <PracticeGame state={state} setState={setState} /> : <Dealing />;
}

function PracticeGame({ state, setState }: { state: ServerGameState; setState: (state: ServerGameState) => void }) {
  const pub = useMemo(() => toPublicState(state), [state]);
  const priv = useMemo(() => toPrivateState(state, "you"), [state]);
  const tip = tipFor(pub);

  function act(action: GameAction) {
    if (action.type === "PLAY_AGAIN") return setState(createTutorialState());
    const res = applyGameAction(state, "you", action);
    if (!res.ok) return;
    let next = res.state;
    // The others play by themselves, so the learner is only asked for their own decisions
    for (let step = stepBots(next); step; step = stepBots(next)) next = step;
    setState(next);
  }

  return (
    <GameTable
      pub={pub}
      priv={priv}
      now={0}
      onAction={act}
      left={
        <>
          <Link href="/" className="btn btn-line min-h-11 px-3">
            Leave practice
          </Link>
          <button type="button" onClick={() => setState(createTutorialState())} className="btn min-h-11 px-3 max-sm:hidden">
            Start over
          </button>
        </>
      }
      notice={tip && <p className="border-l-4 border-gold bg-midnight/95 px-3 py-2 leading-snug">{tip}</p>}
    />
  );
}
