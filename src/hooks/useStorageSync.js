import { useCallback, useEffect, useRef } from "react";
import {
  canAdoptStorageSnapshot,
  readStorageSnapshot,
  reportStorageSyncConflict,
  subscribeToStorageChanges,
  writeJsonWithConflictCheck,
} from "../utils/storageSyncUtils.js";

function useStorageSync({
  key,
  value,
  setValue,
  initialSnapshot,
  fallback,
  normalize = (storedValue) => storedValue,
  serialize = (state) => JSON.stringify(state),
  onRemoteState,
  getCurrentValue,
}) {
  const currentValueRef = useRef(value);
  const setValueRef = useRef(setValue);
  const fallbackRef = useRef(fallback);
  const normalizeRef = useRef(normalize);
  const serializeRef = useRef(serialize);
  const onRemoteStateRef = useRef(onRemoteState);
  const getCurrentValueRef = useRef(getCurrentValue);
  const lastRawRef = useRef(initialSnapshot.raw);
  const lastSerializedRef = useRef(serialize(value));
  const initialValueRef = useRef(value);
  const preserveInitialRef = useRef(
    initialSnapshot.status === "invalid" ||
      initialSnapshot.status === "unavailable"
  );
  const persistValue = useCallback(
    (nextValue) => {
      const result = writeJsonWithConflictCheck(
        key,
        nextValue,
        lastRawRef.current,
        undefined,
        serializeRef.current
      );
      if (result.status === "conflict") {
        reportStorageSyncConflict(key);
        return {
          success: false,
          reason: "This value changed in another tab. Reload and retry.",
        };
      }
      if (result.status !== "saved" && result.status !== "unchanged") {
        console.error(`Could not persist "${key}" to local storage.`, result.error);
        return {
          success: false,
          reason: "This value could not be saved to local storage.",
        };
      }

      lastRawRef.current = result.raw;
      lastSerializedRef.current = result.serialized;
      preserveInitialRef.current = false;
      return { success: true };
    },
    [key]
  );

  const serializedValue = serialize(value);

  useEffect(() => {
    currentValueRef.current = value;
    setValueRef.current = setValue;
    fallbackRef.current = fallback;
    normalizeRef.current = normalize;
    serializeRef.current = serialize;
    onRemoteStateRef.current = onRemoteState;
    getCurrentValueRef.current = getCurrentValue;
  }, [
    value,
    setValue,
    fallback,
    normalize,
    serialize,
    onRemoteState,
    getCurrentValue,
  ]);

  useEffect(() => {
    const latestValue =
      getCurrentValueRef.current?.() ?? currentValueRef.current;
    if (
      preserveInitialRef.current &&
      latestValue === initialValueRef.current
    ) {
      return;
    }

    persistValue(latestValue);
  }, [key, value, serializedValue, persistValue]);

  useEffect(
    () =>
      subscribeToStorageChanges(key, () => {
        const snapshot = readStorageSnapshot(key);
        const currentValue =
          getCurrentValueRef.current?.() ?? currentValueRef.current;
        const currentSerialized = serializeRef.current(currentValue);
        if (
          !canAdoptStorageSnapshot(
            currentSerialized,
            lastSerializedRef.current,
            snapshot.status
          )
        ) {
          if (snapshot.status === "valid" || snapshot.status === "missing") {
            reportStorageSyncConflict(key);
          }
          return;
        }

        const storedValue =
          snapshot.status === "missing"
            ? fallbackRef.current
            : snapshot.value;
        let nextValue;
        try {
          nextValue = normalizeRef.current(storedValue);
        } catch (error) {
          console.error(`Could not apply the cross-tab update for "${key}".`, error);
          return;
        }

        lastRawRef.current = snapshot.raw;
        lastSerializedRef.current = serializeRef.current(nextValue);
        currentValueRef.current = nextValue;
        onRemoteStateRef.current?.(nextValue);
        setValueRef.current(nextValue);
      }),
    [key]
  );

  return persistValue;
}

export default useStorageSync;
