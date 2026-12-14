import "./style.css";
import { socket } from "./socket";

function $<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
}

const statusEl = $<HTMLSpanElement>("#status");
const pingBtn = $<HTMLButtonElement>("#ping");
const logEl = $<HTMLPreElement>("#log");

function log(line: string) {
  logEl.textContent = `${new Date().toLocaleTimeString()}  ${line}\n${logEl.textContent ?? ""}`;
}

function setStatus(state: "connecting" | "connected" | "disconnected", text: string) {
  statusEl.dataset.state = state;
  statusEl.textContent = text;
  pingBtn.disabled = state !== "connected";
}

socket.on("connect", () => {
  setStatus("connected", `connected (${socket.id})`);
});

socket.on("disconnect", (reason) => {
  setStatus("disconnected", `disconnected: ${reason}`);
});

socket.on("connect_error", (err) => {
  setStatus("disconnected", `can't reach server: ${err.message}`);
});

socket.on("server:hello", ({ message }) => {
  log(`server says: ${message}`);
});

pingBtn.addEventListener("click", () => {
  const sentAt = performance.now();
  socket.emit("client:ping", () => {
    const rtt = Math.round(performance.now() - sentAt);
    log(`pong, round trip ${rtt} ms`);
  });
});
