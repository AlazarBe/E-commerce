import { createContext } from "react";
import { DEFAULT_STORE_SETTINGS } from "../utils/storeSettingsUtils";

export const StoreSettingsContext = createContext({
  settings: DEFAULT_STORE_SETTINGS,
  updateSettings: () => ({ success: false, errors: {} }),
  resetSettings: () => {},
});
