import "./style.css";
import {
  ACK_TIMEOUT_MS,
  NICKNAME_RULES,
  ROOM_CODE_RULES,
  normalizeNickname,
  normalizeRoomCode,
  type GameSecret,
  type JoinedRoomAck,
  type RoomState,
} from "@dudl/shared";
import { DrawingBoard } from "./canvas/board";
import { syncBoardWithServer } from "./canvas/sync";
import { byId } from "./dom";
import { socket } from "./socket";
import { loadNickname, saveNickname } from "./storage";
import { appendChatMessage, bindChat, clearChat, updateChatInput } from "./views/chat";
import { setConnectionState } from "./views/connection";
import { bindGame, renderGame, resetGameView, setGameError } from "./views/game";
import {
  bindLobby,
  hideLobby,
  prefillLobby,
  renderPublicRooms,
  setLobbyBusy,
  setLobbyError,
  setLobbyOnline,
  showLobby,
} from "./views/lobby";
import { bindRoom, hideRoom, renderRoom, showRoom } from "./views/room";
import { bindToolbar } from "./views/toolbar";

interface Session {
  playerId: string;
  state: RoomState;
  /** Private information for the current drawer (word choices or the word). */
  secret: GameSecret | null;
}

let session: Session | null = null;

const board = new DrawingBoard(byId<HTMLCanvasElement>("board"));
bindToolbar(board);
syncBoardWithServer(board, socket);

function setRoomInUrl(code: string | null): void {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set("room", code);
  else url.searchParams.delete("room");
  history.replaceState(null, "", url);
}

/** Re-renders everything that depends on room or game state. */
function render(): void {
  if (!session) return;
  const { state, playerId, secret } = session;
  renderRoom(state, playerId);
  renderGame(state, playerId, secret);
  updateChatInput(state, playerId, socket.connected);
  board.setEnabled(state.game.phase === "drawing" && state.game.drawerId === playerId);
}

function enterRoom(playerId: string, state: RoomState): void {
  session = { playerId, state, secret: null };
  setRoomInUrl(state.code);
  hideLobby();
  showRoom(state, playerId);
  render();
}

function exitRoom(message?: string): void {
  session = null;
  setRoomInUrl(null);
  board.clear();
  resetGameView();
  clearChat();
  hideRoom();
  showLobby(message);
}

/** Shared handling for create/join acknowledgements. */
function handleJoinAck(err: Error | null, result: JoinedRoomAck | undefined): void {
  setLobbyBusy(false);
  if (err || !result) return setLobbyError("The server did not respond. Please try again.");
  if (!result.ok) return setLobbyError(result.error);
  enterRoom(result.playerId, result.state);
}

bindLobby({
  onCreate(rawNickname) {
    const nickname = normalizeNickname(rawNickname);
    if (!nickname) return setLobbyError(NICKNAME_RULES);

    saveNickname(nickname);
    setLobbyError(null);
    setLobbyBusy(true);
    socket.timeout(ACK_TIMEOUT_MS).emit("room:create", { nickname }, handleJoinAck);
  },

  onJoin(rawNickname, rawCode) {
    const nickname = normalizeNickname(rawNickname);
    if (!nickname) return setLobbyError(NICKNAME_RULES);
    const code = normalizeRoomCode(rawCode);
    if (!code) return setLobbyError(ROOM_CODE_RULES);

    saveNickname(nickname);
    setLobbyError(null);
    setLobbyBusy(true);
    socket.timeout(ACK_TIMEOUT_MS).emit("room:join", { nickname, code }, handleJoinAck);
  },
});

bindRoom({
  onLeave() {
    socket.emit("room:leave");
    exitRoom();
  },
});

bindGame({
  onStart() {
    socket.timeout(ACK_TIMEOUT_MS).emit("game:start", (err, result) => {
      if (err) setGameError("The server did not respond. Please try again.");
      else if (!result.ok) setGameError(result.error);
      else return;
      render();
    });
  },
  onChooseWord(index) {
    socket.emit("game:chooseWord", index);
  },
  onReturnToLobby() {
    socket.emit("game:returnToLobby");
  },
  onUpdateSettings(changes) {
    socket.emit("game:updateSettings", changes);
  },
  onSaveCustomWords(text) {
    return new Promise((resolve) => {
      socket.timeout(ACK_TIMEOUT_MS).emit("game:setCustomWords", text, (err, result) => {
        resolve(err ? { ok: false, error: "The server did not respond. Please try again." } : result);
      });
    });
  },
});

bindChat((text) => socket.emit("chat:send", text));

socket.on("chat:message", (message) => {
  if (session) appendChatMessage(message, session.playerId);
});

socket.on("rooms:public", (rooms) => renderPublicRooms(rooms));

socket.on("connect", () => {
  setConnectionState("connected");
  setLobbyOnline(true);
});

socket.on("disconnect", () => {
  setConnectionState("disconnected");
  setLobbyOnline(false);
  if (session) exitRoom("Connection to the server was lost.");
});

socket.on("connect_error", () => {
  setConnectionState("disconnected");
  setLobbyOnline(false);
});

socket.on("room:state", (state) => {
  if (!session || state.code !== session.state.code) return;
  session.state = state;
  render();
});

socket.on("game:secret", (secret) => {
  if (!session) return;
  session.secret = secret;
  render();
});

// Initial view: prefill from saved nickname and ?room= invite link.
const params = new URLSearchParams(window.location.search);
prefillLobby({
  nickname: loadNickname(),
  code: normalizeRoomCode(params.get("room")) ?? undefined,
});
setLobbyOnline(socket.connected);
showLobby();
