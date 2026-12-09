import { io, Socket } from "socket.io-client";
import { SOCKET_BASE_URL } from "./api";

const socket: Socket = io(SOCKET_BASE_URL, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  transports: ["websocket", "polling"]
});

export default socket;
