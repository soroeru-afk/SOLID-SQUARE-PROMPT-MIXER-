const KV_DB_NAME = 'PromptMixerKV';
const KV_STORE_NAME = 'kv';

const memoryCache = new Map<string, string>();
let idbAvailable = typeof indexedDB !== 'undefined';
let cachedDb: IDBDatabase | null = null;
let dbPromise: Promise<IDBDatabase | null> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

const CANONICAL_KEYS = [
  'prompt_console_data',
  'ui_editor_tabs',
  'ui_active_tab_id',
  'ui_active_editor',
  'ui_editor_text',
  'ui_negative_editor_text',
  'ui_lang',
  'ui_theme',
  'ui_paper_mode',
  'auto_optimize',
  'ui_active_master_tab',
  'ui_active_variation_tab',
  'ui_selected_master_id',
  'ui_selected_negative_id',
  'sidebar_position',
  'sidebar_width',
  'ui_is_sidebar_open',
  'ui_sidebar_tab',
  'ui_is_data_management_open',
  'custom_theme_colors_v1',
  'variation_section_order',
  'variation_collapsed_sections',
  'editor_tool_rail_order',
  'editorFontSize',
  'editorLineHeight',
  'editorFontWeight',
  'attribute_mixer_selections_v1',
  'attribute_mixer_categories_updated_at',
  'attribute_mixer_presets_updated_at',
  'attribute_mixer_combos_updated_at',
];

const FALLBACK_MIGRATIONS: Array<{ canonical: string; sources: string[] }> = [
  {
    canonical: 'attribute_mixer_categories_v2',
    sources: [
      'attribute_mixer_categories_v2',
      'attribute_mixer_categories_v1',
      'attribute_mixer_categories',
    ],
  },
  {
    canonical: 'attribute_mixer_custom_presets_v7',
    sources: [
      'attribute_mixer_custom_presets_v7',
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
    canonical: 'attribute_mixer_combinations_v1',
    sources: ['attribute_mixer_combinations_v1', 'attribute_mixer_combinations'],
  },
];

const LEGACY_CLEANUP_KEYS = [
  'attribute_mixer_categories_v1',
  'attribute_mixer_categories',
  'attribute_mixer_custom_presets_v6',
  'attribute_mixer_custom_presets_v5',
  'attribute_mixer_custom_presets_v4',
  'attribute_mixer_custom_presets_v3',
  'attribute_mixer_custom_presets_v2',
  'attribute_mixer_custom_presets_v1',
  'attribute_mixer_custom_presets',
  'attribute_mixer_combinations',
];

function tryLocalGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function tryLocalSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore QuotaExceededError so the UI never crashes
  }
}

function tryLocalRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function openKvDb(): Promise<IDBDatabase | null> {
  if (!idbAvailable) return Promise.resolve(null);
  if (cachedDb) return Promise.resolve(cachedDb);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(KV_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KV_STORE_NAME)) {
          db.createObjectStore(KV_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        cachedDb = req.result;
        resolve(cachedDb);
      };
      req.onerror = () => {
        idbAvailable = false;
        resolve(null);
      };
    } catch {
      idbAvailable = false;
      resolve(null);
    }
  });
  return dbPromise;
}

function enqueueIdbWrite(op: (store: IDBObjectStore) => void): Promise<boolean> {
  const run = writeQueue.then(async () => {
    const db = cachedDb ?? (await openKvDb());
    if (!db) return false;
    return new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(KV_STORE_NAME, 'readwrite');
        op(tx.objectStore(KV_STORE_NAME));
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  });
  writeQueue = run.then(() => undefined);
  return run;
}

/** Hydrates in-memory cache from IndexedDB and migrates existing localStorage data safely. */
export async function initPromptMixerStorage(): Promise<void> {
  const db = await openKvDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(KV_STORE_NAME, 'readonly');
      const store = tx.objectStore(KV_STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            memoryCache.set(cursor.key, cursor.value);
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });

  const toPersist: Array<[string, string]> = [];
  const toRemoveFromLocal: string[] = [];

  for (const key of CANONICAL_KEYS) {
    const localVal = tryLocalGet(key);
    if (localVal !== null) {
      if (!memoryCache.has(key)) {
        memoryCache.set(key, localVal);
        toPersist.push([key, localVal]);
      }
      toRemoveFromLocal.push(key);
    }
  }

  for (const { canonical, sources } of FALLBACK_MIGRATIONS) {
    if (!memoryCache.has(canonical)) {
      for (const src of sources) {
        const localVal = tryLocalGet(src);
        if (localVal !== null) {
          memoryCache.set(canonical, localVal);
          toPersist.push([canonical, localVal]);
          break;
        }
      }
    }
    for (const src of sources) {
      if (tryLocalGet(src) !== null) {
        toRemoveFromLocal.push(src);
      }
    }
  }

  for (const legacyKey of LEGACY_CLEANUP_KEYS) {
    if (tryLocalGet(legacyKey) !== null) {
      toRemoveFromLocal.push(legacyKey);
    }
  }

  if (toPersist.length > 0) {
    const ok = await enqueueIdbWrite((store) => {
      for (const [k, v] of toPersist) {
        store.put(v, k);
      }
    });
    if (ok) {
      for (const k of new Set(toRemoveFromLocal)) {
        tryLocalRemove(k);
      }
    }
  } else if (toRemoveFromLocal.length > 0) {
    for (const k of new Set(toRemoveFromLocal)) {
      tryLocalRemove(k);
    }
  }
}

export const safeStorage = {
  getItem(key: string): string | null {
    if (memoryCache.has(key)) {
      return memoryCache.get(key) ?? null;
    }
    const localVal = tryLocalGet(key);
    if (localVal !== null) {
      memoryCache.set(key, localVal);
    }
    return localVal;
  },

  setItem(key: string, value: string): void {
    const strVal = String(value);
    memoryCache.set(key, strVal);
    if (idbAvailable) {
      void enqueueIdbWrite((store) => {
        store.put(strVal, key);
      }).then((ok) => {
        if (!ok) {
          tryLocalSet(key, strVal);
        }
      });
    } else {
      tryLocalSet(key, strVal);
    }
  },

  removeItem(key: string): void {
    memoryCache.delete(key);
    tryLocalRemove(key);
    if (idbAvailable) {
      void enqueueIdbWrite((store) => {
        store.delete(key);
      });
    }
  },
};
