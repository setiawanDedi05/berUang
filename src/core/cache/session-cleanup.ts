import type { QueryClient } from '@tanstack/react-query';
import { deleteOfflineDatabase } from './offline-records';

export type DraftChecker = () => boolean;

export interface SessionCleanupPort {
  hasUnsavedDrafts(): boolean;
  clearAllUserData(): Promise<void>;
}

const THEME_STORAGE_KEY = 'beruang:ui:theme';
const SUPABASE_AUTH_KEY_PREFIX = 'sb-';
const draftCheckers = new Set<DraftChecker>();

export function registerDraftChecker(checker: DraftChecker): () => void {
  draftCheckers.add(checker);
  return () => {
    draftCheckers.delete(checker);
  };
}

export function hasRegisteredUnsavedDrafts(): boolean {
  if (typeof window !== 'undefined') {
    for (let index = 0; index < window.sessionStorage.length; index += 1) {
      const key = window.sessionStorage.key(index);
      if (key?.startsWith('beruang:offline:') && key.includes(':transaction-draft:')) return true;
    }
  }
  for (const checker of draftCheckers) {
    try {
      if (checker()) {
        return true;
      }
    } catch {
      // Ignore individual checker failures and treat safely
    }
  }
  return false;
}

function clearStorageArea(
  storage: Storage | undefined,
  preservedKeys: ReadonlySet<string>,
  preserveKey?: (key: string) => boolean
): void {
  if (!storage) {
    return;
  }
  const keysToRemove: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key && !preservedKeys.has(key) && !preserveKey?.(key)) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    storage.removeItem(key);
  }
}

async function clearUserIndexedDb(): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    return;
  }
  if (typeof indexedDB.databases === 'function') {
    try {
      const dbs = await indexedDB.databases();
      await Promise.all(
        dbs
          .map((db) => db.name)
          .filter((name): name is string => Boolean(name && name.startsWith('beruang')))
          .map(
            (name) =>
              new Promise<void>((resolve) => {
                const req = indexedDB.deleteDatabase(name);
                req.onsuccess = () => resolve();
                req.onerror = () => resolve();
                req.onblocked = () => resolve();
              })
          )
      );
    } catch {
      // Ignore unsupported environments
    }
  }
}

async function clearUserCacheStorage(): Promise<void> {
  if (typeof caches === 'undefined') {
    return;
  }
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith('beruang-user') || key.startsWith('beruang-api'))
        .map((key) => caches.delete(key))
    );
  } catch {
    // Ignore unsupported environments
  }
}

export function createSessionCleanup(queryClient: QueryClient): SessionCleanupPort {
  return {
    hasUnsavedDrafts(): boolean {
      return hasRegisteredUnsavedDrafts();
    },
    async clearAllUserData(): Promise<void> {
      await queryClient.cancelQueries();
      queryClient.clear();

      if (typeof window !== 'undefined') {
        clearStorageArea(
          window.localStorage,
          new Set([THEME_STORAGE_KEY]),
          (key) => key.startsWith(SUPABASE_AUTH_KEY_PREFIX)
        );
        clearStorageArea(window.sessionStorage, new Set());
      }

      await Promise.all([clearUserIndexedDb(), deleteOfflineDatabase(), clearUserCacheStorage()]);

      if (typeof document !== 'undefined') {
        document.title = 'berUang';
      }
    },
  };
}
