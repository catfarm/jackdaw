import express from 'express';
import path from 'path';
import {type Request, type Response} from 'express';
import {clearEstimatedSessions, clearSampleData, getEstimatedSessionsCount, getSampleDataStatus, isProgressInferenceEnabled, seedSampleData, setSetting} from '../db.ts';
import {getWatchStatus, rescanWatchFolder, startWatchFolder} from '../watcher.ts';
import {LIBRARY_DIR} from '../paths.ts';

const router = express.Router();

router.post('/api/settings/progress-inference', (req: Request, res: Response) => {
  const enabled = Boolean(req.body?.enabled);
  setSetting('infer_sessions_from_progress', enabled ? 'true' : 'false');
  res.json({
    progressInference: {
      enabled: isProgressInferenceEnabled(),
      estimatedSessionsCount: getEstimatedSessionsCount(),
    },
  });
});

router.post('/api/settings/clear-estimated-sessions', (_req: Request, res: Response) => {
  const removed = clearEstimatedSessions();
  res.json({
    removed,
    progressInference: {
      enabled: isProgressInferenceEnabled(),
      estimatedSessionsCount: getEstimatedSessionsCount(),
    },
  });
});

router.post('/api/settings/clear-sample-data', (req: Request, res: Response) => {
  const removeDemoUser = Boolean(req.body?.removeDemoUser);
  const result = clearSampleData(removeDemoUser);
  res.json({result, sampleData: getSampleDataStatus()});
});

router.post('/api/settings/seed-sample-data', (_req: Request, res: Response) => {
  const result = seedSampleData();
  res.json({result, sampleData: getSampleDataStatus()});
});

router.post('/api/settings/watch-folder/rescan', (_req: Request, res: Response) => {
  const result = rescanWatchFolder();
  res.json({result, status: getWatchStatus()});
});

router.post('/api/settings/watch-folder', async (req: Request, res: Response) => {
  const folderPath = String(req.body?.watchDir || '').trim();
  if (!folderPath) {
    res.status(400).json({error: 'watchDir is required'});
    return;
  }
  const resolved = path.resolve(folderPath);
  const allowedBase = path.resolve(process.cwd());
  if (!resolved.startsWith(allowedBase + path.sep)) {
    res.status(400).json({error: 'Watch folder must be a subdirectory inside the server workspace'});
    return;
  }
  if (resolved === LIBRARY_DIR || resolved.startsWith(LIBRARY_DIR + path.sep)) {
    res.status(400).json({error: 'Watch folder cannot overlap the managed upload library directory'});
    return;
  }
  const status = await startWatchFolder(resolved);
  res.json({status});
});

export const settingsRouter = router;
