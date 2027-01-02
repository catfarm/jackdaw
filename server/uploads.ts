import crypto from 'crypto';
import multer from 'multer';
import {TMP_DIR, sanitizeFilename} from './paths.ts';

// Multer storage for uploaded ebooks and CrossPoint JSONL session files
export const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, TMP_DIR),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${sanitizeFilename(file.originalname)}`;
    cb(null, unique);
  },
});
export const upload = multer({
  storage: uploadStorage,
  limits: {fileSize: 250 * 1024 * 1024}, // 250 MB max per file
});

export const coverUpload = multer({
  storage: uploadStorage,
  limits: {fileSize: 15 * 1024 * 1024}, // 15 MB max per cover image
});
