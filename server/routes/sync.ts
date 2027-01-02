import express from 'express';
import crypto from 'crypto';
import path from 'path';
import os from 'os';
import fs from 'fs';
import http from 'http';
import {type Request, type Response} from 'express';
import {db, getEstimatedSessionsCount, getSampleDataStatus, isProgressInferenceEnabled, md5Hex} from '../db.ts';
import {importCrosspointSessionsJsonl, ingestXteinkSession} from '../statsSync.ts';
import {getWatchStatus} from '../watcher.ts';
import {upload} from '../uploads.ts';

const router = express.Router();

function getLanAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

router.post('/api/sync/crosspoint-jsonl', upload.single('file'), (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({error: 'Please attach a CrossPoint reading_sessions.jsonl file'});
    return;
  }

  try {
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== '.jsonl') {
      if (fs.existsSync(req.file.path)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // Ignore cleanup
        }
      }
      res.status(400).json({error: 'Only CrossPoint reading_sessions.jsonl files are supported'});
      return;
    }

    const userId = req.body?.userId ? String(req.body.userId) : null;
    const deviceName = String(req.body?.deviceName || 'Xteink (CrossPoint)').trim().slice(0, 100);
    const summary = importCrosspointSessionsJsonl(req.file.path, userId, deviceName);
    res.json({success: true, summary});
  } catch (err) {
    if (fs.existsSync(req.file.path)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {
        // Ignore cleanup
      }
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to parse reading_sessions.jsonl file',
    });
  }
});

router.post('/api/sync/xteink/session', (req: Request, res: Response) => {
  const result = ingestXteinkSession(
    req.body || {},
    req.header('x-auth-user'),
    req.header('x-auth-key')
  );
  if ('error' in result) {
    res.status(result.status).json({error: result.error});
    return;
  }
  res.status(201).json(result);
});

// =========================================================================
// 5. Kosync User Management & Watch Folder Settings APIs
// =========================================================================
router.get('/api/kosync/users', (_req: Request, res: Response) => {
  const users = db
    .prepare(
      `SELECT ku.id, ku.username, ku.created_at,
              (SELECT COUNT(*) FROM sync_progress sp WHERE sp.user_id = ku.id) as synced_books,
              (SELECT COUNT(*) FROM reading_sessions rs WHERE rs.user_id = ku.id) as session_count
       FROM kosync_users ku
       ORDER BY ku.created_at ASC`
    )
    .all();
  res.json({users});
});

router.post('/api/kosync/users', (req: Request, res: Response) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '').trim();
  if (!username || !password) {
    res.status(400).json({error: 'Username and password are required'});
    return;
  }

  const existing = db.prepare('SELECT id FROM kosync_users WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({error: 'Username already exists'});
    return;
  }

  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const now = Math.floor(Date.now() / 1000);
  db.prepare(
    'INSERT INTO kosync_users (id, username, password_md5, created_at) VALUES (?, ?, ?, ?)'
  ).run(id, username, md5Hex(password), now);

  res.status(201).json({user: {id, username, created_at: now, synced_books: 0, session_count: 0}});
});

router.delete('/api/kosync/users/:id', (req: Request, res: Response) => {
  db.prepare('DELETE FROM kosync_users WHERE id = ?').run(req.params.id);
  res.json({deleted: true});
});

router.get('/api/sync/endpoints', (req: Request, res: Response) => {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol;
  const host = req.get('host') || 'localhost:3000';
  const baseUrl = `${proto}://${host}`;
  const lanIps = getLanAddresses();
  const port = Number(process.env.PORT) || 3000;

  res.json({
    baseUrl,
    lanUrls: lanIps.map((ip) => `http://${ip}:${port}`),
    opdsV2Url: `${baseUrl}/opds/v2`,
    opdsV1Url: `${baseUrl}/opds/v1`,
    kosyncServerUrl: baseUrl,
    xteinkWebhookUrl: `${baseUrl}/api/sync/xteink/session`,
    watchFolder: getWatchStatus(),
    sampleData: getSampleDataStatus(),
    progressInference: {
      enabled: isProgressInferenceEnabled(),
      estimatedSessionsCount: getEstimatedSessionsCount(),
    },
  });
});

export const syncRouter = router;
