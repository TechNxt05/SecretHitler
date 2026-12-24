import { createDb, gameEvents, gamePlayers, games, rooms } from "@secret-hitler/db";
import type { ServerGameState } from "@secret-hitler/game-engine";

export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;

export type RoomStatus = "WAITING" | "IN_PROGRESS" | "FINISHED" | "EXPIRED";
export type GameStatus = "IN_PROGRESS" | "COMPLETED" | "ABORTED";

type RoomRow = {
  code: string;
  status: RoomStatus;
  settings: ServerGameState["settings"];
  expiresAt: number;
};

type GameRow = Pick<
  ServerGameState,
  "gameId" | "roomCode" | "startingPlayerCount" | "winner" | "winReason" | "roundNumber"
> & {
  status: GameStatus;
  startedAt: number;
  endedAt: number | null;
  players: Array<
    Pick<
      ServerGameState["players"][number],
      "id" | "nickname" | "seatIndex" | "role" | "party" | "alive"
    >
  >;
  events: ServerGameState["events"];
};

/**
 * A self-contained write to NeonDB. Jobs are queued in the Durable Object's own storage and
 * retried until they succeed, so every write must be safe to repeat.
 */
export type SyncJob = { kind: "ROOM"; room: RoomRow } | { kind: "GAME"; game: GameRow };

export function roomJob(state: ServerGameState, status: RoomStatus, now: number): SyncJob {
  return {
    kind: "ROOM",
    room: {
      code: state.roomCode,
      status,
      settings: state.settings,
      expiresAt: status === "EXPIRED" ? now : now + ROOM_TTL_MS,
    },
  };
}

export function gameJob(state: ServerGameState, status: GameStatus, now: number): SyncJob {
  const finished = status !== "IN_PROGRESS";
  return {
    kind: "GAME",
    game: {
      gameId: state.gameId,
      roomCode: state.roomCode,
      startingPlayerCount: state.startingPlayerCount,
      winner: state.winner,
      winReason: state.winReason,
      roundNumber: state.roundNumber,
      status,
      startedAt: state.events[0]?.timestamp ?? now,
      endedAt: finished ? now : null,
      // Secret roles only leave the Durable Object once the match is over.
      players: finished
        ? state.players.map(({ id, nickname, seatIndex, role, party, alive }) => ({
            id,
            nickname,
            seatIndex,
            role,
            party,
            alive,
          }))
        : [],
      events: finished ? state.events : [],
    },
  };
}

/** Runs one job against NeonDB. Throws on failure so the caller can retry. */
export async function runSyncJob(databaseUrl: string, job: SyncJob): Promise<void> {
  const db = createDb(databaseUrl);

  if (job.kind === "ROOM") {
    const { code, status, settings, expiresAt } = job.room;
    const values = { status, settingsJson: settings, expiresAt: new Date(expiresAt) };
    await db
      .insert(rooms)
      .values({ code, ...values })
      .onConflictDoUpdate({ target: rooms.code, set: values });
    return;
  }

  const g = job.game;
  const result = {
    status: g.status,
    winner: g.winner,
    winReason: g.winReason,
    rounds: g.roundNumber,
    endedAt: g.endedAt === null ? null : new Date(g.endedAt),
  };
  const upsertGame = db
    .insert(games)
    .values({
      id: g.gameId,
      roomCode: g.roomCode,
      playerCount: g.startingPlayerCount,
      startedAt: new Date(g.startedAt),
      ...result,
    })
    .onConflictDoUpdate({ target: games.id, set: result });

  if (g.players.length === 0) {
    await upsertGame;
    return;
  }

  // One HTTP request and one transaction: all rows land or none do, and we stay far below the
  // Workers free-tier subrequest limit no matter how long the match was.
  await db.batch([
    upsertGame,
    db
      .insert(gamePlayers)
      .values(
        g.players.map((p) => ({
          gameId: g.gameId,
          playerId: p.id,
          nickname: p.nickname,
          seatIndex: p.seatIndex,
          role: p.role,
          party: p.party,
          survived: p.alive,
        })),
      )
      .onConflictDoNothing(),
    db
      .insert(gameEvents)
      .values(
        g.events.map((evt) => ({
          id: evt.id,
          gameId: g.gameId,
          seq: evt.seq,
          eventType: evt.type,
          payloadJson: evt,
          createdAt: new Date(evt.timestamp),
        })),
      )
      .onConflictDoNothing(),
  ]);
}
