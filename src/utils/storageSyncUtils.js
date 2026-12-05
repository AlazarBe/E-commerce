export const STORAGE_SYNC_CONFLICT_EVENT = "storage-sync-conflict";

export const canAdoptStorageSnapshot = (
  currentSerialized,
  observedSerialized,
  status
) =>
  (status === "valid" || status === "missing") &&
  currentSerialized === observedSerialized;

export const readStorageSnapshot = (
  key,
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  if (!storage) return { raw: null, status: "unavailable", value: null };

  let raw;
  try {
    raw = storage.getItem(key);
  } catch (error) {
    console.error(`Could not read "${key}" from local storage.`, error);
    return { raw: null, status: "unavailable", value: null };
  }

  if (raw === null || raw === undefined) {
    return { raw: null, status: "missing", value: null };
  }

  try {
    return { raw, status: "valid", value: JSON.parse(raw) };
  } catch (error) {
    console.error(`Could not parse "${key}" from local storage.`, error);
    return { raw, status: "invalid", value: null };
  }
};

export const writeJsonWithConflictCheck = (
  key,
  value,
  expectedRaw,
  storage = typeof localStorage !== "undefined" ? localStorage : null,
  serialize = JSON.stringify
) => {
  if (!storage) {
    return { status: "unavailable", raw: null, error: new Error("Storage is unavailable.") };
  }

  let serialized;
  let currentRaw;
  try {
    serialized = serialize(value);
    currentRaw = storage.getItem(key);
  } catch (error) {
    return { status: "unavailable", raw: null, error };
  }

  if (typeof serialized !== "string") {
    return {
      status: "invalid",
      raw: currentRaw,
      error: new TypeError(`Value for "${key}" cannot be serialized.`),
    };
  }

  if (currentRaw === serialized) {
    return { status: "unchanged", raw: currentRaw, serialized };
  }

  if (currentRaw !== expectedRaw) {
    return { status: "conflict", raw: currentRaw, serialized };
  }

  try {
    storage.setItem(key, serialized);
    return { status: "saved", raw: serialized, serialized };
  } catch (error) {
    return { status: "unavailable", raw: currentRaw, error };
  }
};

export const subscribeToStorageChanges = (
  key,
  listener,
  targetWindow = typeof window !== "undefined" ? window : null
) => {
  const resolvedWindow = targetWindow;
  if (!resolvedWindow || typeof resolvedWindow.addEventListener !== "function") {
    return () => {};
  }

  const handleStorage = (event) => {
    if (event?.key === key || event?.key === null) listener(event);
  };
  resolvedWindow.addEventListener("storage", handleStorage);
  return () => resolvedWindow.removeEventListener("storage", handleStorage);
};

export const reportStorageSyncConflict = (key) => {
  const message =
    `Cross-tab update conflict for "${key}". The local update was not written; ` +
    "reload or reconcile this tab before trying again.";
  console.error(message);

  if (
    typeof window !== "undefined" &&
    typeof window.dispatchEvent === "function" &&
    typeof CustomEvent !== "undefined"
  ) {
    try {
      window.dispatchEvent(
        new CustomEvent(STORAGE_SYNC_CONFLICT_EVENT, {
          detail: { key },
        })
      );
    } catch (error) {
      console.error("Could not dispatch the storage conflict notification.", error);
    }
  }
};
