import { io } from 'socket.io-client';
import { getToken } from '../services/api.js';

let socketInstance = null;

export function connectSocket() {
  const token = getToken();
  if (!token) return null;

  if (socketInstance) {
    socketInstance.auth = { token };
    if (!socketInstance.connected) socketInstance.connect();
    return socketInstance;
  }

  const socketUrl = import.meta.env.VITE_SOCKET_URL || undefined;
  socketInstance = io(socketUrl, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
  });

  return socketInstance;
}

export function getSocket() {
  return socketInstance;
}

export function disconnectSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
