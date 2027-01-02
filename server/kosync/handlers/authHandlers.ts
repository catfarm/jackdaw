import {type Request, type Response} from 'express';
import {authenticateKosyncRequest} from '../auth.ts';

export const handleUserAuth = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }
  res.json({authorized: 'OK', ok: true, username: user.username, counter_ids: 1});
};
