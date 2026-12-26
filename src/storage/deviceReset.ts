import { clearPinLockConfig } from '../core/security';
import { deleteWorkspaceData } from './koshStore';

const KOSH_DB_NAME = 'kosh_nepal_db';
const KOSH_KEY_PREFIX = 'kosh_';

export function isKoshStorageKey(key: string): boolean {
  return key.toLowerCase().startsWith(KOSH_KEY_PREFIX);
}

export function listKoshStorageKeys(
  storage?: Pick<Storage, 'length' | 'key'>
): string[] {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return [];
  const keys: string[] = [];
  for (let i = 0; i < target.length; i += 1) {
    const k = target.key(i);
    if (k && isKoshStorageKey(k)) {
      keys.push(k);
    }
  }
  return keys;
}

export async function wipeWorkspaceCompletely(workspaceId: string): Promise<void> {
  await deleteWorkspaceData(workspaceId);
  clearPinLockConfig(workspaceId);
}

export async function factoryWipeDevice(): Promise<{
  removedLocalKeys: number;
  deletedDb: boolean;
  clearedCaches: number;
}> {
  let removedLocalKeys = 0;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const keys = listKoshStorageKeys(window.localStorage);
      for (const k of keys) {
        window.localStorage.removeItem(k);
        removedLocalKeys += 1;
      }
    }
  } catch {
    // ignore storage removal errors in restricted browser contexts
  }

  let deletedDb = false;
  try {
    if (typeof indexedDB !== 'undefined') {
      deletedDb = await new Promise<boolean>((resolve) => {
        const req = indexedDB.deleteDatabase(KOSH_DB_NAME);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
        req.onblocked = () => resolve(false);
      });
    }
  } catch {
    // IndexedDB unavailable in non-browser or private environments
  }

  let clearedCaches = 0;
  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      for (const name of names) {
        if (await caches.delete(name)) {
          clearedCaches += 1;
        }
      }
    }
  } catch {
    // Cache API unavailable or blocked
  }

  return { removedLocalKeys, deletedDb, clearedCaches };
}
