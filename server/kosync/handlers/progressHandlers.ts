import {type Request, type Response} from 'express';
import {db} from '../../db.ts';
import {inferDeviceType, resolveDeviceName, normalizePercentage, sanitizeSyncTimestamp} from '../utils.ts';
import {authenticateKosyncRequest} from '../auth.ts';
import {extractBookMetadata, resolveCanonicalDocument} from '../booksMatching.ts';
import {touchKosyncActivity, upsertKosyncProgress} from '../syncRecords.ts';

export const handlePutProgress = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const documentMd5 = String(req.params.document || body.document || '').trim();
  const progress = String(body.progress ?? '').trim();
  const rawPct = body.percentage;

  if (!documentMd5 || (progress === '' && rawPct === undefined)) {
    res.status(400).json({message: 'Missing required progress fields'});
    return;
  }

  const clampedPct = normalizePercentage(rawPct);
  const nowSec = Math.floor(Date.now() / 1000);
  const ts = sanitizeSyncTimestamp(body.timestamp, nowSec);
  const deviceId = String(body.device_id || '').trim().slice(0, 100);
  const ua = String(req.header('user-agent') || '');
  const device = resolveDeviceName(body.device || body.device_name, deviceId, ua);
  const deviceType = inferDeviceType(device, deviceId, ua);
  const metadata = extractBookMetadata(body);

  const positionJson =
    body.position && typeof body.position === 'object' ? JSON.stringify(body.position) : null;

  const explicitDuration =
    body.duration_seconds ?? body.reading_time ?? body.secs ?? body.duration ?? null;
  const explicitPages = body.pages_read ?? body.pages ?? null;

  const {timestampSec} = upsertKosyncProgress({
    userId: user.id,
    documentMd5,
    progress,
    percentage: clampedPct,
    positionJson,
    device,
    deviceId,
    deviceType,
    metadata,
    explicitDurationSec: explicitDuration !== null ? Number(explicitDuration) : null,
    explicitPagesRead: explicitPages !== null ? Number(explicitPages) : null,
    timestampSec: ts,
  });

  res.json({
    document: documentMd5,
    timestamp: timestampSec,
  });
};

export const handleGetDocumentProgress = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const rawDoc = String(req.params.document || '').trim();
  const documentMd5 = resolveCanonicalDocument(user.id, rawDoc) || rawDoc;
  const nowSec = Math.floor(Date.now() / 1000);
  const ua = String(req.header('user-agent') || '');
  const deviceHint = resolveDeviceName(req.header('x-device-name'), '', ua);

  touchKosyncActivity(user.id, documentMd5, deviceHint, nowSec);

  const row = db
    .prepare(
      `SELECT document_md5, progress, percentage, position_json, device, device_id, updated_at
       FROM sync_progress
       WHERE user_id = ? AND lower(document_md5) = lower(?)`
    )
    .get(user.id, documentMd5) as
    | {
        document_md5: string;
        progress: string;
        percentage: number;
        position_json: string | null;
        device: string | null;
        device_id: string | null;
        updated_at: number;
      }
    | undefined;

  if (!row) {
    res.status(404).json({message: 'Document progress not found'});
    return;
  }

  let parsedPosition: Record<string, unknown> | undefined;
  if (row.position_json) {
    try {
      parsedPosition = JSON.parse(row.position_json) as Record<string, unknown>;
    } catch {
      parsedPosition = undefined;
    }
  }

  res.json({
    document: rawDoc || row.document_md5,
    progress: row.progress,
    percentage: row.percentage,
    ...(parsedPosition ? {position: parsedPosition} : {}),
    device: row.device || 'Unknown',
    device_id: row.device_id || '',
    timestamp: row.updated_at,
  });
};
