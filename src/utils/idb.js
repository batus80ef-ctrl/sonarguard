/**
 * IndexedDB Persistence Layer for SonarGuard V2
 * Stores:
 *  - audio_clips: Real MediaRecorder audio evidence Blobs keyed by eventId
 *  - telemetry_series: Real 5-second Doppler/motion time-series samples (sleep & desk modes)
 */

const DB_NAME = 'sonarguard_v2_db';
const DB_VERSION = 1;
const STORE_AUDIO = 'audio_clips';
const STORE_SERIES = 'telemetry_series';

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unsupported'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'eventId' });
      }
      if (!db.objectStoreNames.contains(STORE_SERIES)) {
        const store = db.createObjectStore(STORE_SERIES, {
          keyPath: 'id',
          autoIncrement: true,
        });
        store.createIndex('mode', 'mode', { unique: false });
        store.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAudioClip(eventId, blob, mimeType) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      tx.objectStore(STORE_AUDIO).put({
        eventId,
        blob,
        mimeType: mimeType || blob.type || 'audio/webm',
        size: blob.size,
        savedAt: Date.now(),
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

export async function getAudioClip(eventId) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const req = tx.objectStore(STORE_AUDIO).get(eventId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearAudioClips() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      tx.objectStore(STORE_AUDIO).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

export async function appendTelemetryPoint(point) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SERIES, 'readwrite');
      tx.objectStore(STORE_SERIES).add({
        ...point,
        timestamp: point.timestamp || Date.now(),
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

export async function loadTelemetrySeries(mode, limit = 72) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SERIES, 'readonly');
      const index = tx.objectStore(STORE_SERIES).index('mode');
      const req = index.getAll(mode);
      req.onsuccess = () => {
        const rows = req.result || [];
        rows.sort((a, b) => a.timestamp - b.timestamp);
        resolve(rows.slice(-limit));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function clearTelemetrySeries(mode) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SERIES, 'readwrite');
      const store = tx.objectStore(STORE_SERIES);
      if (!mode) {
        store.clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
        return;
      }
      const index = store.index('mode');
      const req = index.openCursor(mode);
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}
