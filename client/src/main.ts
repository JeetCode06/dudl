import "./style.css";
import {
  ACK_TIMEOUT_MS,
  NICKNAME_RULES,
  ROOM_CODE_RULES,
  normalizeNickname,
  normalizeRoomCode,
  type JoinedRoomAck,
  type RoomState,
} from "@dudl/shared";
import { DrawingBoard } from "./canvas/board";
import { syncBoardWithServer } from "./canvas/sync";
import { byId } from "./dom";
import { socket } from "./socket";
import { loadNickname, saveNickname } from "./storage";
import { setConnectionState } from "./views/connection";
import {
  bindLobby,
  hideLobby,
  prefillLobby,
  setLobbyBusy,
  setLobbyError,
  setLobbyOnline,
  showLobby,
} from "./views/lobby";
import { bindRoom, hideRoom, renderRoom, showRoom } from "./views/room";
import { bindToolbar } from "./views/toolbar";

interface Session {
  playerId: string;
  roomCode: string;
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

function enterRoom(playerId: string, state: RoomState): void {
  session = { playerId, roomCode: state.code };
  setRoomInUrl(state.code);
  hideLobby();
  showRoom(state, playerId);
}

function exitRoom(message?: string): void {
  session = null;
  setRoomInUrl(null);
  board.clear();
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
  if (session && state.code === session.roomCode) renderRoom(state, session.playerId);
});

// Initial view: prefill from saved nickname and ?room= invite link.
const params = new URLSearchParams(window.location.search);
prefillLobby({
  nickname: loadNickname(),
  code: normalizeRoomCode(params.get("room")) ?? undefined,
});
setLobbyOnline(socket.connected);
showLobby();
