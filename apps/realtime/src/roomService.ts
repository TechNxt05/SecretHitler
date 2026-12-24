import {
  addPlayerToRoom,
  applyGameAction,
  createInitialRoomState,
  getHostHandoverAt,
  handOverAbsentHost,
  setPlayerConnection,
  toPrivateState,
  toPublicState,
  type ServerGameState,
} from "@secret-hitler/game-engine";
import {
  ClientEnvelopeSchema,
  type ChatMessage,
  type GameAction,
  type PrivatePlayerState,
  type PublicGameState,
  type RoomSettings,
} from "@secret-hitler/shared-types";

export interface StoredRoomSnapshot {
  state: ServerGameState;
  /** Maps opaque sessionToken -> playerId */
  tokens: Record<string, string>;
  chatHistory: ChatMessage[];
  processedActionIds: string[];
  /** Last time anyone did anything; drives cleanup of abandoned rooms. */
  lastActivityAt: number;
}

export interface MessageOutcome {
  directReply?: ServerPacket;
  broadcastState?: boolean;
  broadcastChat?: ChatMessage;
  /** Room row needs re-syncing (settings or lifecycle changed). */
  roomChanged?: boolean;
  gameStarted?: boolean;
  gameEnded?: boolean;
  /** Final state of a match the host ended early. */
  abortedGame?: ServerGameState;
  removedPlayerId?: string;
}

export type ServerPacket =
  | {
      type: "STATE_SYNC";
      publicState: PublicGameState;
      privateState: PrivatePlayerState;
      chatHistory: ChatMessage[];
      serverTime: number;
    }
  | { type: "ACTION_ACK"; actionId: string; stateVersion: number }
  | { type: "ACTION_ERROR"; actionId?: string; code: string; message: string }
  | { type: "CHAT_MESSAGE"; message: ChatMessage }
  | { type: "PONG"; ts: number };

const MAX_CHAT_HISTORY = 100;
const MAX_ACTION_IDS = 200;

/**
 * Actions several players legitimately send at the same moment. They only touch the sender's own
 * slot, and the engine rejects them outside their phase, so a slightly old version is harmless.
 */
const CONCURRENT_ACTIONS: ReadonlySet<GameAction["type"]> = new Set([
  "TOGGLE_READY",
  "ACKNOWLEDGE_IDENTITY",
  "SUBMIT_VOTE",
  "LEAVE_ROOM",
]);

/** Cryptographic randomness so roles and deck order cannot be predicted. */
function secureRandom(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! / 0x1_0000_0000;
}

function generateToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

export class RoomService {
  private snapshot: StoredRoomSnapshot | null = null;
  private chatTimestamps = new Map<string, number[]>();

  constructor(initialSnapshot: StoredRoomSnapshot | null = null) {
    this.snapshot = initialSnapshot;
  }

  getSnapshot(): StoredRoomSnapshot | null {
    return this.snapshot;
  }

  createRoom(
    roomCode: string,
    hostNickname: string,
    settings: Partial<RoomSettings> = {},
  ): { playerId: string; sessionToken: string; publicState: PublicGameState } {
    if (this.snapshot) {
      throw new Error("ROOM_ALREADY_EXISTS");
    }
    const hostId = generateId("plr");
    const sessionToken = generateToken();
    const created = createInitialRoomState(roomCode, hostId, hostNickname.trim(), settings, {
      idGen: () => crypto.randomUUID(),
    });
    // Players only count as online once their socket opens.
    const state = setPlayerConnection(created, hostId, false);

    this.snapshot = {
      state,
      tokens: { [sessionToken]: hostId },
      chatHistory: [],
      processedActionIds: [],
      lastActivityAt: Date.now(),
    };

    return {
      playerId: hostId,
      sessionToken,
      publicState: toPublicState(state),
    };
  }

  joinRoom(
    nickname: string,
  ):
    | { ok: true; playerId: string; sessionToken: string; publicState: PublicGameState }
    | { ok: false; code: string; message: string } {
    if (!this.snapshot) {
      return { ok: false, code: "ROOM_NOT_FOUND", message: "Room does not exist." };
    }
    const playerId = generateId("plr");
    const res = addPlayerToRoom(this.snapshot.state, playerId, nickname);
    if (!res.ok) {
      return res;
    }
    const sessionToken = generateToken();
    const state = setPlayerConnection(res.state, playerId, false);
    this.snapshot = {
      ...this.snapshot,
      state,
      tokens: { ...this.snapshot.tokens, [sessionToken]: playerId },
    };
    return {
      ok: true,
      playerId,
      sessionToken,
      publicState: toPublicState(state),
    };
  }

  authenticateToken(sessionToken: string | null): string | null {
    if (!this.snapshot || !sessionToken) return null;
    const { tokens } = this.snapshot;
    return Object.hasOwn(tokens, sessionToken) ? tokens[sessionToken]! : null;
  }

  setConnected(playerId: string, connected: boolean): boolean {
    if (!this.snapshot) return false;
    const prev = this.snapshot.state.players.find((p) => p.id === playerId);
    if (!prev || prev.connected === connected) return false;
    this.snapshot = {
      ...this.snapshot,
      state: setPlayerConnection(this.snapshot.state, playerId, connected),
    };
    return true;
  }

  /** Marks players offline whose sockets vanished without a close event (e.g. a redeploy). */
  reconcileConnections(isOnline: (playerId: string) => boolean): boolean {
    let changed = false;
    for (const p of this.snapshot?.state.players ?? []) {
      if (p.connected && !isOnline(p.id)) {
        changed = this.setConnected(p.id, false) || changed;
      }
    }
    return changed;
  }

  hostHandoverAt(): number | null {
    return this.snapshot ? getHostHandoverAt(this.snapshot.state) : null;
  }

  handOverHostIfDue(now: number): boolean {
    if (!this.snapshot) return false;
    const next = handOverAbsentHost(this.snapshot.state, now);
    if (!next) return false;
    this.snapshot = { ...this.snapshot, state: next };
    return true;
  }

  touch(now: number): void {
    if (this.snapshot) this.snapshot = { ...this.snapshot, lastActivityAt: now };
  }

  buildSyncPacket(playerId: string): Extract<ServerPacket, { type: "STATE_SYNC" }> | null {
    if (!this.snapshot) return null;
    return {
      type: "STATE_SYNC",
      publicState: toPublicState(this.snapshot.state),
      privateState: toPrivateState(this.snapshot.state, playerId),
      chatHistory: this.snapshot.chatHistory,
      serverTime: Date.now(),
    };
  }

  handleClientMessage(
    playerId: string,
    rawJson: string,
  ): MessageOutcome {
    if (!this.snapshot) {
      return {
        directReply: { type: "ACTION_ERROR", code: "ROOM_NOT_FOUND", message: "Room not initialized." },
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawJson);
    } catch {
      return {
        directReply: { type: "ACTION_ERROR", code: "INVALID_JSON", message: "Malformed JSON payload." },
      };
    }

    const parsed = ClientEnvelopeSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return {
        directReply: {
          type: "ACTION_ERROR",
          code: "INVALID_PAYLOAD",
          message: parsed.error.issues[0]?.message ?? "Invalid message payload.",
        },
      };
    }

    const envelope = parsed.data;
    if (envelope.kind === "PING") {
      return { directReply: { type: "PONG", ts: envelope.ts } };
    }

    if (envelope.kind === "CHAT") {
      const player = this.snapshot.state.players.find((p) => p.id === playerId);
      if (!player) {
        return {
          directReply: { type: "ACTION_ERROR", code: "UNKNOWN_PLAYER", message: "Not in room." },
        };
      }
      // Sliding-window rate limit: max 5 messages per 5s
      const now = Date.now();
      const recent = (this.chatTimestamps.get(playerId) ?? []).filter((t) => now - t < 5000);
      if (recent.length >= 5) {
        return {
          directReply: {
            type: "ACTION_ERROR",
            code: "RATE_LIMITED",
            message: "You are sending messages too quickly.",
          },
        };
      }
      recent.push(now);
      this.chatTimestamps.set(playerId, recent);

      const chatMsg: ChatMessage = {
        id: envelope.messageId,
        playerId,
        nickname: player.nickname,
        text: envelope.text,
        timestamp: now,
      };
      this.snapshot = {
        ...this.snapshot,
        chatHistory: [...this.snapshot.chatHistory.slice(-(MAX_CHAT_HISTORY - 1)), chatMsg],
      };
      return { broadcastChat: chatMsg };
    }

    // ACTION handling with idempotency & version check
    if (this.snapshot.processedActionIds.includes(envelope.actionId)) {
      return {
        directReply: {
          type: "ACTION_ACK",
          actionId: envelope.actionId,
          stateVersion: this.snapshot.state.stateVersion,
        },
      };
    }

    if (
      !CONCURRENT_ACTIONS.has(envelope.action.type) &&
      envelope.expectedVersion !== this.snapshot.state.stateVersion
    ) {
      return {
        directReply: {
          type: "ACTION_ERROR",
          actionId: envelope.actionId,
          code: "STALE_STATE",
          message: "Game state changed; syncing latest state.",
        },
      };
    }

    const prevState = this.snapshot.state;
    const result = applyGameAction(this.snapshot.state, playerId, envelope.action, {
      idGen: () => crypto.randomUUID(),
      rng: secureRandom,
    });

    if (!result.ok) {
      return {
        directReply: {
          type: "ACTION_ERROR",
          actionId: envelope.actionId,
          code: result.code,
          message: result.message,
        },
      };
    }

    const removedPlayerId = prevState.players.find(
      (p) => !result.state.players.some((q) => q.id === p.id),
    )?.id;

    this.snapshot = {
      ...this.snapshot,
      state: result.state,
      tokens: removedPlayerId
        ? Object.fromEntries(
            Object.entries(this.snapshot.tokens).filter(([, id]) => id !== removedPlayerId),
          )
        : this.snapshot.tokens,
      processedActionIds: [
        ...this.snapshot.processedActionIds.slice(-(MAX_ACTION_IDS - 1)),
        envelope.actionId,
      ],
    };

    return {
      directReply: {
        type: "ACTION_ACK",
        actionId: envelope.actionId,
        stateVersion: result.state.stateVersion,
      },
      broadcastState: true,
      gameStarted: envelope.action.type === "START_GAME",
      gameEnded: prevState.phase !== "GAME_OVER" && result.state.phase === "GAME_OVER",
      roomChanged:
        envelope.action.type === "UPDATE_SETTINGS" || envelope.action.type === "PLAY_AGAIN",
      abortedGame: envelope.action.type === "ABORT_GAME" ? prevState : undefined,
      removedPlayerId,
    };
  }
}
