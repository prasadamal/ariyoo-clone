import { Request, Response, NextFunction } from 'express';
import { createHmac } from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { prisma } from '../prisma.js';

export interface AuthRequest extends Request {
  user?: { userId: number; email: string };
}

type TokenPayload = { userId: number; email: string; exp: number; pw?: string };

/** Changes when the password does, so changing it signs out every other device. Says nothing about the password. */
const passwordMark = (passwordHash: string) => createHmac('sha256', config.jwtSecret).update(passwordHash).digest('base64url').slice(0, 16);

/** True while the account behind a token still exists, is not suspended and has the password it signed in with. */
export async function isActiveSession({ userId, pw }: Pick<TokenPayload, 'userId' | 'pw'>): Promise<boolean> {
  const account = await prisma.user.findUnique({ where: { id: userId }, select: { suspendedAt: true, passwordHash: true } });
  if (!account || account.suspendedAt) return false;
  // Tokens from before this check carry no mark; they run out within 7 days.
  return pw === undefined || pw === passwordMark(account.passwordHash);
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ message: 'No token' });
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  let payload: TokenPayload;
  try {
    payload = verifyToken(token);
  } catch {
    return res.status(401).json({ message: 'Invalid token' });
  }
  // A token outlives the account by up to 7 days, so deleted and suspended members and changed passwords are checked here.
  if (!(await isActiveSession(payload))) return res.status(401).json({ message: 'Session ended' });
  req.user = { userId: payload.userId, email: payload.email };
  next();
}

export function verifyToken(token: unknown): TokenPayload {
  if (typeof token !== 'string') throw new Error('Invalid token');
  const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  if (typeof payload === 'string' || !Number.isSafeInteger(payload.userId) || payload.userId <= 0 ||
      typeof payload.email !== 'string' || typeof payload.exp !== 'number' ||
      (payload.pw !== undefined && typeof payload.pw !== 'string')) throw new Error('Invalid token');
  return { userId: payload.userId, email: payload.email, exp: payload.exp, pw: payload.pw };
}

export function signToken(user: { id: number; email: string; passwordHash: string }): string {
  return jwt.sign({ userId: user.id, email: user.email, pw: passwordMark(user.passwordHash) }, config.jwtSecret, { expiresIn: '7d' });
}
