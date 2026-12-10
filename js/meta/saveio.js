// Save export / import as a .json FILE.
// Export: iOS share sheet (navigator.share with files) when available, else a download.
// Import: parse -> validate -> migrate -> preview -> (caller confirms) -> backup + overwrite.
import { migrate, SCHEMA_VERSION, pushBackup, save } from './save.js';
import { APP_VERSION } from '../version.js';

export const FILE_TAG = 'deadeye-drifter-save';

/** Local date as YYYY-MM-DD (never toISOString: that's UTC). */
export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function exportFileName(d = new Date()) { return `deadeye-save-${localDate(d)}.json`; }

export function buildExport(data, now = new Date()) {
  return { app: FILE_TAG, appVersion: APP_VERSION, schema: data.schema, exportedAt: now.toISOString(), data };
}

/** Returns 'shared' | 'downloaded' | 'cancelled'. */
export async function exportSave(data) {
  const json = JSON.stringify(buildExport(data), null, 1);
  const name = exportFileName();
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Deadeye Drifter save' });
      return 'shared';
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'cancelled';
    // fall through to download
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}

/**
 * Validate a save file's text. Returns { ok:true, data, preview } or { ok:false, error }.
 * Accepts our export wrapper or a raw save object.
 */
export function parseSaveFile(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { return { ok: false, error: 'Not a valid save file (bad JSON).' }; }
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'Not a valid save file.' };
  let raw = obj, exportedAt = null;
  if (obj.app !== undefined) {
    if (obj.app !== FILE_TAG) return { ok: false, error: 'This file is not a Deadeye Drifter save.' };
    raw = obj.data; exportedAt = obj.exportedAt || null;
  } else if (!('settings' in obj) && !('schema' in obj)) {
    return { ok: false, error: 'This file is not a Deadeye Drifter save.' };
  }
  if (raw && raw.schema > SCHEMA_VERSION) return { ok: false, error: 'This save is from a newer version. Update the game first.' };
  let data;
  try { data = migrate(raw); } catch (e) { return { ok: false, error: 'Save data is damaged: ' + e.message }; }
  return { ok: true, data, preview: previewOf(data, exportedAt) };
}

export function previewOf(data, exportedAt = null) {
  return {
    rank: data.profile?.rank ?? 1,
    bestBounty: data.records?.bestBounty ?? 0,
    gold: data.currency?.gold ?? 0,
    nuggets: data.currency?.nuggets ?? 0,
    runs: data.records?.totalRuns ?? 0,
    exportedAt,
  };
}

/** Commit an import: backs up the current save first. */
export function applyImport(current, incoming, now = Date.now()) {
  pushBackup(current, 'before import', now);
  incoming.lastSeenVersion = APP_VERSION;
  save(incoming, now);
  return incoming;
}

export function readFile(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsText(file);
  });
}
