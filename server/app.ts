import express from 'express';
import {createOpdsRouter} from './opds.ts';
import {createKosyncRouter} from './kosync.ts';
import {booksRouter} from './routes/books.ts';
import {statsRouter} from './routes/stats.ts';
import {guildRouter} from './routes/guild.ts';
import {syncRouter} from './routes/sync.ts';
import {settingsRouter} from './routes/settings.ts';

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '8mb'}));

  // 1. Mount OPDS v2 (+ v1 bridge) and KOReader Kosync Protocols
  app.use('/opds', createOpdsRouter());
  const kosyncRouter = createKosyncRouter();
  app.use('/', kosyncRouter);
  app.use('/kosync', kosyncRouter);

  // 2. Library books API (search, filter, upload, update, delete, download)
  app.use(booksRouter);
  app.use(statsRouter);
  app.use(guildRouter);
  app.use(syncRouter);
  app.use(settingsRouter);

  return app;
}
