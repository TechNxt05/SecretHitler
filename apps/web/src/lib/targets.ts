import type { GameAction, PrivatePlayerState, PublicGameState } from "@secret-hitler/shared-types";

export interface Choice {
  ids: string[];
  /** Completes "… <name>" on the confirm button. */
  verb: string;
  danger?: boolean;
  action: (targetId: string) => GameAction;
}

/** Whom this player may pick right now, if anyone. */
export function choiceFor(pub: PublicGameState, priv: PrivatePlayerState): Choice | null {
  if (pub.currentPresidentId !== priv.playerId) return null;
  if (pub.phase === "ELECTION_NOMINATION")
    return { ids: pub.eligibleChancellorIds, verb: "Nominate", action: (chancellorId) => ({ type: "NOMINATE_CHANCELLOR", chancellorId }) };
  if (pub.phase !== "PRESIDENTIAL_POWER") return null;
  const others = pub.players.filter((p) => p.alive && p.id !== priv.playerId).map((p) => p.id);
  switch (pub.activePower) {
    case "INVESTIGATE_LOYALTY":
      if (priv.investigationResult) return null;
      return { ids: others.filter((id) => !pub.investigatedPlayerIds.includes(id)), verb: "Investigate", action: (targetId) => ({ type: "INVESTIGATE_PLAYER", targetId }) };
    case "SPECIAL_ELECTION":
      return { ids: others, verb: "Hand the presidency to", action: (targetId) => ({ type: "CALL_SPECIAL_ELECTION", targetId }) };
    case "EXECUTION":
      return { ids: others, verb: "Execute", danger: true, action: (targetId) => ({ type: "EXECUTE_PLAYER", targetId }) };
    default:
      return null;
  }
}

export const nameOf = (pub: PublicGameState, id: string | null | undefined, fallback: string) =>
  pub.players.find((p) => p.id === id)?.nickname ?? fallback;
