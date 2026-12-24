import { z } from "zod";

export const RoleSchema = z.enum(["LIBERAL", "FASCIST", "HITLER"]);
export type Role = z.infer<typeof RoleSchema>;

export const PartySchema = z.enum(["LIBERAL", "FASCIST"]);
export type Party = z.infer<typeof PartySchema>;

export const PolicySchema = z.enum(["LIBERAL", "FASCIST"]);
export type Policy = z.infer<typeof PolicySchema>;

export const VoteChoiceSchema = z.enum(["JA", "NEIN"]);
export type VoteChoice = z.infer<typeof VoteChoiceSchema>;

export const PresidentialPowerSchema = z.enum([
  "NONE",
  "INVESTIGATE_LOYALTY",
  "SPECIAL_ELECTION",
  "POLICY_PEEK",
  "EXECUTION",
]);
export type PresidentialPower = z.infer<typeof PresidentialPowerSchema>;

export const GamePhaseSchema = z.enum([
  "WAITING_LOBBY",
  "IDENTITY_REVEAL",
  "ELECTION_NOMINATION",
  "ELECTION_VOTING",
  "LEGISLATIVE_PRESIDENT",
  "LEGISLATIVE_CHANCELLOR",
  "LEGISLATIVE_VETO_VOTE",
  "PRESIDENTIAL_POWER",
  "GAME_OVER",
]);
export type GamePhase = z.infer<typeof GamePhaseSchema>;

export const WinReasonSchema = z.enum([
  "LIBERAL_POLICIES",
  "FASCIST_POLICIES",
  "HITLER_ELECTED_CHANCELLOR",
  "HITLER_EXECUTED",
]);
export type WinReason = z.infer<typeof WinReasonSchema>;

export const RoomSettingsSchema = z.object({
  maxPlayers: z.number().int().min(5).max(10).default(10),
  discussionTimerSeconds: z.union([z.literal(0), z.literal(30), z.literal(60), z.literal(90)]).default(0),
  reconnectGraceSeconds: z.number().int().min(30).max(180).default(90),
});
export type RoomSettings = z.infer<typeof RoomSettingsSchema>;

export interface PublicPlayer {
  id: string;
  nickname: string;
  seatIndex: number;
  connected: boolean;
  /** Server timestamp (ms) when the player went offline, or null while connected. */
  disconnectedAt: number | null;
  alive: boolean;
  isReady: boolean;
  isHost: boolean;
  /** True during ELECTION_VOTING once player has cast a vote (without revealing JA/NEIN). */
  hasVoted: boolean;
  /** Revealed only when phase === "GAME_OVER". */
  revealedRole?: Role;
  /** Revealed only when phase === "GAME_OVER". */
  revealedParty?: Party;
}

export interface PublicElectionResult {
  roundNumber: number;
  presidentId: string;
  chancellorId: string;
  passed: boolean;
  jaCount: number;
  neinCount: number;
  votes: Record<string, VoteChoice>;
}

export interface PublicGameEvent {
  id: string;
  seq: number;
  roundNumber: number;
  type:
    | "GAME_STARTED"
    | "CHANCELLOR_NOMINATED"
    | "ELECTION_PASSED"
    | "ELECTION_FAILED"
    | "CHAOS_POLICY_ENACTED"
    | "POLICY_ENACTED"
    | "VETO_REQUESTED"
    | "VETO_ACCEPTED"
    | "VETO_REJECTED"
    | "POWER_INVESTIGATE"
    | "POWER_SPECIAL_ELECTION"
    | "POWER_POLICY_PEEK"
    | "POWER_EXECUTION"
    | "GAME_OVER";
  actorId?: string;
  targetId?: string;
  policy?: Policy;
  summary: string;
  timestamp: number;
}

export interface PublicGameState {
  roomCode: string;
  gameId: string;
  stateVersion: number;
  phase: GamePhase;
  roundNumber: number;
  settings: RoomSettings;
  players: PublicPlayer[];
  currentPresidentId: string | null;
  chancellorCandidateId: string | null;
  lastPresidentId: string | null;
  lastChancellorId: string | null;
  liberalPolicies: number;
  fascistPolicies: number;
  electionTracker: number;
  drawPileCount: number;
  discardPileCount: number;
  vetoUnlocked: boolean;
  /** True once the President has refused a veto in the current legislative session. */
  vetoRejected: boolean;
  /** Advisory end of the pre-vote discussion (server ms), or null when no timer is running. */
  discussionEndsAt: number | null;
  activePower: PresidentialPower;
  eligibleChancellorIds: string[];
  lastElectionResult: PublicElectionResult | null;
  investigatedPlayerIds: string[];
  winner: Party | null;
  winReason: WinReason | null;
  events: PublicGameEvent[];
}

export interface KnownTeammate {
  id: string;
  nickname: string;
  role: Role;
}

export interface InvestigationResult {
  targetId: string;
  targetNickname: string;
  party: Party;
}

export interface PrivatePlayerState {
  playerId: string;
  role: Role | null;
  party: Party | null;
  identityAcknowledged: boolean;
  knownTeammates: KnownTeammate[];
  drawnPolicies: Policy[] | null;
  chancellorPolicies: Policy[] | null;
  peekedPolicies: Policy[] | null;
  investigationResult: InvestigationResult | null;
}
