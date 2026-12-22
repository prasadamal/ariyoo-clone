import type { Server } from 'socket.io';

let io: Server | null = null;

export function attachIo(server: Server) {
  io = server;
}

export function emitSessionMessage(sessionId: number | string, payload: unknown) {
  io?.to(`session-${sessionId}`).emit('message', payload);
}

/** Ends every live connection of one member (suspended, deleted, or their password changed). */
export function endConnections(userId: number) {
  io?.in(`user-${userId}`).disconnectSockets(true);
}
