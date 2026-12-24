import { z } from "zod";
import { RoomSettingsSchema, VoteChoiceSchema } from "./game.js";

export const GameActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("TOGGLE_READY"),
    ready: z.boolean(),
  }),
  z.object({
    type: z.literal("UPDATE_SETTINGS"),
    settings: RoomSettingsSchema.partial(),
  }),
  z.object({
    type: z.literal("START_GAME"),
  }),
  z.object({
    type: z.literal("ACKNOWLEDGE_IDENTITY"),
  }),
  z.object({
    type: z.literal("NOMINATE_CHANCELLOR"),
    chancellorId: z.string().min(1),
  }),
  z.object({
    type: z.literal("SUBMIT_VOTE"),
    vote: VoteChoiceSchema,
  }),
  z.object({
    type: z.literal("PRESIDENT_DISCARD_POLICY"),
    discardIndex: z.number().int().min(0).max(2),
  }),
  z.object({
    type: z.literal("CHANCELLOR_ENACT_POLICY"),
    enactIndex: z.number().int().min(0).max(1),
  }),
  z.object({
    type: z.literal("CHANCELLOR_REQUEST_VETO"),
  }),
  z.object({
    type: z.literal("PRESIDENT_RESPOND_VETO"),
    accept: z.boolean(),
  }),
  z.object({
    type: z.literal("INVESTIGATE_PLAYER"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("ACKNOWLEDGE_INVESTIGATION"),
  }),
  z.object({
    type: z.literal("CALL_SPECIAL_ELECTION"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("ACKNOWLEDGE_POLICY_PEEK"),
  }),
  z.object({
    type: z.literal("EXECUTE_PLAYER"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PLAY_AGAIN"),
  }),
  z.object({
    type: z.literal("LEAVE_ROOM"),
  }),
  z.object({
    type: z.literal("KICK_PLAYER"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("ABORT_GAME"),
  }),
]);
export type GameAction = z.infer<typeof GameActionSchema>;

export const ClientEnvelopeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("ACTION"),
    actionId: z.string().min(1).max(64),
    expectedVersion: z.number().int().nonnegative(),
    action: GameActionSchema,
  }),
  z.object({
    kind: z.literal("CHAT"),
    messageId: z.string().min(1).max(64),
    text: z.string().trim().min(1).max(500),
  }),
  z.object({
    kind: z.literal("PING"),
    ts: z.number(),
  }),
]);
export type ClientEnvelope = z.infer<typeof ClientEnvelopeSchema>;

export interface ChatMessage {
  id: string;
  playerId: string;
  nickname: string;
  text: string;
  timestamp: number;
}
