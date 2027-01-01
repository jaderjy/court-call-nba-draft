import { io, Socket } from 'socket.io-client';
import { getOrCreateClientId } from './challengeLink';

let socketInstance: Socket | null = null;
let socketUserId: string | null | undefined; // the account the server saw at connect
let pageUserId: string | null | undefined; // the account this page is signed in to
let reconnectedFor: string | null | undefined;

/**
 * The server reads the login cookie only while a socket connects. Reconnect once when that misses a login,
 * a logout or a refreshed session, so finished drafts land on the right account.
 */
export function syncSocketIdentity(userId = pageUserId) {
  pageUserId = userId;
  if (!socketInstance || pageUserId === undefined || socketUserId === undefined) return;
  if (pageUserId === socketUserId) {
    reconnectedFor = undefined;
    return;
  }
  if (reconnectedFor === pageUserId) return;
  reconnectedFor = pageUserId;
  socketUserId = undefined;
  socketInstance.disconnect().connect();
}

export function getSocket(): Socket {
  if (!socketInstance) {
    // Prefer direct WebSocket upgrade first (saves 1–2 polling RTTs on Singapore -> us-central1),
    // falling back to HTTP long-polling if a network proxy blocks WebSocket upgrades.
    socketInstance = io({
      autoConnect: true,
      transports: ['websocket', 'polling'],
      auth: { presenceId: getOrCreateClientId() },
      reconnectionAttempts: 20,
      reconnectionDelay: 600,
    });
    socketInstance.on('auth:identity', ({ userId }: { userId: string | null }) => {
      socketUserId = userId;
      syncSocketIdentity();
    });
  }
  return socketInstance;
}

export function waitForConnection() {
  const socket = getSocket();
  if (socket.connected) return Promise.resolve();
  if (!socket.active) socket.connect();
  // 5s budget covers high-latency regions + brief Cloud Run container warm-up without hanging forever.
  return new Promise<void>(resolve => {
    const ready = () => {
      window.clearTimeout(timeout);
      socket.off('connect', ready);
      resolve();
    };
    const timeout = window.setTimeout(ready, 5000);
    socket.once('connect', ready);
  });
}

export async function emitAck<T = Record<string, unknown>>(
  event: string,
  payload: Record<string, unknown> = {}
): Promise<{ ok: boolean; error?: string } & T> {
  const socket = getSocket();
  const failure = (error: string) => ({ ok: false, error }) as { ok: boolean; error: string } & T;
  if (!socket.connected && (event === 'room:create' || event === 'room:join' || event === 'queue:join')) {
    await waitForConnection();
  }
  if (!socket.connected) return failure('You are offline. Reconnect and try again.');
  try {
    // 8s ack timeout avoids false failures on ~250ms+ RTT links while still failing cleanly on drops.
    const response = await socket.timeout(8000).emitWithAck(event, payload);
    return response || failure('The server returned no response.');
  } catch {
    return failure('The server did not confirm this action. Check the room before retrying.');
  }
}
