import type { Server } from 'socket.io';

let io: Server | null = null;

export function attachIo(server: Server) {
  io = server;
}

export function emitSessionMessage(sessionId: number | string, payload: unknown) {
  io?.to(`session-${sessionId}`).emit('message', payload);
}

export const memberRoom = (userId: number) => `member-${userId}`;

/** Closes a member's open connections: the token is only checked when one opens, so otherwise they'd keep receiving. */
export function endConnections(userId: number) {
  io?.in(memberRoom(userId)).disconnectSockets(true);
}
