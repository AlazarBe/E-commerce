import { useCallback, useEffect, useState } from "react";
import { ThemeContext } from "./themeContext";
import {
  applyDocumentTheme,
  getSavedTheme,
  isTheme,
  persistThemePreference,
  THEME_STORAGE_KEY,
} from "../utils/themeUtils";

function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(getSavedTheme);

  const setTheme = useCallback((nextTheme) => {
    if (!isTheme(nextTheme)) {
      console.error("Ignoring an unsupported theme preference.", nextTheme);
      return false;
    }

    setThemeState(nextTheme);
    applyDocumentTheme(nextTheme);
    return persistThemePreference(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  useEffect(() => {
    applyDocumentTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const syncTheme = (event) => {
      if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
      const nextTheme = getSavedTheme();
      setThemeState(nextTheme);
      applyDocumentTheme(nextTheme);
    };

    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export default ThemeProvider;
