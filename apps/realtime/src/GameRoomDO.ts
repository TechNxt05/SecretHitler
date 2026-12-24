import { DurableObject } from "cloudflare:workers";
import {
  RoomSettingsSchema,
  WS_CLOSE_INVALID_SESSION,
  WS_CLOSE_REMOVED,
  WS_CLOSE_ROOM_NOT_FOUND,
  WS_PING,
  WS_PONG,
} from "@secret-hitler/shared-types";
import { z } from "zod";
import { gameJob, ROOM_TTL_MS, roomJob, runSyncJob, type SyncJob } from "./persistence.js";
import { RoomService, type ServerPacket, type StoredRoomSnapshot } from "./roomService.js";

export interface Env {
  GAME_ROOMS: DurableObjectNamespace<GameRoomDO>;
  DATABASE_URL?: string;
  ALLOWED_ORIGIN?: string;
}

const CreateRoomBodySchema = z.object({
  roomCode: z.string().min(4).max(16),
  nickname: z.string().trim().min(1).max(24),
  settings: RoomSettingsSchema.partial().optional(),
});

const JoinRoomBodySchema = z.object({
  nickname: z.string().trim().min(1).max(24),
});

const RETRY_BASE_MS = 15_000;
const RETRY_MAX_MS = 60 * 60 * 1000;

export class GameRoomDO extends DurableObject<Env> {
  private service = new RoomService(null);
  private flushing = false;
  /** Set when connection flags were corrected on wake-up and clients have not been told yet. */
  private pendingBroadcast = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alives are answered by the runtime so idle rooms can hibernate for free.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(WS_PING, WS_PONG));

    // Tables are created with the room, so probing an unknown code never allocates storage.
    if (!this.hasTables()) return;
    const row = this.ctx.storage.sql
      .exec<{ payload: string }>("SELECT payload FROM room_snapshot WHERE id = 1;")
      .toArray()[0];
    if (!row) return;
    this.service = new RoomService(JSON.parse(row.payload) as StoredRoomSnapshot);
    this.pendingBroadcast = this.service.reconcileConnections(
      (playerId) => this.ctx.getWebSockets(playerId).length > 0,
    );
  }

  private hasTables(): boolean {
    return (
      this.ctx.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'room_snapshot';")
        .toArray().length > 0
    );
  }

  private createTables(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_snapshot (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        payload TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt_at INTEGER NOT NULL DEFAULT 0
      );
    `);
  }

  private saveSnapshot(): void {
    this.service.touch(Date.now());
    const snap = this.service.getSnapshot();
    if (!snap) return;
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO room_snapshot (id, payload) VALUES (1, ?);",
      JSON.stringify(snap),
    );
  }

  /** A socket that is closing throws on send; that must not stop delivery to everyone else. */
  private send(ws: WebSocket, raw: string): void {
    try {
      ws.send(raw);
    } catch {
      // The close handler updates this player's connection state.
    }
  }

  private broadcastPersonalizedSync(): void {
    this.pendingBroadcast = false;
    for (const ws of this.ctx.getWebSockets()) {
      const playerId = this.ctx.getTags(ws)[0];
      if (!playerId) continue;
      const packet = this.service.buildSyncPacket(playerId);
      if (packet) this.send(ws, JSON.stringify(packet));
    }
  }

  private broadcastPacket(packet: ServerPacket): void {
    const raw = JSON.stringify(packet);
    for (const ws of this.ctx.getWebSockets()) this.send(ws, raw);
  }

  // --- NeonDB sync -----------------------------------------------------------------------------

  /** Queues writes in the same storage transaction as the game state, then delivers them. */
  private enqueueSync(...jobs: SyncJob[]): void {
    if (!this.env.DATABASE_URL) return;
    for (const job of jobs) {
      this.ctx.storage.sql.exec("INSERT INTO outbox (payload) VALUES (?);", JSON.stringify(job));
    }
    this.ctx.waitUntil(this.flushOutbox());
  }

  /** Delivers queued writes in order; a failure backs off and is retried from the alarm. */
  private async flushOutbox(): Promise<void> {
    const databaseUrl = this.env.DATABASE_URL;
    if (!databaseUrl || this.flushing) return;
    this.flushing = true;
    try {
      for (;;) {
        const row = this.ctx.storage.sql
          .exec<{ id: number; payload: string; attempts: number; next_attempt_at: number }>(
            "SELECT id, payload, attempts, next_attempt_at FROM outbox ORDER BY id LIMIT 1;",
          )
          .toArray()[0];
        if (!row || row.next_attempt_at > Date.now()) break;
        try {
          await runSyncJob(databaseUrl, JSON.parse(row.payload) as SyncJob);
          this.ctx.storage.sql.exec("DELETE FROM outbox WHERE id = ?;", row.id);
        } catch (err) {
          const delay = Math.min(RETRY_BASE_MS * 2 ** row.attempts, RETRY_MAX_MS);
          console.error(`NeonDB sync failed (attempt ${row.attempts + 1}), retry in ${delay}ms:`, err);
          this.ctx.storage.sql.exec(
            "UPDATE outbox SET attempts = attempts + 1, next_attempt_at = ? WHERE id = ?;",
            Date.now() + delay,
            row.id,
          );
          break;
        }
      }
    } finally {
      this.flushing = false;
    }
    await this.scheduleAlarm();
  }

  // --- Alarm: host handover, sync retries, cleanup ---------------------------------------------

  private async scheduleAlarm(): Promise<void> {
    const snap = this.service.getSnapshot();
    if (!snap) return;
    const due = [Math.max(snap.lastActivityAt + ROOM_TTL_MS, Date.now() + 60_000)];
    const handoverAt = this.service.hostHandoverAt();
    if (handoverAt !== null) due.push(handoverAt);
    const retry = this.ctx.storage.sql
      .exec<{ at: number | null }>(
        "SELECT next_attempt_at AS at FROM outbox ORDER BY id LIMIT 1;",
      )
      .toArray()[0];
    if (retry?.at) due.push(retry.at);

    const next = Math.min(...due);
    const current = await this.ctx.storage.getAlarm();
    // An alarm that fires early just reschedules itself, so only ever pull it earlier.
    if (current === null || next < current) await this.ctx.storage.setAlarm(next);
  }

  async alarm(): Promise<void> {
    const snap = this.service.getSnapshot();
    if (!snap) return;
    const now = Date.now();

    if (now >= snap.lastActivityAt + ROOM_TTL_MS && this.ctx.getWebSockets().length === 0) {
      this.enqueueExpiry(now);
      await this.flushOutbox();
      await this.ctx.storage.deleteAll();
      await this.ctx.storage.deleteAlarm();
      this.service = new RoomService(null);
      return;
    }

    if (this.service.handOverHostIfDue(now) || this.pendingBroadcast) {
      this.saveSnapshot();
      this.broadcastPersonalizedSync();
    }
    await this.flushOutbox();
    await this.scheduleAlarm();
  }

  private enqueueExpiry(now: number): void {
    const state = this.service.getSnapshot()?.state;
    if (!state || !this.env.DATABASE_URL) return;
    const jobs: SyncJob[] = [roomJob(state, "EXPIRED", now)];
    if (state.phase !== "WAITING_LOBBY" && state.phase !== "GAME_OVER") {
      jobs.unshift(gameJob(state, "ABORTED", now));
    }
    for (const job of jobs) {
      this.ctx.storage.sql.exec("INSERT INTO outbox (payload) VALUES (?);", JSON.stringify(job));
    }
    // Last chance before the room is deleted: ignore any remaining back-off.
    this.ctx.storage.sql.exec("UPDATE outbox SET next_attempt_at = 0;");
  }

  // --- HTTP + WebSocket ------------------------------------------------------------------------

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/create") {
      const body = CreateRoomBodySchema.safeParse(await request.json().catch(() => null));
      if (!body.success) {
        return Response.json(
          { error: "INVALID_BODY", message: "Invalid nickname or room settings." },
          { status: 400 },
        );
      }
      if (this.service.getSnapshot()) {
        return Response.json({ error: "ROOM_ALREADY_EXISTS" }, { status: 409 });
      }
      const { roomCode, nickname, settings } = body.data;
      const result = this.service.createRoom(roomCode, nickname, settings);
      this.createTables();
      this.saveSnapshot();
      const state = this.service.getSnapshot()!.state;
      this.enqueueSync(roomJob(state, "WAITING", Date.now()));
      await this.scheduleAlarm();
      return Response.json(result, { status: 201 });
    }

    if (request.method === "POST" && url.pathname === "/join") {
      const body = JoinRoomBodySchema.safeParse(await request.json().catch(() => null));
      if (!body.success) {
        return Response.json(
          { error: "INVALID_BODY", message: "Nicknames must be 1–24 characters." },
          { status: 400 },
        );
      }
      const res = this.service.joinRoom(body.data.nickname);
      if (!res.ok) {
        const status = res.code === "ROOM_NOT_FOUND" ? 404 : 400;
        return Response.json({ error: res.code, message: res.message }, { status });
      }
      this.saveSnapshot();
      this.broadcastPersonalizedSync();
      return Response.json(res, { status: 200 });
    }

    if (request.method === "GET" && url.pathname === "/info") {
      const sync = this.service.buildSyncPacket("__public__");
      if (!sync) {
        return Response.json({ error: "ROOM_NOT_FOUND" }, { status: 404 });
      }
      return Response.json({ publicState: sync.publicState }, { status: 200 });
    }

    if (request.headers.get("Upgrade") === "websocket") {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];

      const playerId = this.service.authenticateToken(url.searchParams.get("token"));
      if (!playerId) {
        // Browsers cannot read a failed upgrade's status, so accept and close with a reason.
        server.accept();
        if (this.service.getSnapshot()) {
          server.close(WS_CLOSE_INVALID_SESSION, "Invalid session");
        } else {
          server.close(WS_CLOSE_ROOM_NOT_FOUND, "Room not found");
        }
        return new Response(null, { status: 101, webSocket: client });
      }

      this.ctx.acceptWebSocket(server, [playerId]);
      if (this.service.setConnected(playerId, true) || this.pendingBroadcast) {
        this.saveSnapshot();
        this.broadcastPersonalizedSync();
        await this.scheduleAlarm();
      } else {
        const sync = this.service.buildSyncPacket(playerId);
        if (sync) this.send(server, JSON.stringify(sync));
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response("Not Found", { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const playerId = this.ctx.getTags(ws)[0];
    if (!playerId) {
      ws.close(1008, "Missing player tag");
      return;
    }

    const rawText = typeof message === "string" ? message : new TextDecoder().decode(message);
    const outcome = this.service.handleClientMessage(playerId, rawText);

    if (outcome.directReply) {
      this.send(ws, JSON.stringify(outcome.directReply));
      // If stale state, immediately follow up with a fresh sync for this player
      if (
        outcome.directReply.type === "ACTION_ERROR" &&
        outcome.directReply.code === "STALE_STATE"
      ) {
        const sync = this.service.buildSyncPacket(playerId);
        if (sync) this.send(ws, JSON.stringify(sync));
      }
    }

    if (outcome.broadcastChat) {
      this.saveSnapshot();
      this.broadcastPacket({ type: "CHAT_MESSAGE", message: outcome.broadcastChat });
    }

    if (outcome.removedPlayerId) {
      for (const removed of this.ctx.getWebSockets(outcome.removedPlayerId)) {
        removed.close(WS_CLOSE_REMOVED, "Removed from room");
      }
    }

    if (outcome.broadcastState) {
      this.saveSnapshot();
      this.broadcastPersonalizedSync();
    }

    const state = this.service.getSnapshot()?.state;
    if (state) {
      const now = Date.now();
      if (outcome.gameStarted) {
        this.enqueueSync(roomJob(state, "IN_PROGRESS", now), gameJob(state, "IN_PROGRESS", now));
      } else if (outcome.gameEnded) {
        this.enqueueSync(gameJob(state, "COMPLETED", now), roomJob(state, "FINISHED", now));
      } else if (outcome.abortedGame) {
        this.enqueueSync(
          gameJob(outcome.abortedGame, "ABORTED", now),
          roomJob(state, "WAITING", now),
        );
      } else if (outcome.roomChanged) {
        this.enqueueSync(roomJob(state, "WAITING", now));
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      // 1005/1006/1015 are reserved and may not be sent.
      ws.close([1005, 1006, 1015].includes(code) ? 1000 : code, "Closing");
    } catch {
      // Already closed.
    }
    await this.markOffline(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.markOffline(ws);
  }

  private async markOffline(ws: WebSocket): Promise<void> {
    const playerId = this.ctx.getTags(ws)[0];
    if (!playerId) return;

    // Only mark disconnected if no other active socket for this player remains open
    const stillConnected = this.ctx
      .getWebSockets(playerId)
      .some((other) => other !== ws && other.readyState === WebSocket.OPEN);

    const changed = !stillConnected && this.service.setConnected(playerId, false);
    if (changed || this.pendingBroadcast) {
      this.saveSnapshot();
      this.broadcastPersonalizedSync();
      await this.scheduleAlarm();
    }
  }
}
