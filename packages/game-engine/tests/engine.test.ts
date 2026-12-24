import { describe, expect, it } from "vitest";
import {
  addPlayerToRoom,
  applyGameAction,
  createInitialRoomState,
  handOverAbsentHost,
  setPlayerConnection,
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

function setupStartedGame(playerCount: number, seed = 42): ServerGameState {
  const rng = createSeededRng(seed);
  const ctx = { rng, now: () => 1000 };
  let state = createInitialRoomState("SH-TEST", "p1", "Player1", { maxPlayers: 10 }, ctx);

  for (let i = 2; i <= playerCount; i++) {
    const res = addPlayerToRoom(state, `p${i}`, `Player${i}`);
    if (!res.ok) throw new Error(res.message);
    state = res.state;
    const ready = applyGameAction(state, `p${i}`, { type: "TOGGLE_READY", ready: true }, ctx);
    if (!ready.ok) throw new Error(ready.message);
    state = ready.state;
  }

  const started = applyGameAction(state, "p1", { type: "START_GAME" }, ctx);
  if (!started.ok) throw new Error(started.message);
  state = started.state;

  for (let i = 1; i <= playerCount; i++) {
    const ack = applyGameAction(state, `p${i}`, { type: "ACKNOWLEDGE_IDENTITY" }, ctx);
    if (!ack.ok) throw new Error(ack.message);
    state = ack.state;
  }

  return state;
}

describe("Secret Hitler Game Engine", () => {
  it.each([
    [5, 3, 1],
    [6, 4, 1],
    [7, 4, 2],
    [8, 5, 2],
    [9, 5, 3],
    [10, 6, 3],
  ])("assigns exact roles and teammate knowledge for %i players", (count, libs, fas) => {
    const state = setupStartedGame(count);
    expect(state.phase).toBe("ELECTION_NOMINATION");
    expect(state.players.filter((p) => p.role === "LIBERAL")).toHaveLength(libs);
    expect(state.players.filter((p) => p.role === "FASCIST")).toHaveLength(fas);
    expect(state.players.filter((p) => p.role === "HITLER")).toHaveLength(1);
    expect(state.drawPile).toHaveLength(17);

    const hitler = state.players.find((p) => p.role === "HITLER")!;
    const hitlerPriv = toPrivateState(state, hitler.id);
    if (count <= 6) {
      expect(hitlerPriv.knownTeammates).toHaveLength(1);
      expect(hitlerPriv.knownTeammates[0]?.role).toBe("FASCIST");
    } else {
      expect(hitlerPriv.knownTeammates).toHaveLength(0);
    }

    const fascist = state.players.find((p) => p.role === "FASCIST")!;
    const fascistPriv = toPrivateState(state, fascist.id);
    expect(fascistPriv.knownTeammates).toHaveLength(fas); // other fascists + hitler

    const liberal = state.players.find((p) => p.role === "LIBERAL")!;
    expect(toPrivateState(state, liberal.id).knownTeammates).toHaveLength(0);
  });

  it("never leaks hidden roles or unrevealed votes in public state", () => {
    let state = setupStartedGame(5);
    const presId = state.players[state.currentPresidentIndex]!.id;
    const pubBefore = toPublicState(state);
    expect(pubBefore.eligibleChancellorIds).not.toContain(presId);
    for (const p of pubBefore.players) {
      expect(p.revealedRole).toBeUndefined();
      expect(p.revealedParty).toBeUndefined();
    }

    const nomId = pubBefore.eligibleChancellorIds[0]!;
    const nomRes = applyGameAction(state, presId, {
      type: "NOMINATE_CHANCELLOR",
      chancellorId: nomId,
    });
    expect(nomRes.ok).toBe(true);
    if (!nomRes.ok) return;
    state = nomRes.state;

    // Submit 1 vote and verify public state only shows hasVoted=true, not the choice
    const v1 = applyGameAction(state, "p1", { type: "SUBMIT_VOTE", vote: "JA" });
    expect(v1.ok).toBe(true);
    if (!v1.ok) return;
    const pubVoting = toPublicState(v1.state);
    expect(pubVoting.players.find((p) => p.id === "p1")?.hasVoted).toBe(true);
    expect(pubVoting.lastElectionResult).toBeNull();
  });

  it("enforces 6+ vs 5 living player term limits", () => {
    const state6 = setupStartedGame(6);
    const pres = state6.players[state6.currentPresidentIndex]!;
    const other1 = state6.players.find((p) => p.id !== pres.id)!;
    const stateWithLastGov: ServerGameState = {
      ...state6,
      lastPresidentId: other1.id,
      lastChancellorId: state6.players.find((p) => p.id !== pres.id && p.id !== other1.id)!.id,
    };

    const pub6 = toPublicState(stateWithLastGov);
    expect(pub6.eligibleChancellorIds).not.toContain(stateWithLastGov.lastPresidentId);
    expect(pub6.eligibleChancellorIds).not.toContain(stateWithLastGov.lastChancellorId);

    // Eliminate 1 unrelated player -> 5 living players remain -> lastPresidentId becomes eligible!
    const victim = stateWithLastGov.players.find(
      (p) =>
        p.id !== pres.id &&
        p.id !== stateWithLastGov.lastPresidentId &&
        p.id !== stateWithLastGov.lastChancellorId,
    )!;
    const state5Living: ServerGameState = {
      ...stateWithLastGov,
      players: stateWithLastGov.players.map((p) => (p.id === victim.id ? { ...p, alive: false } : p)),
    };
    const pub5 = toPublicState(state5Living);
    expect(pub5.eligibleChancellorIds).toContain(state5Living.lastPresidentId);
    expect(pub5.eligibleChancellorIds).not.toContain(state5Living.lastChancellorId);
  });

  it("triggers Chaos on 3rd failed election, clears term limits, and grants no power", () => {
    let state = setupStartedGame(5);
    // Stack deck so top card is FASCIST (normally 3rd fascist would grant power, Chaos must NOT)
    state = {
      ...state,
      fascistPolicies: 2,
      lastPresidentId: "p1",
      lastChancellorId: "p2",
      drawPile: ["FASCIST", ...state.drawPile.slice(1)],
    };

    for (let round = 0; round < 3; round++) {
      const presId = state.players[state.currentPresidentIndex]!.id;
      const nomId = toPublicState(state).eligibleChancellorIds[0]!;
      const nom = applyGameAction(state, presId, {
        type: "NOMINATE_CHANCELLOR",
        chancellorId: nomId,
      });
      if (!nom.ok) throw new Error(nom.message);
      state = nom.state;

      // All players vote NEIN
      for (const p of state.players) {
        const v = applyGameAction(state, p.id, { type: "SUBMIT_VOTE", vote: "NEIN" });
        if (!v.ok) throw new Error(v.message);
        state = v.state;
      }
    }

    expect(state.fascistPolicies).toBe(3);
    expect(state.electionTracker).toBe(0);
    expect(state.lastPresidentId).toBeNull();
    expect(state.lastChancellorId).toBeNull();
    expect(state.phase).toBe("ELECTION_NOMINATION");
    expect(state.activePower).toBe("NONE");
  });

  it("wins immediately for Fascists if Hitler is elected Chancellor at 3+ Fascist policies", () => {
    let state = setupStartedGame(5);
    const hitler = state.players.find((p) => p.role === "HITLER")!;
    const presIdx = state.players.findIndex((p) => p.id !== hitler.id);
    state = {
      ...state,
      fascistPolicies: 3,
      currentPresidentIndex: presIdx,
    };

    const presId = state.players[presIdx]!.id;
    const nom = applyGameAction(state, presId, {
      type: "NOMINATE_CHANCELLOR",
      chancellorId: hitler.id,
    });
    if (!nom.ok) throw new Error(nom.message);
    state = nom.state;

    for (const p of state.players) {
      const v = applyGameAction(state, p.id, { type: "SUBMIT_VOTE", vote: "JA" });
      if (!v.ok) throw new Error(v.message);
      state = v.state;
    }

    expect(state.phase).toBe("GAME_OVER");
    expect(state.winner).toBe("FASCIST");
    expect(state.winReason).toBe("HITLER_ELECTED_CHANCELLOR");
  });

  it("handles Special Election and returns presidency to next player after caller", () => {
    let state = setupStartedGame(7);
    const callerIdx = 1;
    const caller = state.players[callerIdx]!;
    const specialTargetIdx = 5;
    const specialTarget = state.players[specialTargetIdx]!;

    state = {
      ...state,
      currentPresidentIndex: callerIdx,
      phase: "PRESIDENTIAL_POWER",
      activePower: "SPECIAL_ELECTION",
    };

    const callRes = applyGameAction(state, caller.id, {
      type: "CALL_SPECIAL_ELECTION",
      targetId: specialTarget.id,
    });
    expect(callRes.ok).toBe(true);
    if (!callRes.ok) return;
    state = callRes.state;

    expect(state.currentPresidentIndex).toBe(specialTargetIdx);
    expect(state.phase).toBe("ELECTION_NOMINATION");

    // Special Election fails -> presidency must return to callerIdx + 1 (index 2), NOT index 6!
    const nomId = toPublicState(state).eligibleChancellorIds[0]!;
    state = (applyGameAction(state, specialTarget.id, {
      type: "NOMINATE_CHANCELLOR",
      chancellorId: nomId,
    }) as { ok: true; state: ServerGameState }).state;

    for (const p of state.players) {
      state = (applyGameAction(state, p.id, { type: "SUBMIT_VOTE", vote: "NEIN" }) as {
        ok: true;
        state: ServerGameState;
      }).state;
    }

    expect(state.currentPresidentIndex).toBe(2);
  });

  it("handles Veto rejection and acceptance at 5 Fascist policies", () => {
    let state = setupStartedGame(5);
    const pres = state.players[0]!;
    const chanc = state.players[1]!;

    state = {
      ...state,
      fascistPolicies: 5,
      currentPresidentIndex: 0,
      chancellorCandidateId: chanc.id,
      phase: "LEGISLATIVE_CHANCELLOR",
      chancellorPolicies: ["FASCIST", "LIBERAL"],
    };

    // Chancellor requests veto
    const req = applyGameAction(state, chanc.id, { type: "CHANCELLOR_REQUEST_VETO" });
    expect(req.ok).toBe(true);
    if (!req.ok) return;
    state = req.state;
    expect(state.phase).toBe("LEGISLATIVE_VETO_VOTE");

    // President rejects veto -> Chancellor cannot request veto again this session
    const rej = applyGameAction(state, pres.id, { type: "PRESIDENT_RESPOND_VETO", accept: false });
    expect(rej.ok).toBe(true);
    if (!rej.ok) return;
    state = rej.state;
    expect(state.phase).toBe("LEGISLATIVE_CHANCELLOR");

    const reqAgain = applyGameAction(state, chanc.id, { type: "CHANCELLOR_REQUEST_VETO" });
    expect(reqAgain.ok).toBe(false);

    // Test acceptance path
    const stateAccept: ServerGameState = {
      ...state,
      vetoRejectedThisSession: false,
      electionTracker: 1,
    };
    const req2 = (applyGameAction(stateAccept, chanc.id, { type: "CHANCELLOR_REQUEST_VETO" }) as {
      ok: true;
      state: ServerGameState;
    }).state;
    const acc = (applyGameAction(req2, pres.id, { type: "PRESIDENT_RESPOND_VETO", accept: true }) as {
      ok: true;
      state: ServerGameState;
    }).state;
    expect(acc.electionTracker).toBe(2);
    expect(acc.phase).toBe("ELECTION_NOMINATION");
  });

  it("ends game with Liberal victory when Hitler is executed", () => {
    let state = setupStartedGame(5);
    const hitler = state.players.find((p) => p.role === "HITLER")!;
    const presIdx = state.players.findIndex((p) => p.id !== hitler.id);
    const pres = state.players[presIdx]!;

    state = {
      ...state,
      currentPresidentIndex: presIdx,
      phase: "PRESIDENTIAL_POWER",
      activePower: "EXECUTION",
    };

    const res = applyGameAction(state, pres.id, {
      type: "EXECUTE_PLAYER",
      targetId: hitler.id,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.phase).toBe("GAME_OVER");
    expect(res.state.winner).toBe("LIBERAL");
    expect(res.state.winReason).toBe("HITLER_EXECUTED");
  });

  it("keeps the election tracker through an elected government, so a veto can trigger Chaos", () => {
    let state: ServerGameState = {
      ...setupStartedGame(5),
      phase: "ELECTION_VOTING",
      currentPresidentIndex: 0,
      fascistPolicies: 5,
      liberalPolicies: 0,
      electionTracker: 2,
      drawPile: [...Array(6).fill("LIBERAL"), ...Array(6).fill("FASCIST")],
      discardPile: [],
    };
    const chanc = state.players.find((p, i) => i > 0 && p.role !== "HITLER")!;
    state = { ...state, chancellorCandidateId: chanc.id };
    const run = (id: string, action: Parameters<typeof applyGameAction>[2]) => {
      const res = applyGameAction(state, id, action);
      if (!res.ok) throw new Error(res.message);
      state = res.state;
    };

    for (const p of state.players) run(p.id, { type: "SUBMIT_VOTE", vote: "JA" });
    expect(state.electionTracker).toBe(2);

    const beforeVeto = state;
    const pres = state.players[0]!;
    run(pres.id, { type: "PRESIDENT_DISCARD_POLICY", discardIndex: 0 });
    run(chanc.id, { type: "CHANCELLOR_REQUEST_VETO" });
    run(pres.id, { type: "PRESIDENT_RESPOND_VETO", accept: true });
    expect(state.events.some((e) => e.type === "CHAOS_POLICY_ENACTED")).toBe(true);
    expect(state.liberalPolicies).toBe(1);
    expect(state.electionTracker).toBe(0);

    // Enacting a policy resets it.
    state = beforeVeto;
    run(pres.id, { type: "PRESIDENT_DISCARD_POLICY", discardIndex: 0 });
    run(chanc.id, { type: "CHANCELLOR_ENACT_POLICY", enactIndex: 0 });
    expect(state.electionTracker).toBe(0);
  });

  it("starts the discussion timer on nomination and clears it after the vote", () => {
    let state = setupStartedGame(5);
    state = {
      ...state,
      phase: "ELECTION_NOMINATION",
      settings: { ...state.settings, discussionTimerSeconds: 30 },
    };
    const pub = toPublicState(state);
    const res = applyGameAction(
      state,
      pub.currentPresidentId!,
      { type: "NOMINATE_CHANCELLOR", chancellorId: pub.eligibleChancellorIds[0]! },
      { now: () => 1000 },
    );
    if (!res.ok) throw new Error(res.message);
    expect(toPublicState(res.state).discussionEndsAt).toBe(31_000);
    state = res.state;
    for (const p of state.players) {
      const v = applyGameAction(state, p.id, { type: "SUBMIT_VOTE", vote: "NEIN" });
      if (v.ok) state = v.state;
    }
    expect(state.phase).toBe("ELECTION_NOMINATION");
    expect(state.discussionEndsAt).toBeNull();
  });

  it("replaces an absent host and only lets the host end a match once someone is truly gone", () => {
    const started = setupStartedGame(5);
    const [host, p2, p3] = started.players;
    const graceMs = started.settings.reconnectGraceSeconds * 1000;

    expect(applyGameAction(started, host!.id, { type: "ABORT_GAME" }).ok).toBe(false);
    const offline = setPlayerConnection(started, p3!.id, false, 1000);
    const abort = (id: string, now: number) =>
      applyGameAction(offline, id, { type: "ABORT_GAME" }, { now: () => now });
    expect(abort(host!.id, 1000 + graceMs - 1).ok).toBe(false);
    expect(abort(p2!.id, 1000 + graceMs).ok).toBe(false);
    const ended = abort(host!.id, 1000 + graceMs);
    expect(ended.ok && ended.state.phase).toBe("WAITING_LOBBY");
    expect(ended.ok && ended.state.players.every((p) => p.role === null)).toBe(true);

    const hostGone = setPlayerConnection(started, host!.id, false, 1000);
    expect(handOverAbsentHost(hostGone, 1000 + graceMs - 1)).toBeNull();
    const handed = handOverAbsentHost(hostGone, 1000 + graceMs)!;
    expect(handed.players.filter((p) => p.isHost).map((p) => p.id)).toEqual([p2!.id]);
  });

  it("supports leaving and kicking in the lobby only", () => {
    let state = createInitialRoomState("SH-LOBBY", "a", "A");
    for (const id of ["b", "c"]) {
      const res = addPlayerToRoom(state, id, id);
      if (res.ok) state = res.state;
    }
    expect(applyGameAction(state, "b", { type: "KICK_PLAYER", targetId: "c" }).ok).toBe(false);
    const kicked = applyGameAction(state, "a", { type: "KICK_PLAYER", targetId: "c" });
    expect(kicked.ok && kicked.state.players.map((p) => p.id)).toEqual(["a", "b"]);
    const left = applyGameAction(state, "a", { type: "LEAVE_ROOM" });
    expect(left.ok && left.state.players.find((p) => p.isHost)?.id).toBe("b");
    expect(applyGameAction(setupStartedGame(5), "p1", { type: "LEAVE_ROOM" }).ok).toBe(false);
  });
});
