import type { OfflineAction, Participant } from '../types';

const DB_NAME = 'gdg-bogor-devfest-offline';
const DB_VERSION = 1;
const STORE_PARTICIPANTS = 'participants';
const STORE_QUEUE = 'pending_actions';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di peramban ini.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PARTICIPANTS)) {
        const store = db.createObjectStore(STORE_PARTICIPANTS, { keyPath: 'participant_id' });
        store.createIndex('email', 'email', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'action_id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka IndexedDB.'));
  });
}

export async function cacheParticipantsLocally(participants: Participant[]): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PARTICIPANTS, 'readwrite');
      const store = tx.objectStore(STORE_PARTICIPANTS);
      store.clear();
      for (const p of participants) {
        store.put(p);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful degradation if IndexedDB is blocked
  }
}

export async function upsertLocalParticipant(participant: Participant): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PARTICIPANTS, 'readwrite');
      tx.objectStore(STORE_PARTICIPANTS).put(participant);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function getLocalParticipants(): Promise<Participant[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<Participant[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PARTICIPANTS, 'readonly');
      const req = tx.objectStore(STORE_PARTICIPANTS).getAll();
      req.onsuccess = () => resolve((req.result as Participant[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  } catch {
    return [];
  }
}

export async function findLocalParticipant(identifier: string): Promise<Participant | null> {
  const q = identifier.trim().toLowerCase();
  if (!q) return null;
  const all = await getLocalParticipants();
  return (
    all.find(
      (p) =>
        p.participant_id.toLowerCase() === q || p.email.toLowerCase() === q
    ) ?? null
  );
}

export async function enqueueOfflineAction(action: OfflineAction): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(action);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getPendingOfflineActions(): Promise<OfflineAction[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<OfflineAction[]>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve((req.result as OfflineAction[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => a.client_timestamp.localeCompare(b.client_timestamp));
  } catch {
    return [];
  }
}

export async function removeOfflineActions(actionIds: string[]): Promise<void> {
  if (actionIds.length === 0) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_QUEUE);
      for (const id of actionIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
