import {type Request, type Response} from 'express';
import {db, md5Hex} from '../db.ts';
import {type KosyncUserRow} from './types.ts';
import {timingSafeHexEqual} from './utils.ts';

export function authenticateKosyncRequest(req: Request): KosyncUserRow | null {
  const username = String(req.header('x-auth-user') || '').trim();
  const authKey = String(req.header('x-auth-key') || '').trim();
  if (!username || !authKey) return null;

  const user = db
    .prepare(
      `SELECT id, username, password_md5, created_at
       FROM kosync_users
       WHERE username = ? OR lower(username) = lower(?)
       ORDER BY CASE WHEN username = ? THEN 0 ELSE 1 END
       LIMIT 1`
    )
    .get(username, username, username) as KosyncUserRow | undefined;
  if (!user) return null;

  const candidateMd5 = /^[a-f0-9]{32}$/i.test(authKey) ? authKey.toLowerCase() : md5Hex(authKey);
  if (!timingSafeHexEqual(candidateMd5, user.password_md5)) {
    return null;
  }
  return user;
}
