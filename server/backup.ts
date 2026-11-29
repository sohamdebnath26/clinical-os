import zlib from 'zlib';
import { db } from './db.js';
import { mediaStorage } from './mediaStorage.js';

// Daily off-site backup of the whole database to a PRIVATE Supabase Storage bucket.
// Files: <bucket>/daily/clinical_os_YYYY-MM-DD.json.gz (IST date). Keeps the newest KEEP_DAYS files.
const BUCKET = (process.env.BACKUP_BUCKET || 'clinical-backups').trim();
const KEEP_DAYS = Math.max(3, Number(process.env.BACKUP_KEEP_DAYS) || 14);
const CHECK_INTERVAL_MS = 60 * 60 * 1000; // hourly check; uploads at most once per day
const PREFIX = 'daily';

export const backupStatus: { lastBackupDate: string | null; lastError: string | null; lastSizeBytes: number } = {
  lastBackupDate: null,
  lastError: null,
  lastSizeBytes: 0
};

function istDate(d = new Date()): string {
  return new Date(d.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function headers(extra: Record<string, string> = {}) {
  const key = mediaStorage.getSupabaseServiceKey();
  return { Authorization: `Bearer ${key}`, apikey: key, ...extra };
}

async function ensureBucket(base: string): Promise<void> {
  const check = await fetch(`${base}/storage/v1/bucket/${encodeURIComponent(BUCKET)}`, { headers: headers() });
  if (check.ok) return;
  const create = await fetch(`${base}/storage/v1/bucket`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false })
  });
  if (!create.ok && create.status !== 409) {
    throw new Error(`Backup bucket create failed (${create.status}): ${await create.text().catch(() => '')}`);
  }
}

async function listBackups(base: string): Promise<string[]> {
  const res = await fetch(`${base}/storage/v1/object/list/${encodeURIComponent(BUCKET)}`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefix: PREFIX, limit: 1000, sortBy: { column: 'name', order: 'asc' } })
  });
  if (!res.ok) throw new Error(`Backup list failed (${res.status})`);
  const items = (await res.json()) as Array<{ name: string }>;
  return items.map(i => i.name).filter(n => n.startsWith('clinical_os_')).sort();
}

export async function runDailyBackup(force = false): Promise<void> {
  const base = mediaStorage.getSupabaseUrl();
  if (!mediaStorage.isSupabaseStorageConfigured()) return;
  const today = istDate();
  if (!force && backupStatus.lastBackupDate === today) return;
  const fileName = `clinical_os_${today}.json.gz`;
  try {
    await ensureBucket(base);
    const existing = await listBackups(base);
    if (!force && existing.includes(fileName)) {
      backupStatus.lastBackupDate = today;
      return;
    }
    const gz = zlib.gzipSync(Buffer.from(db.getFullSnapshotJson(), 'utf-8'));
    const up = await fetch(`${base}/storage/v1/object/${encodeURIComponent(BUCKET)}/${PREFIX}/${fileName}`, {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/gzip', 'x-upsert': 'true' }),
      body: new Uint8Array(gz)
    });
    if (!up.ok) throw new Error(`Backup upload failed (${up.status}): ${await up.text().catch(() => '')}`);
    backupStatus.lastBackupDate = today;
    backupStatus.lastSizeBytes = gz.length;
    backupStatus.lastError = null;
    console.log(`[Backup] Saved ${BUCKET}/${PREFIX}/${fileName} (${Math.round(gz.length / 1024)} KB)`);

    const all = [...new Set([...existing, fileName])].sort();
    const old = all.slice(0, Math.max(0, all.length - KEEP_DAYS));
    if (old.length) {
      await fetch(`${base}/storage/v1/object/${encodeURIComponent(BUCKET)}`, {
        method: 'DELETE',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prefixes: old.map(n => `${PREFIX}/${n}`) })
      });
    }
  } catch (err) {
    backupStatus.lastError = err instanceof Error ? err.message : 'Backup failed';
    console.error('[Backup]', backupStatus.lastError);
  }
}

export function startDailyBackups(): void {
  if (!mediaStorage.isSupabaseStorageConfigured()) {
    console.log('[Backup] Supabase Storage not configured; daily backups disabled.');
    return;
  }
  setTimeout(() => void runDailyBackup(), 2 * 60 * 1000); // 2 min after boot
  setInterval(() => void runDailyBackup(), CHECK_INTERVAL_MS);
  console.log(`[Backup] Daily backups active -> bucket "${BUCKET}", keeping ${KEEP_DAYS} days.`);
}
