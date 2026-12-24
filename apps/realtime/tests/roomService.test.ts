import { describe, expect, it } from "vitest";
import { RoomService, type StoredRoomSnapshot } from "../src/roomService.js";

describe("RoomService", () => {
  it("creates a room, authenticates tokens, and supports joining", () => {
    const svc = new RoomService();
    const created = svc.createRoom("SH-ABC12", "Amrit", { maxPlayers: 6 });

    expect(created.publicState.roomCode).toBe("SH-ABC12");
    expect(created.publicState.players).toHaveLength(1);
    expect(svc.authenticateToken(created.sessionToken)).toBe(created.playerId);
    expect(svc.authenticateToken("invalid-token")).toBeNull();

    const dup = svc.joinRoom("amrit");
    expect(dup.ok).toBe(false);

    const joined = svc.joinRoom("Player2");
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    expect(joined.publicState.players).toHaveLength(2);
    expect(svc.authenticateToken(joined.sessionToken)).toBe(joined.playerId);
  });

  it("enforces actionId idempotency and expectedVersion concurrency", () => {
    const svc = new RoomService();
    const host = svc.createRoom("SH-XYZ99", "Host");
    const p2 = svc.joinRoom("Bob");
    if (!p2.ok) throw new Error("join failed");

    const vBefore = p2.publicState.stateVersion;
    const msg = JSON.stringify({
      kind: "ACTION",
      actionId: "act-1",
      expectedVersion: vBefore,
      action: { type: "TOGGLE_READY", ready: true },
    });

    const res1 = svc.handleClientMessage(p2.playerId, msg);
    expect(res1.broadcastState).toBe(true);
    expect(res1.directReply?.type).toBe("ACTION_ACK");

    // Duplicate actionId returns ACK without re-applying
    const resDup = svc.handleClientMessage(p2.playerId, msg);
    expect(resDup.broadcastState).toBeUndefined();
    expect(resDup.directReply?.type).toBe("ACTION_ACK");

    // Stale expectedVersion returns STALE_STATE error for turn-based actions
    const staleMsg = JSON.stringify({
      kind: "ACTION",
      actionId: "act-2",
      expectedVersion: vBefore,
      action: { type: "UPDATE_SETTINGS", settings: { maxPlayers: 8 } },
    });
    const resStale = svc.handleClientMessage(host.playerId, staleMsg);
    expect(resStale.directReply?.type).toBe("ACTION_ERROR");
    if (resStale.directReply?.type === "ACTION_ERROR") {
      expect(resStale.directReply.code).toBe("STALE_STATE");
    }
  });

  it("restores full state from serialized DO SQLite snapshot and rate-limits chat", () => {
    const svc1 = new RoomService();
    const host = svc1.createRoom("SH-HIBER", "Host");

    for (let i = 0; i < 5; i++) {
      const chatRes = svc1.handleClientMessage(
        host.playerId,
        JSON.stringify({ kind: "CHAT", messageId: `m${i}`, text: `hello ${i}` }),
      );
      expect(chatRes.broadcastChat?.text).toBe(`hello ${i}`);
    }

    const rateLimited = svc1.handleClientMessage(
      host.playerId,
      JSON.stringify({ kind: "CHAT", messageId: "m6", text: "spam" }),
    );
    expect(rateLimited.directReply?.type).toBe("ACTION_ERROR");

    // Simulate DO hibernation wakeup from JSON snapshot
    const serialized = JSON.stringify(svc1.getSnapshot());
    const svc2 = new RoomService(JSON.parse(serialized) as StoredRoomSnapshot);
    expect(svc2.authenticateToken(host.sessionToken)).toBe(host.playerId);
    expect(svc2.buildSyncPacket(host.playerId)?.chatHistory).toHaveLength(5);
  });

  it("accepts simultaneous ready clicks made from the same state version", () => {
    const svc = new RoomService();
    svc.createRoom("SH-READY", "Host");
    const ids = ["A", "B", "C", "D"].map((name) => {
      const res = svc.joinRoom(name);
      if (!res.ok) throw new Error(res.message);
      return res.playerId;
    });
    const expectedVersion = svc.getSnapshot()!.state.stateVersion;
    for (const id of ids) {
      const res = svc.handleClientMessage(
        id,
        JSON.stringify({
          kind: "ACTION",
          actionId: `ready-${id}`,
          expectedVersion,
          action: { type: "TOGGLE_READY", ready: true },
        }),
      );
      expect(res.directReply?.type).toBe("ACTION_ACK");
    }
    expect(svc.getSnapshot()!.state.players.every((p) => p.isReady)).toBe(true);
  });

  it("shows players offline until their socket opens and revokes a kicked player's token", () => {
    const svc = new RoomService();
    const host = svc.createRoom("SH-KICK2", "Host");
    const guest = svc.joinRoom("Guest");
    if (!guest.ok) throw new Error(guest.message);
    expect(guest.publicState.players.map((p) => p.connected)).toEqual([false, false]);
    expect(svc.setConnected(guest.playerId, true)).toBe(true);

    const res = svc.handleClientMessage(
      host.playerId,
      JSON.stringify({
        kind: "ACTION",
        actionId: "kick",
        expectedVersion: svc.getSnapshot()!.state.stateVersion,
        action: { type: "KICK_PLAYER", targetId: guest.playerId },
      }),
    );
    expect(res.removedPlayerId).toBe(guest.playerId);
    expect(svc.authenticateToken(guest.sessionToken)).toBeNull();
    expect(svc.authenticateToken(host.sessionToken)).toBe(host.playerId);
  });

  it("rejects tokens that match built-in object properties", () => {
    const svc = new RoomService();
    svc.createRoom("SH-PROTO", "Host");
    expect(svc.authenticateToken("constructor")).toBeNull();
    expect(svc.authenticateToken("__proto__")).toBeNull();
  });
});
