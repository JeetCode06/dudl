import "@fontsource-variable/fredoka";
import "@fontsource-variable/nunito";
import "./style.css";
import {
  ACK_TIMEOUT_MS,
  NICKNAME_NOT_ALLOWED,
  NICKNAME_RULES,
  ROOM_CODE_RULES,
  containsProfanity,
  normalizeNickname,
  normalizeRoomCode,
  type GameSecret,
  type JoinedRoomAck,
  type RemovedReason,
  type RoomState,
} from "@dudl/shared";
import { DrawingBoard } from "./canvas/board";
import { cueForChat, cueForSecond, cuesForStateChange } from "./sound/cues";
import { isMuted, playSound, setMuted, unlockAudioOnFirstGesture } from "./sound/synth";
import { syncBoardWithServer } from "./canvas/sync";
import { byId } from "./dom";
import { socket } from "./socket";
import { trackViewport } from "./viewport";
import { clearSeat, loadNickname, loadSeat, saveNickname, saveSeat, type SavedSeat } from "./storage";
import { appendChatMessage, bindChat, clearChat, updateChatInput } from "./views/chat";
import { setConnectionState } from "./views/connection";
import { bindReactions } from "./views/reactions";
import { bindGame, onCountdownSecond, renderGame, resetGameView, setGameError } from "./views/game";
import { bindLeaderboard, loadLeaderboard } from "./views/leaderboard";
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
import { bindRoom, hideRoom, renderRoom, setReconnecting, showRoom } from "./views/room";
import { bindSave } from "./views/save";
import { bindToolbar } from "./views/toolbar";

interface Session {
  playerId: string;
  token: string;
  state: RoomState;
  /** Private information for the current drawer (word choices or the word). */
  secret: GameSecret | null;
}

let session: Session | null = null;

const board = new DrawingBoard(byId<HTMLCanvasElement>("board"));
// Not named "history", which would hide the browser's window.history used below.
const drawHistory = syncBoardWithServer(board, socket);
bindToolbar(board, drawHistory);
bindSave(board, () => ({
  roomCode: session?.state.code ?? "",
  word: session?.state.game.revealedWord ?? (session?.secret?.kind === "word" ? session.secret.word : null),
}));

// Sound
const soundToggle = byId<HTMLButtonElement>("sound-toggle");
function renderSoundToggle(): void {
  const muted = isMuted();
  soundToggle.setAttribute("aria-pressed", String(muted));
  soundToggle.title = muted ? "Unmute sounds" : "Mute sounds";
  soundToggle.setAttribute("aria-label", soundToggle.title);
}
soundToggle.addEventListener("click", () => {
  setMuted(!isMuted());
  renderSoundToggle();
});
renderSoundToggle();
unlockAudioOnFirstGesture();
trackViewport();
bindReactions((reaction) => socket.emit("game:react", reaction));
onCountdownSecond((seconds) => {
  const cue = cueForSecond(session?.state ?? null, seconds);
  if (cue) playSound(cue);
});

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
  const online = socket.connected;
  renderRoom(state, playerId);
  renderGame(state, playerId, secret);
  updateChatInput(state, playerId, online);
  board.setEnabled(online && state.game.phase === "drawing" && state.game.drawerId === playerId);
}

function enterRoom(playerId: string, token: string, state: RoomState): void {
  const sameRoom = session?.state.code === state.code;
  session = { playerId, token, state, secret: null };
  saveSeat({ code: state.code, token });
  setRoomInUrl(state.code);
  setReconnecting(false);
  hideLobby();
  if (!sameRoom) clearChat();
  showRoom(state, playerId);
  render();
}

function exitRoom(message?: string): void {
  session = null;
  clearSeat();
  setRoomInUrl(null);
  board.clear();
  resetGameView();
  clearChat();
  hideRoom();
  showLobby(message);
  void loadLeaderboard();
}

/** Shared handling for create/join acknowledgements. */
function handleJoinAck(err: Error | null, result: JoinedRoomAck | undefined): void {
  setLobbyBusy(false);
  if (err || !result) return setLobbyError("The server did not respond. Please try again.");
  if (!result.ok) return setLobbyError(result.error);
  enterRoom(result.playerId, result.token, result.state);
}

/** Reclaims a held seat after a refresh or a dropped connection. */
function rejoin(seat: SavedSeat): void {
  setLobbyBusy(true);
  socket.timeout(ACK_TIMEOUT_MS).emit("room:rejoin", seat, (err, result) => {
    setLobbyBusy(false);
    if (err) {
      // No reply: retry while connected; otherwise the next "connect" retries.
      if (socket.connected) rejoin(seat);
      return;
    }
    if (result.ok) enterRoom(result.playerId, result.token, result.state);
    else exitRoom(result.error);
  });
}

bindLobby({
  onCreate(rawNickname) {
    const nickname = normalizeNickname(rawNickname);
    if (!nickname) return setLobbyError(NICKNAME_RULES);
    if (containsProfanity(nickname)) return setLobbyError(NICKNAME_NOT_ALLOWED);

    saveNickname(nickname);
    setLobbyError(null);
    setLobbyBusy(true);
    socket.timeout(ACK_TIMEOUT_MS).emit("room:create", { nickname }, handleJoinAck);
  },

  onJoin(rawNickname, rawCode, spectate = false) {
    const nickname = normalizeNickname(rawNickname);
    if (!nickname) return setLobbyError(NICKNAME_RULES);
    if (containsProfanity(nickname)) return setLobbyError(NICKNAME_NOT_ALLOWED);
    const code = normalizeRoomCode(rawCode);
    if (!code) return setLobbyError(ROOM_CODE_RULES);

    saveNickname(nickname);
    setLobbyError(null);
    setLobbyBusy(true);
    socket.timeout(ACK_TIMEOUT_MS).emit("room:join", { nickname, code, spectate }, handleJoinAck);
  },
});

bindRoom({
  onLeave() {
    socket.emit("room:leave");
    exitRoom();
  },
  onKick(playerId) {
    socket.emit("room:kick", playerId);
  },
  onMakeHost(playerId) {
    socket.emit("room:transferHost", playerId);
  },
  onSetRole(role) {
    socket.timeout(ACK_TIMEOUT_MS).emit("room:setRole", role, (err, result) => {
      const error = err ? "The server did not respond. Please try again." : result.ok ? null : result.error;
      if (error && session) {
        appendChatMessage({ id: `local-${Date.now()}`, kind: "system", text: error, tone: "warning" }, session.playerId);
      }
    });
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
  if (!session) return;
  appendChatMessage(message, session.playerId);
  const cue = cueForChat(message, session.playerId);
  if (cue) playSound(cue);
});

socket.on("rooms:public", (rooms) => renderPublicRooms(rooms));

/** False until the first successful connection, while the server may still be starting. */
let hasConnected = false;

socket.on("connect", () => {
  hasConnected = true;
  setConnectionState("connected");
  setLobbyOnline(true);
  // The first load may have happened while the server was still starting.
  if (!session) void loadLeaderboard();
  // Back online: reclaim the seat this tab was in (after a dropped connection or a refresh).
  const seat = session ? { code: session.state.code, token: session.token } : loadSeat();
  if (seat) rejoin(seat);
});

socket.on("disconnect", () => {
  setConnectionState("disconnected");
  setLobbyOnline(false);
  // Keep showing the room; Socket.IO reconnects automatically and the seat is held.
  if (session) {
    setReconnecting(true);
    render();
  }
});

socket.on("connect_error", () => {
  // Until the first connection succeeds the server may just be starting up.
  setConnectionState(hasConnected ? "disconnected" : "connecting");
  setLobbyOnline(false);
});

const REMOVED_MESSAGES: Record<RemovedReason, string> = {
  kicked: "You were removed from the room by the host.",
  replaced: "This room was opened in another tab.",
};

socket.on("room:removed", (reason) => {
  if (session) exitRoom(REMOVED_MESSAGES[reason]);
});

socket.on("room:state", (state) => {
  if (!session || state.code !== session.state.code) return;
  const cues = cuesForStateChange(session.state, state, session.playerId);
  session.state = state;
  render();
  for (const cue of cues) playSound(cue);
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
bindLeaderboard();
void loadLeaderboard();
