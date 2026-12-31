import type { NextFunction, Request, Response } from 'express';
import { type AuthenticatedCloudUser, verifySessionToken } from '../db/authRepo.ts';

export interface AuthRequest extends Request {
  user?: AuthenticatedCloudUser;
  sessionId?: number;
  sessionTokenHash?: string;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in required to access Kosh Cloud.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Sign in required: missing session token.' });
    return;
  }

  try {
    const verified = await verifySessionToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    req.user = verified.user;
    req.sessionId = verified.sessionId;
    req.sessionTokenHash = verified.tokenHash;
    next();
  } catch (error) {
    console.error('Error verifying session token:', error);
    res.status(500).json({ error: 'Unable to verify session right now. Please try again.' });
  }
};
