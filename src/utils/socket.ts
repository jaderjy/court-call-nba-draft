import { io, Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      autoConnect: true,
      reconnectionAttempts: 20,
      reconnectionDelay: 600,
    });
  }
  return socketInstance;
}

export function emitAck<T = Record<string, unknown>>(
  event: string,
  payload: Record<string, unknown> = {}
): Promise<{ ok: boolean; error?: string } & T> {
  const socket = getSocket();
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: { ok: boolean; error?: string } & T) => {
      resolve(res || { ok: false, error: 'No response from server.' } as { ok: boolean; error?: string } & T);
    });
  });
}
