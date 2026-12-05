import { useCallback, useEffect, useState } from "react";
import { StoreSettingsContext } from "./storeSettingsContext";
import {
  DEFAULT_STORE_SETTINGS,
  normalizeStoreSettings,
  readStoreSettingsFromStorage,
  validateStoreSettings,
} from "../utils/storeSettingsUtils";
import useStorageSync from "../hooks/useStorageSync";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  logActivity,
} from "../utils/activityLogUtils";

function StoreSettingsProvider({ children }) {
  const [initialSettingsRead] = useState(() => readStoreSettingsFromStorage());
  const [settings, setSettings] = useState(initialSettingsRead.settings);
  const persistSettings = useStorageSync({
    key: "storeSettings",
    value: settings,
    setValue: setSettings,
    initialSnapshot: {
      ...initialSettingsRead,
      value: initialSettingsRead.settings,
    },
    fallback: DEFAULT_STORE_SETTINGS,
    normalize: (storedSettings) => {
      if (
        !storedSettings ||
        typeof storedSettings !== "object" ||
        Array.isArray(storedSettings)
      ) {
        throw new TypeError("Stored settings are not a valid settings object.");
      }
      return normalizeStoreSettings(storedSettings);
    },
  });

  useEffect(() => {
    if (typeof document !== "undefined" && settings?.storeName) {
      document.title = settings.storeName;
    }
  }, [settings?.storeName]);

  const updateSettings = useCallback((nextSettings) => {
    const validation = validateStoreSettings(nextSettings);
    if (!validation.valid) {
      return {
        success: false,
        errors: validation.errors,
        message: "Please fix the highlighted validation errors.",
      };
    }

    const previousSettings = settings;
    const saved = validation.settings;
    const persistence = persistSettings(saved);
    if (!persistence.success) {
      return {
        success: false,
        errors: {},
        message: persistence.reason,
      };
    }
    setSettings(saved);

    const changedKeys = Object.keys(DEFAULT_STORE_SETTINGS).filter(
      (key) => String(previousSettings[key] ?? "") !== String(saved[key] ?? "")
    );

    if (changedKeys.length > 0) {
      const changes = {};
      changedKeys.forEach((key) => {
        if (key === "storeLogo") {
          changes[key] = saved.storeLogo ? "Updated logo" : "Cleared logo";
        } else {
          changes[key] = {
            from: previousSettings[key] ?? "",
            to: saved[key] ?? "",
          };
        }
      });

      logActivity({
        action: ACTIVITY_ACTIONS.SETTINGS_UPDATED,
        entityType: ACTIVITY_ENTITY_TYPES.SETTINGS,
        entityId: "storeSettings",
        entityName: saved.storeName || "Store Settings",
        description: `Updated store settings (${changedKeys.join(", ")})`,
        metadata: {
          changedFields: changedKeys,
          changes,
        },
      });
    }

    return {
      success: true,
      errors: {},
      settings: saved,
      message: "Store settings saved successfully.",
    };
  }, [persistSettings, settings]);

  const resetSettings = useCallback(() => {
    const defaults = { ...DEFAULT_STORE_SETTINGS };
    const persistence = persistSettings(defaults);
    if (!persistence.success) {
      return {
        success: false,
        message: persistence.reason,
      };
    }
    setSettings(defaults);

    logActivity({
      action: ACTIVITY_ACTIONS.SETTINGS_RESET,
      entityType: ACTIVITY_ENTITY_TYPES.SETTINGS,
      entityId: "storeSettings",
      entityName: defaults.storeName || "Store Settings",
      description: "Reset store settings to default values",
    });

    return {
      success: true,
      settings: defaults,
      message: "Store settings reset to defaults.",
    };
  }, [persistSettings]);

  return (
    <StoreSettingsContext.Provider
      value={{
        settings: settings || DEFAULT_STORE_SETTINGS,
        updateSettings,
        resetSettings,
      }}
    >
      {children}
    </StoreSettingsContext.Provider>
  );
}

export default StoreSettingsProvider;
