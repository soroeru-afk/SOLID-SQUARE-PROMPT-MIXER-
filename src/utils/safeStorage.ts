export const KV_DB_NAME = 'PromptMixerKV';
export const KV_STORE_NAME = 'kv';
const KV_DB_VERSION = 1;
const LOCAL_ONLY_KEY = 'pwa-initial-sized-v1';

const EXACT_APP_KEYS: readonly string[] = [
  'prompt_console_data',
  'prompt_console_data_object_space',
  'auto_optimize',
  'sidebar_position',
  'sidebar_width',
  'variation_section_order',
  'variation_section_order_object_space',
  'variation_collapsed_sections',
  'variation_collapsed_sections_object_space',
  'variation_open_categories_character',
  'variation_open_categories_object_space',
  'variation_expand_level_character',
  'variation_expand_level_object_space',
  'unified_mixer_combinations_character',
  'unified_mixer_combinations_object_space',
  'editor_tool_rail_order',
  'editorFontSize',
  'editorLineHeight',
  'editorFontWeight',
  'custom_theme_colors_v1',
  'attribute_mixer_categories_v2',
  'attribute_mixer_custom_presets_v7',
  'attribute_mixer_combinations_v1',
  'attribute_mixer_selections_v1',
];

const LEGACY_KEY_GROUPS: ReadonlyArray<{ targetKey: string; legacyKeys: readonly string[] }> = [
  {
    targetKey: 'attribute_mixer_categories_v2',
    legacyKeys: ['attribute_mixer_categories_v1', 'attribute_mixer_categories'],
  },
  {
    targetKey: 'attribute_mixer_custom_presets_v7',
    legacyKeys: [
      'attribute_mixer_custom_presets_v6',
      'attribute_mixer_custom_presets_v5',
      'attribute_mixer_custom_presets_v4',
      'attribute_mixer_custom_presets_v3',
      'attribute_mixer_custom_presets_v2',
      'attribute_mixer_custom_presets_v1',
      'attribute_mixer_custom_presets',
    ],
  },
  {
    targetKey: 'attribute_mixer_combinations_v1',
    legacyKeys: ['attribute_mixer_combinations'],
  },
];

type PendingOp =
  | { type: 'set'; value: string }
  | { type: 'remove' };

const memoryCache = new Map<string, string>();
const pendingOps = new Map<string, PendingOp>();

let dbInstance: IDBDatabase | null = null;
let idbAvailable = false;
let initialized = false;
let initPromise: Promise<void> | null = null;
let flushScheduled = false;
let flushChain: Promise<void> = Promise.resolve();

function safeLocalGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Prevent QuotaExceededError / SecurityError from propagating
  }
}

function safeLocalRemove(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

function safeLocalKeys(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k !== null) keys.push(k);
    }
    return keys;
  } catch {
    return [];
  }
}

function openKVDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const request = indexedDB.open(KV_DB_NAME, KV_DB_VERSION);
      request.onupgradeneeded = () => {
        try {
          const db = request.result;
          if (!db.objectStoreNames.contains(KV_STORE_NAME)) {
            db.createObjectStore(KV_STORE_NAME);
          }
        } catch (err) {
          console.error('Failed to upgrade PromptMixerKV object store:', err);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(KV_STORE_NAME)) {
          try {
            db.close();
          } catch {
            // ignore
          }
          resolve(null);
          return;
        }
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // ignore
          }
          if (dbInstance === db) {
            dbInstance = null;
          }
        };
        resolve(db);
      };
      request.onerror = () => {
        console.error('Failed to open PromptMixerKV:', request.error);
        resolve(null);
      };
      request.onblocked = () => {
        console.warn('PromptMixerKV open blocked');
        resolve(null);
      };
    } catch (err) {
      console.error('IndexedDB open threw synchronously:', err);
      resolve(null);
    }
  });
}

function readAllFromIDB(db: IDBDatabase): Promise<Array<[string, string]>> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(KV_STORE_NAME, 'readonly');
      const store = tx.objectStore(KV_STORE_NAME);
      const entries: Array<[string, string]> = [];
      const cursorReq = store.openCursor();

      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          const k = String(cursor.key);
          const v = typeof cursor.value === 'string' ? cursor.value : JSON.stringify(cursor.value);
          if (v !== undefined) {
            entries.push([k, v]);
          }
          cursor.continue();
        }
      };

      tx.oncomplete = () => resolve(entries);
      tx.onerror = () => {
        console.error('PromptMixerKV readAll transaction error:', tx.error);
        resolve(entries);
      };
      tx.onabort = () => {
        console.warn('PromptMixerKV readAll transaction aborted');
        resolve(entries);
      };
    } catch (err) {
      console.error('PromptMixerKV readAll error:', err);
      resolve([]);
    }
  });
}

function applyBatchToIDB(
  db: IDBDatabase,
  ops: Array<[string, PendingOp]>
): Promise<boolean> {
  if (ops.length === 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(KV_STORE_NAME, 'readwrite');
      const store = tx.objectStore(KV_STORE_NAME);

      for (const [key, op] of ops) {
        if (op.type === 'set') {
          store.put(op.value, key);
        } else {
          store.delete(key);
        }
      }

      tx.oncomplete = () => resolve(true);
      tx.onerror = () => {
        console.error('PromptMixerKV write transaction error:', tx.error);
        resolve(false);
      };
      tx.onabort = () => {
        console.warn('PromptMixerKV write transaction aborted:', tx.error);
        resolve(false);
      };
    } catch (err) {
      console.error('PromptMixerKV write transaction threw:', err);
      resolve(false);
    }
  });
}

async function getActiveDB(): Promise<IDBDatabase | null> {
  if (dbInstance) return dbInstance;
  if (!idbAvailable) return null;
  dbInstance = await openKVDB();
  if (!dbInstance) {
    idbAvailable = false;
  }
  return dbInstance;
}

function scheduleFlush(): void {
  if (flushScheduled) return;
  flushScheduled = true;
  Promise.resolve().then(() => {
    flushScheduled = false;
    flushChain = flushChain.then(async () => {
      if (pendingOps.size === 0) return;
      const batch = Array.from(pendingOps.entries());
      pendingOps.clear();

      const db = await getActiveDB();
      if (!db) {
        // Fallback to localStorage only if IDB is unavailable (protected by try/catch)
        for (const [key, op] of batch) {
          if (op.type === 'set') {
            safeLocalSet(key, op.value);
          } else {
            safeLocalRemove(key);
          }
        }
        return;
      }

      const ok = await applyBatchToIDB(db, batch);
      if (!ok) {
        // Re-try once on fresh DB connection if connection closed/errored
        dbInstance = null;
        const freshDb = await openKVDB();
        if (freshDb) {
          dbInstance = freshDb;
          await applyBatchToIDB(freshDb, batch);
        }
      }
    }).catch((err) => {
      console.error('safeStorage flush error:', err);
    });
  });
}

export async function initSafeStorage(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const db = await openKVDB();
      dbInstance = db;
      idbAvailable = db !== null;

      // 1. Hydrate memoryCache synchronously-readable map from PromptMixerKV
      if (db) {
        const entries = await readAllFromIDB(db);
        for (const [k, v] of entries) {
          memoryCache.set(k, v);
        }
      }

      // 2. Auto-migrate Prompt Mixer keys & ui_* keys from localStorage
      const allLocalKeys = safeLocalKeys();
      const keysToMigrate = new Set<string>(EXACT_APP_KEYS);
      for (const k of allLocalKeys) {
        if (k.startsWith('ui_') && k !== LOCAL_ONLY_KEY) {
          keysToMigrate.add(k);
        }
      }

      const stagedOps: Array<[string, PendingOp]> = [];
      const localKeysToDelete: string[] = [];

      for (const key of keysToMigrate) {
        if (key === LOCAL_ONLY_KEY) continue;
        const localVal = safeLocalGet(key);
        if (localVal !== null) {
          if (!memoryCache.has(key)) {
            memoryCache.set(key, localVal);
            stagedOps.push([key, { type: 'set', value: localVal }]);
          }
          localKeysToDelete.push(key);
        }
      }

      // 3. Migrate legacy mixer keys into latest keys and schedule legacy cleanup
      for (const group of LEGACY_KEY_GROUPS) {
        let newestLegacyVal: string | null = null;
        for (const legacyKey of group.legacyKeys) {
          const val = safeLocalGet(legacyKey);
          if (val !== null) {
            if (newestLegacyVal === null) {
              newestLegacyVal = val;
            }
            localKeysToDelete.push(legacyKey);
          }
        }
        if (newestLegacyVal !== null && !memoryCache.has(group.targetKey)) {
          memoryCache.set(group.targetKey, newestLegacyVal);
          stagedOps.push([group.targetKey, { type: 'set', value: newestLegacyVal }]);
        }
      }

      // 4. Write migrated entries to PromptMixerKV, and ONLY delete from localStorage after commit succeeds
      if (db) {
        let migrationCommitted = true;
        if (stagedOps.length > 0) {
          migrationCommitted = await applyBatchToIDB(db, stagedOps);
        }
        if (migrationCommitted && localKeysToDelete.length > 0) {
          for (const k of localKeysToDelete) {
            if (k !== LOCAL_ONLY_KEY) {
              safeLocalRemove(k);
            }
          }
        }
      }
    } catch (err) {
      console.error('safeStorage initialization error:', err);
    } finally {
      initialized = true;
    }
  })();

  return initPromise;
}

export const safeStorage = {
  getItem(key: string): string | null {
    if (key === LOCAL_ONLY_KEY) {
      return safeLocalGet(key);
    }
    if (memoryCache.has(key)) {
      return memoryCache.get(key) ?? null;
    }
    if (!idbAvailable) {
      const localVal = safeLocalGet(key);
      if (localVal !== null) {
        memoryCache.set(key, localVal);
      }
      return localVal;
    }
    return null;
  },

  setItem(key: string, value: string): void {
    const strVal = String(value);
    if (key === LOCAL_ONLY_KEY) {
      safeLocalSet(key, strVal);
      return;
    }
    memoryCache.set(key, strVal);
    if (idbAvailable) {
      pendingOps.set(key, { type: 'set', value: strVal });
      scheduleFlush();
    } else {
      safeLocalSet(key, strVal);
    }
  },

  removeItem(key: string): void {
    if (key === LOCAL_ONLY_KEY) {
      safeLocalRemove(key);
      return;
    }
    memoryCache.delete(key);
    if (idbAvailable) {
      pendingOps.set(key, { type: 'remove' });
      scheduleFlush();
    }
    safeLocalRemove(key);
  },
};
