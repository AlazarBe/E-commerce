import assert from "node:assert/strict";
import React from "react";
import {
  canAdoptStorageSnapshot,
  readStorageSnapshot,
  subscribeToStorageChanges,
  writeJsonWithConflictCheck,
} from "../src/utils/storageSyncUtils.js";
import useStorageSync from "../src/hooks/useStorageSync.js";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  ACTIVITY_LOG_STORAGE_KEY,
  logActivity,
} from "../src/utils/activityLogUtils.js";

function createMemoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  let writeCount = 0;
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => {
      values.set(key, String(value));
      writeCount += 1;
    },
    getWriteCount: () => writeCount,
    setExternally: (key, value) => values.set(key, value),
  };
}

function createHookHarness(initialValue, storage, targetWindow) {
  const internals =
    React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H;
  const slots = [];
  let hookIndex = 0;
  let pendingEffects = [];
  let value = initialValue;
  const setValue = (nextValue) => {
    value = typeof nextValue === "function" ? nextValue(value) : nextValue;
  };
  const sameDependencies = (previous, next) =>
    Array.isArray(previous) &&
    Array.isArray(next) &&
    previous.length === next.length &&
    previous.every((item, index) => Object.is(item, next[index]));
  const dispatcher = {
    useRef(initial) {
      const index = hookIndex++;
      if (!slots[index]) slots[index] = { current: initial };
      return slots[index];
    },
    useCallback(callback, dependencies) {
      const index = hookIndex++;
      const existing = slots[index];
      if (existing && sameDependencies(existing.dependencies, dependencies)) {
        return existing.callback;
      }
      slots[index] = { callback, dependencies };
      return callback;
    },
    useEffect(effect, dependencies) {
      const index = hookIndex++;
      const existing = slots[index];
      if (!existing || !sameDependencies(existing.dependencies, dependencies)) {
        pendingEffects.push({ effect, index, dependencies });
      }
    },
  };

  const TestHookComponent = (initialSnapshot) => {
    hookIndex = 0;
    pendingEffects = [];
    let persist;
    try {
      internals.H = dispatcher;
      persist = useStorageSync({
        key: "cart",
        value,
        setValue,
        initialSnapshot,
        fallback: [],
        normalize: (items) => {
          if (!Array.isArray(items)) throw new TypeError("Expected an array.");
          return items;
        },
      });
    } finally {
      internals.H = previousDispatcher;
    }

    pendingEffects.forEach(({ effect, index, dependencies }) => {
      const existing = slots[index];
      existing?.cleanup?.();
      const cleanup = effect();
      slots[index] = { ...slots[index], dependencies, cleanup };
    });
    return persist;
  };

  const previousStorage = globalThis.localStorage;
  const previousWindow = globalThis.window;
  globalThis.localStorage = storage;
  globalThis.window = targetWindow;
  const initialSnapshot = readStorageSnapshot("cart", storage);
  const persist = TestHookComponent(initialSnapshot);

  return {
    getValue: () => value,
    setValue,
    persist,
    render: () => TestHookComponent(initialSnapshot),
    restoreGlobals: () => {
      globalThis.localStorage = previousStorage;
      globalThis.window = previousWindow;
    },
  };
}

const initialProducts = [{ id: 1, name: "Initial" }];
const initialRaw = JSON.stringify(initialProducts);
const storage = createMemoryStorage({ products: initialRaw });
const firstTab = readStorageSnapshot("products", storage);
const secondTab = readStorageSnapshot("products", storage);

assert.equal(firstTab.status, "valid");
assert.equal(firstTab.raw, initialRaw);

const firstUpdate = [{ id: 1, name: "First tab" }];
assert.equal(
  writeJsonWithConflictCheck("products", firstUpdate, firstTab.raw, storage)
    .status,
  "saved"
);
const writesAfterFirstTab = storage.getWriteCount();

const secondUpdate = [{ id: 1, name: "Second tab" }];
assert.equal(
  writeJsonWithConflictCheck("products", secondUpdate, secondTab.raw, storage)
    .status,
  "conflict"
);
assert.equal(storage.getWriteCount(), writesAfterFirstTab);
assert.deepEqual(JSON.parse(storage.getItem("products")), firstUpdate);

assert.equal(
  writeJsonWithConflictCheck(
    "products",
    firstUpdate,
    firstTab.raw,
    storage
  ).status,
  "unchanged"
);
assert.equal(storage.getWriteCount(), writesAfterFirstTab);

assert.equal(canAdoptStorageSnapshot("[]", "[]", "valid"), true);
assert.equal(canAdoptStorageSnapshot("[]", "[]", "missing"), true);
assert.equal(canAdoptStorageSnapshot('[{"id":1}]', "[]", "valid"), false);
assert.equal(canAdoptStorageSnapshot("[]", "[]", "invalid"), false);

const listeners = new Map();
const targetWindow = {
  addEventListener: (type, listener) => listeners.set(type, listener),
  removeEventListener: (type) => listeners.delete(type),
};
let storageEvents = 0;
const unsubscribe = subscribeToStorageChanges(
  "products",
  () => {
    storageEvents += 1;
  },
  targetWindow
);
listeners.get("storage")({ key: "cart" });
listeners.get("storage")({ key: "products" });
assert.equal(storageEvents, 1);
unsubscribe();
assert.equal(listeners.has("storage"), false);

const remoteStorage = createMemoryStorage({ cart: "[]" });
const eventListeners = new Map();
const eventWindow = {
  addEventListener(type, listener) {
    if (!eventListeners.has(type)) eventListeners.set(type, new Set());
    eventListeners.get(type).add(listener);
  },
  removeEventListener(type, listener) {
    eventListeners.get(type)?.delete(listener);
  },
  dispatchStorageEvent(event) {
    eventListeners.get("storage")?.forEach((listener) => listener(event));
  },
  dispatchEvent() {},
};
const remoteTab = createHookHarness([], remoteStorage, eventWindow);
try {
  const initialWrites = remoteStorage.getWriteCount();
  const remoteCart = [{ id: 5, quantity: 2 }];
  remoteStorage.setExternally("cart", JSON.stringify(remoteCart));
  eventWindow.dispatchStorageEvent({ key: "cart" });
  assert.deepEqual(remoteTab.getValue(), remoteCart);
  remoteTab.render();
  assert.equal(remoteStorage.getWriteCount(), initialWrites);
} finally {
  remoteTab.restoreGlobals();
}

const conflictStorage = createMemoryStorage({ cart: "[]" });
const conflictWindow = {
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {},
};
const staleTab = createHookHarness([], conflictStorage, conflictWindow);
try {
  const remoteCart = [{ id: 6, quantity: 1 }];
  conflictStorage.setExternally("cart", JSON.stringify(remoteCart));
  const localCart = [{ id: 7, quantity: 1 }];
  const storedBeforeConflict = conflictStorage.getItem("cart");
  staleTab.setValue(localCart);
  staleTab.render();
  assert.deepEqual(staleTab.getValue(), localCart);
  assert.equal(conflictStorage.getItem("cart"), storedBeforeConflict);
} finally {
  staleTab.restoreGlobals();
}

const existingLog = {
  id: "existing-log",
  action: "product_created",
  entityType: "product",
  description: "Created a product",
  timestamp: "2026-01-01T00:00:00.000Z",
};
const newerLogs = [
  {
    ...existingLog,
    id: "newer-tab-log",
    description: "Added from another tab",
  },
  existingLog,
];
const originalLogRaw = JSON.stringify([existingLog]);
const newerLogRaw = JSON.stringify(newerLogs);
let activityReads = 0;
let persistedActivityRaw = originalLogRaw;
const racingActivityStorage = {
  getItem(key) {
    if (key !== ACTIVITY_LOG_STORAGE_KEY) return null;
    activityReads += 1;
    if (activityReads === 2) persistedActivityRaw = newerLogRaw;
    return activityReads === 1 ? originalLogRaw : persistedActivityRaw;
  },
  setItem(key, value) {
    if (key === ACTIVITY_LOG_STORAGE_KEY) persistedActivityRaw = String(value);
  },
};

const activityResult = logActivity(
  {
    action: ACTIVITY_ACTIONS.PRODUCT_UPDATED,
    entityType: ACTIVITY_ENTITY_TYPES.PRODUCT,
    entityId: "product-1",
    description: "Updated product from current tab",
    timestamp: "2026-01-02T00:00:00.000Z",
  },
  { storage: racingActivityStorage, allowDuplicate: true }
);
assert.equal(activityResult.success, false);
assert.equal(persistedActivityRaw, newerLogRaw);

console.log("✅ Cross-tab storage synchronization and conflict checks passed.");
