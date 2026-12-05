export const THEME_STORAGE_KEY = "ecommerce-theme";
export const LIGHT_THEME = "light";
export const DARK_THEME = "dark";

export const isTheme = (value) =>
  value === LIGHT_THEME || value === DARK_THEME;

export const getSavedTheme = (
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  if (!storage) return LIGHT_THEME;

  try {
    const savedTheme = storage.getItem(THEME_STORAGE_KEY);
    return isTheme(savedTheme) ? savedTheme : LIGHT_THEME;
  } catch (error) {
    console.error("Could not read the theme preference from local storage.", error);
    return LIGHT_THEME;
  }
};

export const persistThemePreference = (
  theme,
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  if (!isTheme(theme)) {
    throw new TypeError("Theme preference must be either light or dark.");
  }
  if (!storage) {
    console.error("Could not save the theme preference: local storage is unavailable.");
    return false;
  }

  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch (error) {
    console.error("Could not save the theme preference to local storage.", error);
    return false;
  }
};

export const applyDocumentTheme = (
  theme,
  documentRef = typeof document !== "undefined" ? document : null
) => {
  if (!isTheme(theme)) {
    throw new TypeError("Theme preference must be either light or dark.");
  }
  if (!documentRef?.documentElement) return false;

  documentRef.documentElement.dataset.theme = theme;
  return true;
};
