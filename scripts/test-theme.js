import assert from "node:assert/strict";
import {
  applyDocumentTheme,
  DARK_THEME,
  getSavedTheme,
  isTheme,
  LIGHT_THEME,
  persistThemePreference,
  THEME_STORAGE_KEY,
} from "../src/utils/themeUtils.js";

const values = new Map();
const storage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, String(value)),
};

assert.equal(getSavedTheme(storage), LIGHT_THEME);
values.set(THEME_STORAGE_KEY, DARK_THEME);
assert.equal(getSavedTheme(storage), DARK_THEME);
values.set(THEME_STORAGE_KEY, "sepia");
assert.equal(getSavedTheme(storage), LIGHT_THEME);

assert.equal(isTheme(LIGHT_THEME), true);
assert.equal(isTheme(DARK_THEME), true);
assert.equal(isTheme("sepia"), false);
assert.equal(persistThemePreference(DARK_THEME, storage), true);
assert.equal(values.get(THEME_STORAGE_KEY), DARK_THEME);

const documentStub = { documentElement: { dataset: {} } };
assert.equal(applyDocumentTheme(DARK_THEME, documentStub), true);
assert.equal(documentStub.documentElement.dataset.theme, DARK_THEME);
assert.equal(applyDocumentTheme(LIGHT_THEME, documentStub), true);
assert.equal(documentStub.documentElement.dataset.theme, LIGHT_THEME);

assert.equal(
  persistThemePreference(DARK_THEME, {
    setItem() {
      throw new Error("storage denied");
    },
  }),
  false
);

console.log("✅ Theme preference storage and document application checks passed.");
