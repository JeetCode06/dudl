import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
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
