import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { MAX_PLAYERS_PER_ROOM, MAX_SPECTATORS_PER_ROOM } from "@dudl/shared";
import { RoomManager } from "./rooms";

const noHooks = () => ({
  onStateChanged() {},
  onSecret() {},
  onCanvasCleared() {},
  onChatMessage() {},
});

describe("RoomManager seats", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
  afterEach(() => mock.timers.reset());

  function twoPlayers() {
    const rooms = new RoomManager(noHooks);
    const { room, player: alice } = rooms.create("s-alice", "Alice");
    const joined = rooms.join(room.code, "s-bob", "Bob");
    assert.ok(joined.ok);
    return { rooms, room, alice, bob: joined.player };
  }

  test("every player gets a distinct secret token that is not in the public state", () => {
    const { rooms, room, alice, bob } = twoPlayers();
    assert.ok(alice.token.length >= 20 && alice.token !== bob.token);
    assert.ok(!JSON.stringify(rooms.toState(room)).includes(alice.token));
  });

  test("a disconnected player keeps their seat and score, and can reclaim it with the token", () => {
    const { rooms, room, bob } = twoPlayers();
    bob.score = 450;
    let expired = false;
    rooms.disconnect(room.code, bob.id, 30_000, () => (expired = true));
    assert.equal(rooms.toState(room).players.find((p) => p.id === bob.id)?.connected, false);

    mock.timers.tick(20_000);
    const result = rooms.reconnect(room.code, bob.token, "s-bob-2");
    assert.ok(result.ok);
    assert.equal(result.player.id, bob.id);
    assert.equal(result.player.score, 450);
    assert.equal(result.player.socketId, "s-bob-2");

    mock.timers.tick(60_000);
    assert.equal(expired, false, "grace timer cancelled on reconnect");
  });

  test("the grace period expiring calls back so the player can be removed", () => {
    const { rooms, room, bob } = twoPlayers();
    let expired = false;
    rooms.disconnect(room.code, bob.id, 30_000, () => (expired = true));
    mock.timers.tick(30_000);
    assert.equal(expired, true);
  });

  test("a wrong token or unknown room cannot reclaim a seat", () => {
    const { rooms, room, bob } = twoPlayers();
    rooms.disconnect(room.code, bob.id, 30_000, () => {});
    assert.equal(rooms.reconnect(room.code, "guess", "x").ok, false);
    assert.equal(rooms.reconnect("ZZZZZZ", bob.token, "x").ok, false);
  });

  test("host passes to a connected player when the host disconnects", () => {
    const { rooms, room, alice, bob } = twoPlayers();
    rooms.disconnect(room.code, alice.id, 30_000, () => {});
    assert.equal(room.hostId, bob.id);
  });

  test("host can only be transferred to a connected player", () => {
    const { rooms, room, alice, bob } = twoPlayers();
    rooms.disconnect(room.code, bob.id, 30_000, () => {});
    assert.equal(rooms.transferHost(room, bob.id), false);
    rooms.reconnect(room.code, bob.token, "s-bob-2");
    assert.equal(rooms.transferHost(room, bob.id), true);
    assert.equal(room.hostId, bob.id);
    assert.equal(rooms.transferHost(room, "nobody"), false);
    assert.notEqual(room.hostId, alice.id);
  });
});

describe("RoomManager roles", () => {
  test("spectators can join a room that is full of players", () => {
    const rooms = new RoomManager(noHooks);
    const { room } = rooms.create("s-0", "P0");
    for (let i = 1; i < MAX_PLAYERS_PER_ROOM; i++) assert.ok(rooms.join(room.code, `s-${i}`, `P${i}`).ok);

    const refused = rooms.join(room.code, "s-x", "Late");
    assert.ok(!refused.ok && /full/.test(refused.error));
    const watcher = rooms.join(room.code, "s-x", "Late", "spectator");
    assert.ok(watcher.ok);
    assert.equal(rooms.toState(room).players.find((p) => p.nickname === "Late")?.role, "spectator");

    // A full room cannot take another player, so the spectator cannot switch.
    assert.match(rooms.setRole(room, watcher.player.id, "player") ?? "", /full/);
  });

  test("spectators are capped separately", () => {
    const rooms = new RoomManager(noHooks);
    const { room } = rooms.create("s-0", "Host");
    for (let i = 0; i < MAX_SPECTATORS_PER_ROOM; i++) {
      assert.ok(rooms.join(room.code, `s-w${i}`, `W${i}`, "spectator").ok);
    }
    assert.ok(!rooms.join(room.code, "s-extra", "Extra", "spectator").ok);
    assert.ok(rooms.join(room.code, "s-p", "Player").ok);
  });

  test("the host role prefers a connected player over a spectator", () => {
    const rooms = new RoomManager(noHooks);
    const { room, player: host } = rooms.create("s-h", "Host");
    const watcher = rooms.join(room.code, "s-w", "Watcher", "spectator");
    const bob = rooms.join(room.code, "s-b", "Bob");
    assert.ok(watcher.ok && bob.ok);
    rooms.leave(room.code, host.id);
    assert.equal(room.hostId, bob.player.id);
  });

  test("public listings count players and spectators separately", () => {
    const rooms = new RoomManager(noHooks);
    const { room } = rooms.create("s-h", "Host");
    room.game.updateSettings({ isPublic: true });
    rooms.join(room.code, "s-w", "Watcher", "spectator");
    const [listed] = rooms.listPublic();
    assert.equal(listed?.playerCount, 1);
    assert.equal(listed?.spectatorCount, 1);
  });
});
