import crypto from 'crypto';

export function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function inferDeviceType(
  deviceName: string,
  deviceId = '',
  userAgent = '',
  explicitHint = ''
): 'koreader' | 'xteink' | 'web' {
  const hint = explicitHint.toLowerCase();
  if (hint === 'koreader') return 'koreader';
  if (hint === 'xteink') return 'xteink';

  const combined = `${deviceName} ${deviceId} ${userAgent}`.toLowerCase();
  if (
    combined.includes('koreader') ||
    combined.includes('koplugin') ||
    combined.includes('kindle') ||
    combined.includes('kobo') ||
    combined.includes('pocketbook') ||
    combined.includes('onyx') ||
    combined.includes('boox') ||
    combined.includes('tolino')
  ) {
    return 'koreader';
  }
  if (
    combined.includes('xteink') ||
    combined.includes('crosspoint') ||
    combined.includes('crossink') ||
    combined.includes('esp32') ||
    /\bx[34]\b/.test(combined)
  ) {
    return 'xteink';
  }
  return 'koreader';
}

export function resolveDeviceName(
  rawDevice: unknown,
  deviceId = '',
  userAgent = '',
  defaultKind: 'koreader' | 'xteink' = 'koreader'
): string {
  const explicit = typeof rawDevice === 'string' ? rawDevice.trim() : '';
  if (explicit) return explicit.slice(0, 100);
  const devType = inferDeviceType('', deviceId, userAgent, defaultKind);
  if (devType === 'xteink') {
    return deviceId ? `Xteink (${deviceId.slice(0, 24)})` : 'Xteink (CrossPoint)';
  }
  return deviceId ? `KOReader (${deviceId.slice(0, 24)})` : 'KOReader';
}

export function normalizePercentage(rawPct: unknown): number {
  const num = Number(rawPct ?? 0);
  if (Number.isNaN(num) || !Number.isFinite(num)) return 0;
  const scaled = num > 1 && num <= 100 ? num / 100 : num;
  return Math.max(0, Math.min(1, scaled));
}

export function sanitizeSyncTimestamp(rawTs: unknown, fallbackSec: number): number {
  if (rawTs === undefined || rawTs === null || rawTs === '') return fallbackSec;
  let parsed = Math.round(Number(rawTs));
  if (parsed > 1e12) parsed = Math.round(parsed / 1000);
  if (!Number.isFinite(parsed) || parsed < 1577836800) {
    return fallbackSec;
  }
  return Math.min(fallbackSec + 300, parsed);
}

export function sanitizeNumberArray(raw: unknown, expectedLen: number): number[] {
  const arr = Array.isArray(raw) ? raw : [];
  const out: number[] = [];
  for (let i = 0; i < expectedLen; i++) {
    const val = Math.max(0, Math.round(Number(arr[i] ?? 0) || 0));
    out.push(Number.isFinite(val) ? val : 0);
  }
  return out;
}

export const VALID_SYNC_STATUSES = new Set(['reading', 'paused', 'finished', 'dnf']);

export function parseDateYmd(value: unknown): {ymd: string; timestamp: number} | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() + 1 !== month ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return {
    ymd: trimmed,
    timestamp: Math.floor(d.getTime() / 1000),
  };
}

export function formatDayKey(timestampSec: number, tzOffsetMinutes: number): string {
  const shifted = new Date((timestampSec - tzOffsetMinutes * 60) * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
