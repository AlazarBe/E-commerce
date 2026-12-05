const reportedStorageIssues = new Set();

const reportStorageReadIssue = (key, status, error) => {
  if (reportedStorageIssues.has(key)) return;
  reportedStorageIssues.add(key);

  if (status === "unavailable") {
    console.error(`Could not read "${key}" from local storage.`, error);
    return;
  }

  console.warn(
    `Local storage data for "${key}" is invalid. The fallback is in use and the stored value is being preserved.`
  );
};

/**
 * Reads a JSON array while distinguishing missing data from unreadable data.
 *
 * @param {string} key
 * @param {Array} [fallback=[]]
 * @param {Storage|null} [storage]
 * @returns {{ value: Array, status: "valid"|"missing"|"invalid"|"unavailable" }}
 */
export const readArrayFromStorage = (
  key,
  fallback = [],
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  const safeFallback = Array.isArray(fallback) ? fallback : [];

  if (!storage || typeof key !== "string" || !key) {
    return { value: safeFallback, status: "unavailable", raw: null };
  }

  let raw;
  try {
    raw = storage.getItem(key);
  } catch (error) {
    reportStorageReadIssue(key, "unavailable", error);
    return { value: safeFallback, status: "unavailable", raw: null };
  }

  if (raw === null || raw === undefined) {
    return { value: safeFallback, status: "missing", raw: null };
  }

  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { value: parsed, status: "valid", raw };
    }
  } catch (error) {
    reportStorageReadIssue(key, "invalid", error);
    return { value: safeFallback, status: "invalid", raw };
  }

  reportStorageReadIssue(key, "invalid");
  return { value: safeFallback, status: "invalid", raw };
};

export const shouldPersistStorageState = (initialRead, currentState) => {
  const storageWasUnreadable =
    initialRead?.status === "invalid" || initialRead?.status === "unavailable";
  return !storageWasUnreadable || currentState !== initialRead.value;
};

/**
 * Safely reads and parses a JSON array from Web Storage without throwing on
 * missing keys, malformed JSON, or non-array values, and without mutating storage.
 *
 * @param {string} key
 * @param {Array} [fallback=[]]
 * @param {Storage|null} [storage]
 * @returns {Array}
 */
export const safeReadArrayFromStorage = (key, fallback = [], storage) =>
  readArrayFromStorage(key, fallback, storage).value;
