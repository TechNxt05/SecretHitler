import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const rooms = pgTable("rooms", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  /** WAITING | IN_PROGRESS | FINISHED | EXPIRED */
  status: text("status").notNull().default("WAITING"),
  settingsJson: jsonb("settings_json").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const games = pgTable("games", {
  id: text("id").primaryKey(),
  roomCode: text("room_code").notNull(),
  /** IN_PROGRESS | COMPLETED | ABORTED */
  status: text("status").notNull().default("IN_PROGRESS"),
  playerCount: integer("player_count").notNull(),
  winner: text("winner"),
  winReason: text("win_reason"),
  rounds: integer("rounds").notNull().default(0),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});

export const gamePlayers = pgTable("game_players", {
  id: uuid("id").defaultRandom().primaryKey(),
  gameId: text("game_id")
    .notNull()
    .references(() => games.id, { onDelete: "cascade" }),
  playerId: text("player_id").notNull(),
  nickname: text("nickname").notNull(),
  seatIndex: integer("seat_index").notNull(),
  role: text("role"),
  party: text("party"),
  survived: boolean("survived").notNull().default(true),
}, (t) => [uniqueIndex("game_players_game_player_uq").on(t.gameId, t.playerId)]);

export const gameEvents = pgTable("game_events", {
  id: text("id").primaryKey(),
  gameId: text("game_id")
    .notNull()
    .references(() => games.id, { onDelete: "cascade" }),
  seq: integer("seq").notNull(),
  eventType: text("event_type").notNull(),
  payloadJson: jsonb("payload_json").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("game_events_game_seq_uq").on(t.gameId, t.seq)]);
