/** Uploaded report files, kept in IndexedDB because they are too big for localStorage. */
import { useEffect, useState } from 'react';

const DB_NAME = 'medscribe_files';
const STORE = 'files';

async function request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const putFile = (id: string, file: Blob) => request('readwrite', (s) => s.put(file, id));
export const deleteFile = (id: string) => request('readwrite', (s) => s.delete(id));
export const clearFiles = () => request('readwrite', (s) => s.clear());

/** Turns a report's fileUrl into something an <a> or <iframe> can open. */
export function useFileUrl(fileUrl: string) {
  const stored = fileUrl.startsWith('idb:');
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    if (!stored) return;
    let objectUrl = '';
    let cancelled = false;
    request<Blob | undefined>('readonly', (s) => s.get(fileUrl.slice(4)))
      .then((blob) => {
        if (cancelled || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => setUrl(undefined));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileUrl, stored]);

  return stored ? url : fileUrl;
}
