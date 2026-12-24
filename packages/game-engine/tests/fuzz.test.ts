import { describe, expect, it } from "vitest";
import {
  addPlayerToRoom,
  applyGameAction,
  createInitialRoomState,
  toPrivateState,
  toPublicState,
  type ServerGameState,
} from "../src/index.js";

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function pickRandom<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)]!;
}

// Plain throws instead of expect(): this runs hundreds of thousands of times.
function check(condition: boolean, message: string, state: ServerGameState): void {
  if (!condition) throw new Error(`${message}: ${JSON.stringify(state)}`);
}

function assertInvariants(state: ServerGameState): void {
  const totalCards =
    state.drawPile.length +
    state.discardPile.length +
    state.liberalPolicies +
    state.fascistPolicies +
    (state.drawnPolicies?.length ?? 0) +
    (state.chancellorPolicies?.length ?? 0);

  check(totalCards === 17, `expected 17 cards, found ${totalCards}`, state);
  check(state.electionTracker >= 0 && state.electionTracker <= 2, "tracker out of range", state);

  if (state.phase !== "GAME_OVER") {
    for (const p of toPublicState(state).players) {
      check(
        p.revealedRole === undefined && p.revealedParty === undefined,
        "hidden role leaked",
        state,
      );
    }
  }
}

function simulateSingleGame(playerCount: number, seed: number): void {
  const rng = createSeededRng(seed);
  const ctx = { rng, now: () => 1000 };
  let state = createInitialRoomState("SH-FUZZ", "p1", "P1", { maxPlayers: 10 }, ctx);

  for (let i = 2; i <= playerCount; i++) {
    state = (addPlayerToRoom(state, `p${i}`, `P${i}`) as { ok: true; state: ServerGameState }).state;
    state = (applyGameAction(state, `p${i}`, { type: "TOGGLE_READY", ready: true }, ctx) as {
      ok: true;
      state: ServerGameState;
    }).state;
  }

  state = (applyGameAction(state, "p1", { type: "START_GAME" }, ctx) as {
    ok: true;
    state: ServerGameState;
  }).state;

  for (const p of state.players) {
    state = (applyGameAction(state, p.id, { type: "ACKNOWLEDGE_IDENTITY" }, ctx) as {
      ok: true;
      state: ServerGameState;
    }).state;
  }

  let steps = 0;
  const maxSteps = 500;

  while (state.phase !== "GAME_OVER" && steps < maxSteps) {
    steps++;
    assertInvariants(state);
    const pub = toPublicState(state);
    const presId = pub.currentPresidentId!;

    switch (state.phase) {
      case "ELECTION_NOMINATION": {
        const target = pickRandom(pub.eligibleChancellorIds, rng);
        const res = applyGameAction(state, presId, { type: "NOMINATE_CHANCELLOR", chancellorId: target }, ctx);
        if (!res.ok) throw new Error(res.message);
        state = res.state;
        break;
      }

      case "ELECTION_VOTING": {
        for (const p of state.players) {
          if (!p.alive) continue;
          const vote = rng() < 0.55 ? "JA" : "NEIN";
          const res = applyGameAction(state, p.id, { type: "SUBMIT_VOTE", vote }, ctx);
          if (!res.ok) throw new Error(res.message);
          state = res.state;
        }
        break;
      }

      case "LEGISLATIVE_PRESIDENT": {
        const idx = Math.floor(rng() * 3);
        const res = applyGameAction(state, presId, { type: "PRESIDENT_DISCARD_POLICY", discardIndex: idx }, ctx);
        if (!res.ok) throw new Error(res.message);
        state = res.state;
        break;
      }

      case "LEGISLATIVE_CHANCELLOR": {
        const chancId = state.chancellorCandidateId!;
        if (state.fascistPolicies >= 5 && !state.vetoRejectedThisSession && rng() < 0.3) {
          const res = applyGameAction(state, chancId, { type: "CHANCELLOR_REQUEST_VETO" }, ctx);
          if (!res.ok) throw new Error(res.message);
          state = res.state;
        } else {
          const idx = Math.floor(rng() * 2);
          const res = applyGameAction(state, chancId, { type: "CHANCELLOR_ENACT_POLICY", enactIndex: idx }, ctx);
          if (!res.ok) throw new Error(res.message);
          state = res.state;
        }
        break;
      }

      case "LEGISLATIVE_VETO_VOTE": {
        const accept = rng() < 0.5;
        const res = applyGameAction(state, presId, { type: "PRESIDENT_RESPOND_VETO", accept }, ctx);
        if (!res.ok) throw new Error(res.message);
        state = res.state;
        break;
      }

      case "PRESIDENTIAL_POWER": {
        const livingOthers = state.players.filter((p) => p.alive && p.id !== presId).map((p) => p.id);
        if (state.activePower === "POLICY_PEEK") {
          const priv = toPrivateState(state, presId);
          expect(priv.peekedPolicies).not.toBeNull();
          const res = applyGameAction(state, presId, { type: "ACKNOWLEDGE_POLICY_PEEK" }, ctx);
          if (!res.ok) throw new Error(res.message);
          state = res.state;
        } else if (state.activePower === "INVESTIGATE_LOYALTY") {
          const uninvestigated = livingOthers.filter((id) => !state.investigatedPlayerIds.includes(id));
          const target = pickRandom(uninvestigated, rng);
          let res = applyGameAction(state, presId, { type: "INVESTIGATE_PLAYER", targetId: target }, ctx);
          if (!res.ok) throw new Error(res.message);
          state = res.state;
          res = applyGameAction(state, presId, { type: "ACKNOWLEDGE_INVESTIGATION" }, ctx);
          if (!res.ok) throw new Error(res.message);
          state = res.state;
        } else if (state.activePower === "SPECIAL_ELECTION") {
          const target = pickRandom(livingOthers, rng);
          const res = applyGameAction(state, presId, { type: "CALL_SPECIAL_ELECTION", targetId: target }, ctx);
          if (!res.ok) throw new Error(res.message);
          state = res.state;
        } else if (state.activePower === "EXECUTION") {
          const target = pickRandom(livingOthers, rng);
          const res = applyGameAction(state, presId, { type: "EXECUTE_PLAYER", targetId: target }, ctx);
          if (!res.ok) throw new Error(res.message);
          state = res.state;
        }
        break;
      }
    }
  }

  expect(state.phase).toBe("GAME_OVER");
  expect(state.winner).not.toBeNull();
  expect(state.winReason).not.toBeNull();
}

describe("12,000-Game Fuzz Simulation", () => {
  it.each([5, 6, 7, 8, 9, 10])(
    "completes 2,000 random legal games for %i players with zero deadlocks or invariant violations",
    (playerCount) => {
      for (let i = 0; i < 2000; i++) {
        simulateSingleGame(playerCount, playerCount * 10000 + i);
      }
    },
    30000,
  );
});
