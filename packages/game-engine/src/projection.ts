import type {
  GamePhase,
  InvestigationResult,
  KnownTeammate,
  Party,
  Policy,
  PresidentialPower,
  PrivatePlayerState,
  PublicElectionResult,
  PublicGameEvent,
  PublicGameState,
  PublicPlayer,
  Role,
  RoomSettings,
  VoteChoice,
  WinReason,
} from "@secret-hitler/shared-types";

export interface ServerPlayer {
  id: string;
  nickname: string;
  seatIndex: number;
  connected: boolean;
  disconnectedAt: number | null;
  alive: boolean;
  isReady: boolean;
  isHost: boolean;
  role: Role | null;
  party: Party | null;
  identityAcknowledged: boolean;
}

export interface ServerGameState {
  roomCode: string;
  gameId: string;
  stateVersion: number;
  phase: GamePhase;
  roundNumber: number;
  settings: RoomSettings;
  players: ServerPlayer[];
  startingPlayerCount: number;
  currentPresidentIndex: number;
  specialElectionCallerIndex: number | null;
  chancellorCandidateId: string | null;
  lastPresidentId: string | null;
  lastChancellorId: string | null;
  votes: Record<string, VoteChoice>;
  liberalPolicies: number;
  fascistPolicies: number;
  electionTracker: number;
  drawPile: Policy[];
  discardPile: Policy[];
  drawnPolicies: Policy[] | null;
  chancellorPolicies: Policy[] | null;
  peekedPolicies: Policy[] | null;
  vetoRejectedThisSession: boolean;
  discussionEndsAt: number | null;
  activePower: PresidentialPower;
  investigatedPlayerIds: string[];
  lastInvestigationResult: InvestigationResult | null;
  lastElectionResult: PublicElectionResult | null;
  winner: Party | null;
  winReason: WinReason | null;
  events: PublicGameEvent[];
  nextEventSeq: number;
}

export function getEligibleChancellorIds(state: ServerGameState): string[] {
  if (state.phase !== "ELECTION_NOMINATION") {
    return [];
  }
  const currentPresident = state.players[state.currentPresidentIndex];
  if (!currentPresident) {
    return [];
  }
  const livingPlayers = state.players.filter((p) => p.alive);
  const previousPresidentIneligible = livingPlayers.length >= 6;

  return livingPlayers
    .filter((p) => {
      if (p.id === currentPresident.id) return false;
      if (p.id === state.lastChancellorId) return false;
      if (previousPresidentIneligible && p.id === state.lastPresidentId) return false;
      return true;
    })
    .map((p) => p.id);
}

/**
 * Projects the authoritative server state into the safe public state.
 * Never includes hidden roles (until GAME_OVER), deck order, or private hands.
 */
export function toPublicState(state: ServerGameState): PublicGameState {
  const isGameOver = state.phase === "GAME_OVER";
  const currentPresident = state.players[state.currentPresidentIndex] ?? null;

  const publicPlayers: PublicPlayer[] = state.players.map((p) => {
    const base: PublicPlayer = {
      id: p.id,
      nickname: p.nickname,
      seatIndex: p.seatIndex,
      connected: p.connected,
      disconnectedAt: p.disconnectedAt ?? null,
      alive: p.alive,
      isReady: p.isReady,
      isHost: p.isHost,
      hasVoted: state.phase === "ELECTION_VOTING" && state.votes[p.id] !== undefined,
    };
    if (isGameOver && p.role && p.party) {
      base.revealedRole = p.role;
      base.revealedParty = p.party;
    }
    return base;
  });

  return {
    roomCode: state.roomCode,
    gameId: state.gameId,
    stateVersion: state.stateVersion,
    phase: state.phase,
    roundNumber: state.roundNumber,
    settings: state.settings,
    players: publicPlayers,
    currentPresidentId: state.phase === "WAITING_LOBBY" ? null : currentPresident?.id ?? null,
    chancellorCandidateId: state.chancellorCandidateId,
    lastPresidentId: state.lastPresidentId,
    lastChancellorId: state.lastChancellorId,
    liberalPolicies: state.liberalPolicies,
    fascistPolicies: state.fascistPolicies,
    electionTracker: state.electionTracker,
    drawPileCount: state.drawPile.length,
    discardPileCount: state.discardPile.length,
    vetoUnlocked: state.fascistPolicies >= 5,
    vetoRejected: state.vetoRejectedThisSession,
    discussionEndsAt: state.discussionEndsAt ?? null,
    activePower: state.activePower,
    eligibleChancellorIds: getEligibleChancellorIds(state),
    lastElectionResult: state.lastElectionResult,
    investigatedPlayerIds: [...state.investigatedPlayerIds],
    winner: state.winner,
    winReason: state.winReason,
    events: state.events,
  };
}

/**
 * Projects the authoritative server state into a specific player's private view.
 * Strictly enforces role knowledge rules (5-6p vs 7-10p) and legislative secrecy.
 */
export function toPrivateState(state: ServerGameState, playerId: string): PrivatePlayerState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    return {
      playerId,
      role: null,
      party: null,
      identityAcknowledged: false,
      knownTeammates: [],
      drawnPolicies: null,
      chancellorPolicies: null,
      peekedPolicies: null,
      investigationResult: null,
    };
  }

  const currentPresident = state.players[state.currentPresidentIndex] ?? null;
  const isPresident = currentPresident?.id === playerId;
  const isChancellor = state.chancellorCandidateId === playerId;

  let knownTeammates: KnownTeammate[] = [];
  if (player.role === "FASCIST") {
    // Ordinary Fascists always know all other Fascists and Hitler.
    knownTeammates = state.players
      .filter((p) => p.id !== playerId && (p.role === "FASCIST" || p.role === "HITLER"))
      .map((p) => ({ id: p.id, nickname: p.nickname, role: p.role! }));
  } else if (player.role === "HITLER" && state.startingPlayerCount <= 6) {
    // Hitler only knows the Fascist teammate in 5-6 player games.
    knownTeammates = state.players
      .filter((p) => p.id !== playerId && p.role === "FASCIST")
      .map((p) => ({ id: p.id, nickname: p.nickname, role: p.role! }));
  }

  return {
    playerId,
    role: player.role,
    party: player.party,
    identityAcknowledged: player.identityAcknowledged,
    knownTeammates,
    drawnPolicies:
      state.phase === "LEGISLATIVE_PRESIDENT" && isPresident ? state.drawnPolicies : null,
    chancellorPolicies:
      (state.phase === "LEGISLATIVE_CHANCELLOR" || state.phase === "LEGISLATIVE_VETO_VOTE") &&
      isChancellor
        ? state.chancellorPolicies
        : null,
    peekedPolicies:
      state.phase === "PRESIDENTIAL_POWER" &&
      state.activePower === "POLICY_PEEK" &&
      isPresident
        ? state.peekedPolicies
        : null,
    investigationResult:
      state.phase === "PRESIDENTIAL_POWER" &&
      state.activePower === "INVESTIGATE_LOYALTY" &&
      isPresident
        ? state.lastInvestigationResult
        : null,
  };
}
