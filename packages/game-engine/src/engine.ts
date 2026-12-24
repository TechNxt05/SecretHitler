import type {
  GameAction,
  Party,
  Policy,
  PublicGameEvent,
  RoomSettings,
  VoteChoice,
  WinReason,
} from "@secret-hitler/shared-types";
import {
  getEligibleChancellorIds,
  type ServerGameState,
  type ServerPlayer,
} from "./projection.js";
import {
  createRolePool,
  createShuffledPolicyDeck,
  FASCIST_WIN_POLICIES,
  getPresidentialPower,
  LIBERAL_WIN_POLICIES,
  roleToParty,
  shuffleArray,
} from "./rules.js";

export type EngineResult =
  | { ok: true; state: ServerGameState }
  | { ok: false; code: string; message: string };

export interface EngineContext {
  now?: () => number;
  rng?: () => number;
  idGen?: () => string;
}

const DEFAULT_SETTINGS: RoomSettings = {
  maxPlayers: 10,
  discussionTimerSeconds: 0,
  reconnectGraceSeconds: 90,
};

function defaultIdGen(): string {
  return Math.random().toString(36).slice(2, 10);
}

function fail(code: string, message: string): EngineResult {
  return { ok: false, code, message };
}

function ok(state: ServerGameState): EngineResult {
  return { ok: true, state };
}

export function createInitialRoomState(
  roomCode: string,
  hostId: string,
  hostNickname: string,
  settings: Partial<RoomSettings> = {},
  ctx: EngineContext = {},
): ServerGameState {
  const idGen = ctx.idGen ?? defaultIdGen;
  return {
    roomCode,
    gameId: `game_${idGen()}`,
    stateVersion: 1,
    phase: "WAITING_LOBBY",
    roundNumber: 0,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    players: [
      {
        id: hostId,
        nickname: hostNickname,
        seatIndex: 0,
        connected: true,
        disconnectedAt: null,
        alive: true,
        isReady: true,
        isHost: true,
        role: null,
        party: null,
        identityAcknowledged: false,
      },
    ],
    startingPlayerCount: 1,
    currentPresidentIndex: 0,
    specialElectionCallerIndex: null,
    chancellorCandidateId: null,
    lastPresidentId: null,
    lastChancellorId: null,
    votes: {},
    liberalPolicies: 0,
    fascistPolicies: 0,
    electionTracker: 0,
    drawPile: [],
    discardPile: [],
    drawnPolicies: null,
    chancellorPolicies: null,
    peekedPolicies: null,
    vetoRejectedThisSession: false,
    discussionEndsAt: null,
    activePower: "NONE",
    investigatedPlayerIds: [],
    lastInvestigationResult: null,
    lastElectionResult: null,
    winner: null,
    winReason: null,
    events: [],
    nextEventSeq: 1,
  };
}

export function addPlayerToRoom(
  state: ServerGameState,
  playerId: string,
  nickname: string,
): EngineResult {
  if (state.phase !== "WAITING_LOBBY") {
    return fail("GAME_ALREADY_STARTED", "Cannot join a game that has already started.");
  }
  if (state.players.some((p) => p.id === playerId)) {
    return fail("ALREADY_IN_ROOM", "Player is already in this room.");
  }
  if (state.players.length >= state.settings.maxPlayers) {
    return fail("ROOM_FULL", "This room has reached its maximum player limit.");
  }
  const normalized = nickname.trim().toLowerCase();
  if (state.players.some((p) => p.nickname.trim().toLowerCase() === normalized)) {
    return fail("NICKNAME_TAKEN", "That nickname is already taken in this room.");
  }

  // If everyone left, the next person in takes over as host.
  const isFirst = state.players.length === 0;
  const newPlayer: ServerPlayer = {
    id: playerId,
    nickname: nickname.trim(),
    seatIndex: state.players.length,
    connected: true,
    disconnectedAt: null,
    alive: true,
    isReady: isFirst,
    isHost: isFirst,
    role: null,
    party: null,
    identityAcknowledged: false,
  };

  return ok({
    ...state,
    stateVersion: state.stateVersion + 1,
    players: [...state.players, newPlayer],
  });
}

export function removePlayerFromRoom(state: ServerGameState, playerId: string): EngineResult {
  if (state.phase !== "WAITING_LOBBY") {
    return fail("CANNOT_LEAVE_ACTIVE_GAME", "Cannot leave roster during an active match.");
  }
  const remaining = state.players.filter((p) => p.id !== playerId);
  if (remaining.length === state.players.length) {
    return fail("PLAYER_NOT_FOUND", "Player not in room.");
  }
  // Re-index seats and promote a new host if the host left.
  const hasHost = remaining.some((p) => p.isHost);
  const newHost = hasHost ? undefined : (remaining.find((p) => p.connected) ?? remaining[0]);
  const reindexed = remaining.map((p, idx) => ({
    ...p,
    seatIndex: idx,
    isHost: hasHost ? p.isHost : p === newHost,
    isReady: p === newHost ? true : p.isReady,
  }));

  return ok({
    ...state,
    stateVersion: state.stateVersion + 1,
    players: reindexed,
  });
}

export function setPlayerConnection(
  state: ServerGameState,
  playerId: string,
  connected: boolean,
  now: number = Date.now(),
): ServerGameState {
  return {
    ...state,
    stateVersion: state.stateVersion + 1,
    players: state.players.map((p) => 
      p.id === playerId ? { ...p, connected, disconnectedAt: connected ? null : now } : p,
    ),
  };
}

/** When an absent host may be replaced (ms), or null if the host is present or nobody else is. */
export function getHostHandoverAt(state: ServerGameState): number | null {
  const host = state.players.find((p) => p.isHost);
  if (!host || host.connected) return null;
  if (!state.players.some((p) => p.connected)) return null;
  return (host.disconnectedAt ?? 0) + state.settings.reconnectGraceSeconds * 1000;
}

/** Hands host controls to the next connected player once the host's reconnect window lapses. */
export function handOverAbsentHost(state: ServerGameState, now: number): ServerGameState | null {
  const dueAt = getHostHandoverAt(state);
  if (dueAt === null || now < dueAt) return null;
  const hostIndex = state.players.findIndex((p) => p.isHost);
  const n = state.players.length;
  for (let offset = 1; offset < n; offset++) {
    const candidate = state.players[(hostIndex + offset) % n]!;
    if (!candidate.connected) continue;
    return {
      ...state,
      stateVersion: state.stateVersion + 1,
      players: state.players.map((p) => ({
        ...p,
        isHost: p.id === candidate.id,
        isReady: p.id === candidate.id ? true : p.isReady,
      })),
    };
  }
  return null;
}

function appendEvent(
  state: ServerGameState,
  event: Omit<PublicGameEvent, "id" | "seq" | "timestamp">,
  ctx: EngineContext,
): ServerGameState {
  const now = ctx.now ?? Date.now;
  const idGen = ctx.idGen ?? defaultIdGen;
  const newEvent: PublicGameEvent = {
    ...event,
    id: `evt_${idGen()}`,
    seq: state.nextEventSeq,
    timestamp: now(),
  };
  return {
    ...state,
    events: [...state.events, newEvent],
    nextEventSeq: state.nextEventSeq + 1,
  };
}

function nextLivingIndex(players: ServerPlayer[], fromIndex: number): number {
  const n = players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (fromIndex + offset) % n;
    if (players[idx]?.alive) {
      return idx;
    }
  }
  return fromIndex;
}

function ensureDrawPile(
  drawPile: Policy[],
  discardPile: Policy[],
  needed: number,
  rng: () => number,
): { drawPile: Policy[]; discardPile: Policy[] } {
  if (drawPile.length >= needed) {
    return { drawPile, discardPile };
  }
  const combined = shuffleArray([...drawPile, ...discardPile], rng);
  return { drawPile: combined, discardPile: [] };
}

function endGame(
  state: ServerGameState,
  winner: Party,
  winReason: WinReason,
  summary: string,
  ctx: EngineContext,
): ServerGameState {
  const updated: ServerGameState = {
    ...state,
    phase: "GAME_OVER",
    winner,
    winReason,
    drawnPolicies: null,
    chancellorPolicies: null,
    peekedPolicies: null,
    discussionEndsAt: null,
    activePower: "NONE",
  };
  return appendEvent(
    updated,
    {
      roundNumber: state.roundNumber,
      type: "GAME_OVER",
      summary,
    },
    ctx,
  );
}

/** Returns the same roster to a fresh lobby under a new game id. */
function resetToLobby(state: ServerGameState, ctx: EngineContext): ServerGameState {
  const idGen = ctx.idGen ?? defaultIdGen;
  return {
    ...state,
    gameId: `game_${idGen()}`,
    phase: "WAITING_LOBBY",
    roundNumber: 0,
    players: state.players.map((p) => ({
      ...p,
      alive: true,
      isReady: true,
      role: null,
      party: null,
      identityAcknowledged: false,
    })),
    specialElectionCallerIndex: null,
    chancellorCandidateId: null,
    lastPresidentId: null,
    lastChancellorId: null,
    votes: {},
    liberalPolicies: 0,
    fascistPolicies: 0,
    electionTracker: 0,
    drawPile: [],
    discardPile: [],
    drawnPolicies: null,
    chancellorPolicies: null,
    peekedPolicies: null,
    vetoRejectedThisSession: false,
    discussionEndsAt: null,
    activePower: "NONE",
    investigatedPlayerIds: [],
    lastInvestigationResult: null,
    lastElectionResult: null,
    winner: null,
    winReason: null,
    events: [],
    nextEventSeq: 1,
  };
}

function advancePresidency(state: ServerGameState): ServerGameState {
  let nextPresIdx: number;
  let nextCallerIdx = state.specialElectionCallerIndex;

  if (nextCallerIdx !== null) {
    nextPresIdx = nextLivingIndex(state.players, nextCallerIdx);
    nextCallerIdx = null;
  } else {
    nextPresIdx = nextLivingIndex(state.players, state.currentPresidentIndex);
  }

  return {
    ...state,
    phase: "ELECTION_NOMINATION",
    roundNumber: state.roundNumber + 1,
    currentPresidentIndex: nextPresIdx,
    specialElectionCallerIndex: nextCallerIdx,
    chancellorCandidateId: null,
    votes: {},
    drawnPolicies: null,
    chancellorPolicies: null,
    peekedPolicies: null,
    vetoRejectedThisSession: false,
    discussionEndsAt: null,
    activePower: "NONE",
    lastInvestigationResult: null,
  };
}

function triggerChaos(state: ServerGameState, ctx: EngineContext): ServerGameState {
  const rng = ctx.rng ?? Math.random;
  // The deck is reshuffled whenever fewer than 3 cards remain, so Chaos never draws from a short deck.
  const { drawPile, discardPile } = ensureDrawPile(state.drawPile, state.discardPile, 3, rng);
  const [topPolicy, ...remainingDraw] = drawPile;
  if (!topPolicy) {
    return state;
  }

  const liberalPolicies = state.liberalPolicies + (topPolicy === "LIBERAL" ? 1 : 0);
  const fascistPolicies = state.fascistPolicies + (topPolicy === "FASCIST" ? 1 : 0);

  let next = appendEvent(
    {
      ...state,
      drawPile: remainingDraw,
      discardPile,
      liberalPolicies,
      fascistPolicies,
      electionTracker: 0,
      lastPresidentId: null,
      lastChancellorId: null,
    },
    {
      roundNumber: state.roundNumber,
      type: "CHAOS_POLICY_ENACTED",
      policy: topPolicy,
      summary: `3 failed elections triggered Chaos! A ${topPolicy} Policy was enacted from the deck.`,
    },
    ctx,
  );

  if (liberalPolicies >= LIBERAL_WIN_POLICIES) {
    return endGame(next, "LIBERAL", "LIBERAL_POLICIES", "Liberals win by enacting 5 Liberal Policies!", ctx);
  }
  if (fascistPolicies >= FASCIST_WIN_POLICIES) {
    return endGame(next, "FASCIST", "FASCIST_POLICIES", "Fascists win by enacting 6 Fascist Policies!", ctx);
  }

  // Chaos never grants a Presidential Power; advance presidency normally.
  return advancePresidency(next);
}

function resolveEnactedPolicy(
  state: ServerGameState,
  enacted: Policy,
  discarded: Policy,
  ctx: EngineContext,
): ServerGameState {
  const rng = ctx.rng ?? Math.random;
  const liberalPolicies = state.liberalPolicies + (enacted === "LIBERAL" ? 1 : 0);
  const fascistPolicies = state.fascistPolicies + (enacted === "FASCIST" ? 1 : 0);

  let next = appendEvent(
    {
      ...state,
      liberalPolicies,
      fascistPolicies,
      // Enacting a Policy (not merely electing a government) is what resets the tracker.
      electionTracker: 0,
      discardPile: [...state.discardPile, discarded],
      chancellorPolicies: null,
      vetoRejectedThisSession: false,
    },
    {
      roundNumber: state.roundNumber,
      type: "POLICY_ENACTED",
      policy: enacted,
      actorId: state.chancellorCandidateId ?? undefined,
      summary: `A ${enacted} Policy was enacted.`,
    },
    ctx,
  );

  if (liberalPolicies >= LIBERAL_WIN_POLICIES) {
    return endGame(next, "LIBERAL", "LIBERAL_POLICIES", "Liberals win by enacting 5 Liberal Policies!", ctx);
  }
  if (fascistPolicies >= FASCIST_WIN_POLICIES) {
    return endGame(next, "FASCIST", "FASCIST_POLICIES", "Fascists win by enacting 6 Fascist Policies!", ctx);
  }

  if (enacted === "FASCIST") {
    const power = getPresidentialPower(state.startingPlayerCount, fascistPolicies);
    if (power !== "NONE") {
      if (power === "POLICY_PEEK") {
        const { drawPile, discardPile } = ensureDrawPile(next.drawPile, next.discardPile, 3, rng);
        const peekedPolicies = drawPile.slice(0, 3);
        return {
          ...next,
          drawPile,
          discardPile,
          phase: "PRESIDENTIAL_POWER",
          activePower: "POLICY_PEEK",
          peekedPolicies,
        };
      }
      return {
        ...next,
        phase: "PRESIDENTIAL_POWER",
        activePower: power,
      };
    }
  }

  return advancePresidency(next);
}

export function applyGameAction(
  state: ServerGameState,
  actorId: string,
  action: GameAction,
  ctx: EngineContext = {},
): EngineResult {
  const rng = ctx.rng ?? Math.random;
  const actor = state.players.find((p) => p.id === actorId);
  if (!actor) {
    return fail("UNKNOWN_PLAYER", "Player is not a member of this room.");
  }

  const bump = (next: ServerGameState): EngineResult =>
    ok({ ...next, stateVersion: state.stateVersion + 1 });

  switch (action.type) {
    case "TOGGLE_READY": {
      if (state.phase !== "WAITING_LOBBY") {
        return fail("INVALID_PHASE", "Can only toggle ready status in the lobby.");
      }
      return bump({
        ...state,
        players: state.players.map((p) => (p.id === actorId ? { ...p, isReady: action.ready } : p)),
      });
    }

    case "UPDATE_SETTINGS": {
      if (state.phase !== "WAITING_LOBBY") {
        return fail("INVALID_PHASE", "Settings can only be updated in the lobby.");
      }
      if (!actor.isHost) {
        return fail("NOT_HOST", "Only the room host can update settings.");
      }
      const nextSettings = { ...state.settings, ...action.settings };
      if (nextSettings.maxPlayers < state.players.length) {
        return fail("MAX_PLAYERS_TOO_LOW", "Cannot set max players below current player count.");
      }
      return bump({ ...state, settings: nextSettings });
    }

    case "START_GAME": {
      if (state.phase !== "WAITING_LOBBY") {
        return fail("INVALID_PHASE", "Game has already started.");
      }
      if (!actor.isHost) {
        return fail("NOT_HOST", "Only the host can start the game.");
      }
      if (state.players.length < 5 || state.players.length > 10) {
        return fail("INVALID_PLAYER_COUNT", "Secret Hitler requires between 5 and 10 players.");
      }
      if (state.players.some((p) => !p.isReady)) {
        return fail("PLAYERS_NOT_READY", "All players must be ready before starting.");
      }
      if (state.players.some((p) => !p.connected)) {
        return fail("PLAYER_DISCONNECTED", "All players must be connected to start.");
      }

      const roles = createRolePool(state.players.length, rng);
      const assignedPlayers: ServerPlayer[] = state.players.map((p, idx) => {
        const role = roles[idx]!;
        return {
          ...p,
          alive: true,
          role,
          party: roleToParty(role),
          identityAcknowledged: false,
        };
      });

      const firstPresidentIndex = Math.floor(rng() * assignedPlayers.length);
      const next = appendEvent(
        {
          ...state,
          phase: "IDENTITY_REVEAL",
          roundNumber: 1,
          players: assignedPlayers,
          startingPlayerCount: assignedPlayers.length,
          currentPresidentIndex: firstPresidentIndex,
          specialElectionCallerIndex: null,
          chancellorCandidateId: null,
          lastPresidentId: null,
          lastChancellorId: null,
          votes: {},
          liberalPolicies: 0,
          fascistPolicies: 0,
          electionTracker: 0,
          drawPile: createShuffledPolicyDeck(rng),
          discardPile: [],
          drawnPolicies: null,
          chancellorPolicies: null,
          peekedPolicies: null,
          vetoRejectedThisSession: false,
          discussionEndsAt: null,
          activePower: "NONE",
          investigatedPlayerIds: [],
          lastInvestigationResult: null,
          lastElectionResult: null,
          winner: null,
          winReason: null,
          events: [],
          nextEventSeq: 1,
        },
        {
          roundNumber: 1,
          type: "GAME_STARTED",
          summary: `Match started with ${assignedPlayers.length} players. Secret roles assigned.`,
        },
        ctx,
      );
      return bump(next);
    }

    case "ACKNOWLEDGE_IDENTITY": {
      if (state.phase !== "IDENTITY_REVEAL") {
        return fail("INVALID_PHASE", "Identity reveal is not active.");
      }
      const updatedPlayers = state.players.map((p) =>
        p.id === actorId ? { ...p, identityAcknowledged: true } : p,
      );
      const allAcked = updatedPlayers.every((p) => p.identityAcknowledged);
      return bump({
        ...state,
        players: updatedPlayers,
        phase: allAcked ? "ELECTION_NOMINATION" : "IDENTITY_REVEAL",
      });
    }

    case "NOMINATE_CHANCELLOR": {
      if (state.phase !== "ELECTION_NOMINATION") {
        return fail("INVALID_PHASE", "Chancellor nominations are not open.");
      }
      const president = state.players[state.currentPresidentIndex];
      if (!president || president.id !== actorId) {
        return fail("NOT_PRESIDENT", "Only the current President can nominate a Chancellor.");
      }
      const eligible = getEligibleChancellorIds(state);
      if (!eligible.includes(action.chancellorId)) {
        return fail("INELIGIBLE_CHANCELLOR", "Selected player is not eligible to be Chancellor.");
      }
      const nominee = state.players.find((p) => p.id === action.chancellorId)!;
      const timerMs = state.settings.discussionTimerSeconds * 1000;
      const next = appendEvent(
        {
          ...state,
          phase: "ELECTION_VOTING",
          chancellorCandidateId: action.chancellorId,
          votes: {},
          discussionEndsAt: timerMs > 0 ? (ctx.now ?? Date.now)() + timerMs : null,
        },
        {
          roundNumber: state.roundNumber,
          type: "CHANCELLOR_NOMINATED",
          actorId: president.id,
          targetId: nominee.id,
          summary: `${president.nickname} nominated ${nominee.nickname} for Chancellor.`,
        },
        ctx,
      );
      return bump(next);
    }

    case "SUBMIT_VOTE": {
      if (state.phase !== "ELECTION_VOTING") {
        return fail("INVALID_PHASE", "Voting is not currently open.");
      }
      if (!actor.alive) {
        return fail("PLAYER_ELIMINATED", "Eliminated players cannot vote.");
      }
      if (state.votes[actorId] !== undefined) {
        return fail("ALREADY_VOTED", "You have already submitted your vote.");
      }

      const votes: Record<string, VoteChoice> = { ...state.votes, [actorId]: action.vote };
      const livingPlayers = state.players.filter((p) => p.alive);

      // Wait until all living players have voted.
      if (Object.keys(votes).length < livingPlayers.length) {
        return bump({ ...state, votes });
      }

      const jaCount = Object.values(votes).filter((v) => v === "JA").length;
      const neinCount = livingPlayers.length - jaCount;
      const passed = jaCount > neinCount;
      const president = state.players[state.currentPresidentIndex]!;
      const chancellor = state.players.find((p) => p.id === state.chancellorCandidateId)!;

      const lastElectionResult = {
        roundNumber: state.roundNumber,
        presidentId: president.id,
        chancellorId: chancellor.id,
        passed,
        jaCount,
        neinCount,
        votes,
      };

      if (!passed) {
        const nextTracker = state.electionTracker + 1;
        let next = appendEvent(
          {
            ...state,
            votes,
            lastElectionResult,
            electionTracker: nextTracker,
          },
          {
            roundNumber: state.roundNumber,
            type: "ELECTION_FAILED",
            actorId: president.id,
            targetId: chancellor.id,
            summary: `Government (${president.nickname} / ${chancellor.nickname}) rejected (${jaCount} Ja, ${neinCount} Nein).`,
          },
          ctx,
        );
        if (nextTracker >= 3) {
          return bump(triggerChaos(next, ctx));
        }
        return bump(advancePresidency(next));
      }

      // Election passed!
      let next = appendEvent(
        {
          ...state,
          votes,
          lastElectionResult,
          discussionEndsAt: null,
        },
        {
          roundNumber: state.roundNumber,
          type: "ELECTION_PASSED",
          actorId: president.id,
          targetId: chancellor.id,
          summary: `Government (${president.nickname} / ${chancellor.nickname}) elected (${jaCount} Ja, ${neinCount} Nein).`,
        },
        ctx,
      );

      // Check Hitler Chancellor win condition at 3+ Fascist policies.
      if (next.fascistPolicies >= 3 && chancellor.role === "HITLER") {
        return bump(
          endGame(
            next,
            "FASCIST",
            "HITLER_ELECTED_CHANCELLOR",
            `Hitler (${chancellor.nickname}) was elected Chancellor with ${next.fascistPolicies} Fascist Policies enacted!`,
            ctx,
          ),
        );
      }

      // Update term limits & draw 3 policies for the President.
      const { drawPile, discardPile } = ensureDrawPile(next.drawPile, next.discardPile, 3, rng);
      const drawnPolicies = drawPile.slice(0, 3);
      const remainingDraw = drawPile.slice(3);

      return bump({
        ...next,
        phase: "LEGISLATIVE_PRESIDENT",
        lastPresidentId: president.id,
        lastChancellorId: chancellor.id,
        drawPile: remainingDraw,
        discardPile,
        drawnPolicies,
        chancellorPolicies: null,
        vetoRejectedThisSession: false,
      });
    }

    case "PRESIDENT_DISCARD_POLICY": {
      if (state.phase !== "LEGISLATIVE_PRESIDENT") {
        return fail("INVALID_PHASE", "Not in Presidential legislative phase.");
      }
      const president = state.players[state.currentPresidentIndex];
      if (!president || president.id !== actorId) {
        return fail("NOT_PRESIDENT", "Only the President can discard a Policy.");
      }
      if (!state.drawnPolicies || state.drawnPolicies.length !== 3) {
        return fail("INVALID_HAND", "President does not have 3 policies.");
      }
      const discarded = state.drawnPolicies[action.discardIndex];
      if (!discarded) {
        return fail("INVALID_INDEX", "Invalid policy index.");
      }
      const chancellorPolicies = state.drawnPolicies.filter((_, idx) => idx !== action.discardIndex);

      return bump({
        ...state,
        phase: "LEGISLATIVE_CHANCELLOR",
        drawnPolicies: null,
        chancellorPolicies,
        discardPile: [...state.discardPile, discarded],
      });
    }

    case "CHANCELLOR_ENACT_POLICY": {
      if (state.phase !== "LEGISLATIVE_CHANCELLOR") {
        return fail("INVALID_PHASE", "Not in Chancellor legislative phase.");
      }
      if (state.chancellorCandidateId !== actorId) {
        return fail("NOT_CHANCELLOR", "Only the Chancellor can enact a Policy.");
      }
      if (!state.chancellorPolicies || state.chancellorPolicies.length !== 2) {
        return fail("INVALID_HAND", "Chancellor does not have 2 policies.");
      }
      const enacted = state.chancellorPolicies[action.enactIndex];
      const discarded = state.chancellorPolicies[action.enactIndex === 0 ? 1 : 0];
      if (!enacted || !discarded) {
        return fail("INVALID_INDEX", "Invalid policy index.");
      }

      return bump(resolveEnactedPolicy(state, enacted, discarded, ctx));
    }

    case "CHANCELLOR_REQUEST_VETO": {
      if (state.phase !== "LEGISLATIVE_CHANCELLOR") {
        return fail("INVALID_PHASE", "Veto can only be requested during Chancellor selection.");
      }
      if (state.chancellorCandidateId !== actorId) {
        return fail("NOT_CHANCELLOR", "Only the Chancellor can request a veto.");
      }
      if (state.fascistPolicies < 5) {
        return fail("VETO_NOT_UNLOCKED", "Veto power unlocks after 5 Fascist Policies.");
      }
      if (state.vetoRejectedThisSession) {
        return fail("VETO_ALREADY_REJECTED", "Your veto request was already rejected this session.");
      }
      const next = appendEvent(
        {
          ...state,
          phase: "LEGISLATIVE_VETO_VOTE",
        },
        {
          roundNumber: state.roundNumber,
          type: "VETO_REQUESTED",
          actorId,
          summary: `${actor.nickname} requested to veto the legislative agenda.`,
        },
        ctx,
      );
      return bump(next);
    }

    case "PRESIDENT_RESPOND_VETO": {
      if (state.phase !== "LEGISLATIVE_VETO_VOTE") {
        return fail("INVALID_PHASE", "No veto request is pending.");
      }
      const president = state.players[state.currentPresidentIndex];
      if (!president || president.id !== actorId) {
        return fail("NOT_PRESIDENT", "Only the President can respond to a veto request.");
      }

      if (!action.accept) {
        const next = appendEvent(
          {
            ...state,
            phase: "LEGISLATIVE_CHANCELLOR",
            vetoRejectedThisSession: true,
          },
          {
            roundNumber: state.roundNumber,
            type: "VETO_REJECTED",
            actorId,
            summary: `${president.nickname} rejected the veto. The Chancellor must enact a Policy.`,
          },
          ctx,
        );
        return bump(next);
      }

      const discarded = state.chancellorPolicies ?? [];
      const nextTracker = state.electionTracker + 1;
      const next = appendEvent(
        {
          ...state,
          chancellorPolicies: null,
          discardPile: [...state.discardPile, ...discarded],
          electionTracker: nextTracker,
        },
        {
          roundNumber: state.roundNumber,
          type: "VETO_ACCEPTED",
          actorId,
          summary: `${president.nickname} accepted the veto. Both policies were discarded.`,
        },
        ctx,
      );

      if (nextTracker >= 3) {
        return bump(triggerChaos(next, ctx));
      }
      return bump(advancePresidency(next));
    }

    case "INVESTIGATE_PLAYER": {
      if (state.phase !== "PRESIDENTIAL_POWER" || state.activePower !== "INVESTIGATE_LOYALTY") {
        return fail("INVALID_POWER", "Investigate Loyalty is not the active power.");
      }
      const president = state.players[state.currentPresidentIndex];
      if (!president || president.id !== actorId) {
        return fail("NOT_PRESIDENT", "Only the President can investigate a player.");
      }
      if (state.lastInvestigationResult !== null) {
        return fail("ALREADY_INVESTIGATED", "You have already investigated a player this turn.");
      }
      const target = state.players.find((p) => p.id === action.targetId);
      if (!target || !target.alive || target.id === actorId) {
        return fail("INVALID_TARGET", "Must select a living player other than yourself.");
      }
      if (state.investigatedPlayerIds.includes(target.id)) {
        return fail("ALREADY_INVESTIGATED_TARGET", "This player has already been investigated.");
      }

      const next = appendEvent(
        {
          ...state,
          investigatedPlayerIds: [...state.investigatedPlayerIds, target.id],
          lastInvestigationResult: {
            targetId: target.id,
            targetNickname: target.nickname,
            party: target.party!,
          },
        },
        {
          roundNumber: state.roundNumber,
          type: "POWER_INVESTIGATE",
          actorId,
          targetId: target.id,
          summary: `${president.nickname} investigated ${target.nickname}'s party membership.`,
        },
        ctx,
      );
      return bump(next);
    }

    case "ACKNOWLEDGE_INVESTIGATION": {
      if (state.phase !== "PRESIDENTIAL_POWER" || state.activePower !== "INVESTIGATE_LOYALTY") {
        return fail("INVALID_POWER", "Investigate Loyalty is not active.");
      }
      const president = state.players[state.currentPresidentIndex];
      if (!president || president.id !== actorId) {
        return fail("NOT_PRESIDENT", "Only the President can continue.");
      }
      if (state.lastInvestigationResult === null) {
        return fail("NO_INVESTIGATION", "Must select a player to investigate first.");
      }
      return bump(advancePresidency(state));
    }

    case "CALL_SPECIAL_ELECTION": {
      if (state.phase !== "PRESIDENTIAL_POWER" || state.activePower !== "SPECIAL_ELECTION") {
        return fail("INVALID_POWER", "Special Election is not the active power.");
      }
      const president = state.players[state.currentPresidentIndex];
      if (!president || president.id !== actorId) {
        return fail("NOT_PRESIDENT", "Only the President can call a Special Election.");
      }
      const targetIndex = state.players.findIndex((p) => p.id === action.targetId);
      const target = targetIndex >= 0 ? state.players[targetIndex] : undefined;
      if (!target || !target.alive || target.id === actorId) {
        return fail("INVALID_TARGET", "Must choose a living player other than yourself.");
      }

      const next = appendEvent(
        {
          ...state,
          phase: "ELECTION_NOMINATION",
          roundNumber: state.roundNumber + 1,
          // Preserve who called the Special Election unless already inside a chained special election.
          specialElectionCallerIndex:
            state.specialElectionCallerIndex ?? state.currentPresidentIndex,
          currentPresidentIndex: targetIndex,
          chancellorCandidateId: null,
          votes: {},
          activePower: "NONE",
        },
        {
          roundNumber: state.roundNumber,
          type: "POWER_SPECIAL_ELECTION",
          actorId,
          targetId: target.id,
          summary: `${president.nickname} called a Special Election! ${target.nickname} is the next Presidential Candidate.`,
        },
        ctx,
      );
      return bump(next);
    }

    case "ACKNOWLEDGE_POLICY_PEEK": {
      if (state.phase !== "PRESIDENTIAL_POWER" || state.activePower !== "POLICY_PEEK") {
        return fail("INVALID_POWER", "Policy Peek is not the active power.");
      }
      const president = state.players[state.currentPresidentIndex];
      if (!president || president.id !== actorId) {
        return fail("NOT_PRESIDENT", "Only the President can acknowledge Policy Peek.");
      }
      const next = appendEvent(
        state,
        {
          roundNumber: state.roundNumber,
          type: "POWER_POLICY_PEEK",
          actorId,
          summary: `${president.nickname} peeked at the top 3 Policy cards.`,
        },
        ctx,
      );
      return bump(advancePresidency(next));
    }

    case "EXECUTE_PLAYER": {
      if (state.phase !== "PRESIDENTIAL_POWER" || state.activePower !== "EXECUTION") {
        return fail("INVALID_POWER", "Execution is not the active power.");
      }
      const president = state.players[state.currentPresidentIndex];
      if (!president || president.id !== actorId) {
        return fail("NOT_PRESIDENT", "Only the President can execute a player.");
      }
      const target = state.players.find((p) => p.id === action.targetId);
      if (!target || !target.alive || target.id === actorId) {
        return fail("INVALID_TARGET", "Must select a living player other than yourself.");
      }

      const updatedPlayers = state.players.map((p) =>
        p.id === target.id ? { ...p, alive: false } : p,
      );
      let next = appendEvent(
        {
          ...state,
          players: updatedPlayers,
        },
        {
          roundNumber: state.roundNumber,
          type: "POWER_EXECUTION",
          actorId,
          targetId: target.id,
          summary: `${president.nickname} executed ${target.nickname}!`,
        },
        ctx,
      );

      if (target.role === "HITLER") {
        return bump(
          endGame(
            next,
            "LIBERAL",
            "HITLER_EXECUTED",
            `Hitler (${target.nickname}) was executed! Liberals win!`,
            ctx,
          ),
        );
      }

      return bump(advancePresidency(next));
    }

    case "PLAY_AGAIN": {
      if (state.phase !== "GAME_OVER") {
        return fail("INVALID_PHASE", "Can only play again after a game has ended.");
      }
      if (!actor.isHost) {
        return fail("NOT_HOST", "Only the host can reset the room for another match.");
      }
      return bump(resetToLobby(state, ctx));
    }

    case "LEAVE_ROOM":
      // Bumps the version itself.
      return removePlayerFromRoom(state, actorId);

    case "KICK_PLAYER": {
      if (!actor.isHost) {
        return fail("NOT_HOST", "Only the host can remove players.");
      }
      if (action.targetId === actorId) {
        return fail("INVALID_TARGET", "Use Leave Room to remove yourself.");
      }
      return removePlayerFromRoom(state, action.targetId);
    }

    case "ABORT_GAME": {
      if (state.phase === "WAITING_LOBBY" || state.phase === "GAME_OVER") {
        return fail("INVALID_PHASE", "There is no active match to end.");
      }
      if (!actor.isHost) {
        return fail("NOT_HOST", "Only the host can end the match early.");
      }
      const now = (ctx.now ?? Date.now)();
      const graceMs = state.settings.reconnectGraceSeconds * 1000;
      const someoneIsGone = state.players.some(
        (p) => p.alive && !p.connected && now - (p.disconnectedAt ?? now) >= graceMs,
      );
      if (!someoneIsGone) {
        return fail(
          "NO_ABSENT_PLAYER",
          "A match can only be ended early when a living player has been offline past the reconnect window.",
        );
      }
      return bump(resetToLobby(state, ctx));
    }
  }
}
