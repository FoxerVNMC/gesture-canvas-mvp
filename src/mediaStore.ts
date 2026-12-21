export interface StoredAsset {
  id: string;
  name: string;
  mimeType: string;
  blob: Blob;
  createdAt: number;
}

const DB_NAME = 'gesture-canvas-media-db';
const DB_VERSION = 1;
const STORE_NAME = 'assets';

let dbPromise: Promise<IDBDatabase> | null = null;
const urlCache = new Map<string, { url: string; mimeType: string; name: string }>();

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

export async function putMediaAsset(file: File): Promise<{ id: string; name: string; mimeType: string; url: string }> {
  const id = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: StoredAsset = {
    id,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    blob: file,
    createdAt: Date.now(),
  };

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  const url = URL.createObjectURL(file);
  urlCache.set(id, { url, mimeType: record.mimeType, name: record.name });
  return { id, name: record.name, mimeType: record.mimeType, url };
}

export async function getMediaAssetUrl(
  id: string,
): Promise<{ url: string; mimeType: string; name: string } | null> {
  const cached = urlCache.get(id);
  if (cached) return cached;

  try {
    const db = await openDb();
    const record = await new Promise<StoredAsset | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredAsset | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!record) return null;
    const url = URL.createObjectURL(record.blob);
    const entry = { url, mimeType: record.mimeType, name: record.name };
    urlCache.set(id, entry);
    return entry;
  } catch {
    return null;
  }
}

export async function deleteMediaAsset(id: string): Promise<void> {
  const cached = urlCache.get(id);
  if (cached) {
    URL.revokeObjectURL(cached.url);
    urlCache.delete(id);
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore delete failures
  }
}
