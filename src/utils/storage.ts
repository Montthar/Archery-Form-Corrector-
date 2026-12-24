import type { SavedSessionRecord } from '../types/archery';

const DB_NAME = 'rased_alqaws_db';
const DB_VERSION = 1;
const STORE_MEDIA = 'session_media';
const STORE_SESSIONS = 'sessions';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB غير مدعوم'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        db.createObjectStore(STORE_SESSIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('تعذر فتح التخزين المحلي.'));
  });
}

export async function saveSessionWithMedia(
  record: SavedSessionRecord,
  mediaBlob?: Blob
): Promise<boolean> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_SESSIONS, STORE_MEDIA], 'readwrite');
      tx.objectStore(STORE_SESSIONS).put(record);
      if (mediaBlob && mediaBlob.size <= 25 * 1024 * 1024) {
        tx.objectStore(STORE_MEDIA).put(mediaBlob, record.id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('تعذر حفظ الجلسة.'));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadAllSessionsFromDB(): Promise<SavedSessionRecord[]> {
  try {
    const db = await openDatabase();
    const items = await new Promise<SavedSessionRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, 'readonly');
      const req = tx.objectStore(STORE_SESSIONS).getAll();
      req.onsuccess = () => resolve((req.result as SavedSessionRecord[]) || []);
      req.onerror = () => reject(req.error ?? new Error('تعذر قراءة السجل.'));
    });
    db.close();
    return items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch {
    return [];
  }
}

export async function loadSessionMediaBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openDatabase();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(id);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error ?? new Error('تعذر قراءة الملف المحفوظ.'));
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export async function deleteSessionFromDB(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_SESSIONS, STORE_MEDIA], 'readwrite');
      tx.objectStore(STORE_SESSIONS).delete(id);
      tx.objectStore(STORE_MEDIA).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore gracefully
  }
}

export async function clearAllSessionsFromDB(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_SESSIONS, STORE_MEDIA], 'readwrite');
      tx.objectStore(STORE_SESSIONS).clear();
      tx.objectStore(STORE_MEDIA).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore gracefully
  }
}
