import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import {createServer as createViteServer} from 'vite';
import {createApp} from './server/app.ts';
import {seedInitialLibraryIfNeeded} from './server/db.ts';
import {ensureAppDirectories} from './server/paths.ts';
import {startWatchFolder} from './server/watcher.ts';

dotenv.config();
ensureAppDirectories();
seedInitialLibraryIfNeeded();

const app = createApp();

async function startServer() {
  await startWatchFolder();

  const PORT = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      // Serve a WebSocket-free @vite/client shim in dev environments where HMR is disabled
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
    data: {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr
          ? {hmr: false, ws: false}
          : {hmr: {server: httpServer}, ws: {server: httpServer}}),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use('/api', (_req, res) => {
      res.status(404).json({error: 'Not found'});
    });
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/opds')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Jackdaw library server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Jackdaw server:', err);
  process.exit(1);
});
