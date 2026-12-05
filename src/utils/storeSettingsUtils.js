export const STORE_SETTINGS_STORAGE_KEY = "storeSettings";

export const CURRENCY_PRESETS = [
  { code: "ETB", name: "Ethiopian Birr (ETB)", symbol: "Birr", position: "after" },
  { code: "USD", name: "US Dollar (USD)", symbol: "$", position: "before" },
  { code: "EUR", name: "Euro (EUR)", symbol: "€", position: "before" },
  { code: "GBP", name: "British Pound (GBP)", symbol: "£", position: "before" },
  { code: "KES", name: "Kenyan Shilling (KES)", symbol: "KES", position: "after" },
];

export const LOCALE_OPTIONS = [
  { value: "en-US", label: "English (US) — en-US" },
  { value: "en-GB", label: "English (UK) — en-GB" },
  { value: "en-ET", label: "English (Ethiopia) — en-ET" },
  { value: "am-ET", label: "Amharic (Ethiopia) — am-ET" },
];

export const DATE_FORMAT_OPTIONS = [
  { value: "medium", label: "Medium (Nov 26, 2026)" },
  { value: "long", label: "Long (November 26, 2026)" },
  { value: "short", label: "Short (11/26/2026)" },
  { value: "iso", label: "ISO (2026-11-26)" },
];

export const DEFAULT_STORE_SETTINGS = {
  // General Store Information
  storeName: "My Store",
  storeDescription: "Quality Products & Everyday Essentials",
  storeLogo: "",
  storeEmail: "support@mystore.local",
  storePhone: "+251 11 000 0000",

  // Store Address
  country: "Ethiopia",
  city: "Addis Ababa",
  streetAddress: "Bole Road",
  postalCode: "",

  // Regional & Currency Settings
  currencyCode: "ETB",
  currencySymbol: "Birr",
  currencyPosition: "after",
  locale: "en-US",
  dateFormat: "medium",

  // Order & Shipping Settings
  defaultShippingFee: 100,
  freeShippingEnabled: false,
  freeShippingThreshold: 0,
  minimumOrderAmount: 0,

  // Invoice Settings
  invoicePrefix: "INV",
  invoiceFooter: "",
  showStoreInfoOnInvoice: true,
  taxPercentage: 0,
};

const toNonNegativeNumber = (value, fallback) => {
  if (value === "" || value === null || value === undefined) return fallback;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
};

/**
 * Merges raw/partial settings with `DEFAULT_STORE_SETTINGS`, ensuring valid types.
 *
 * @param {Object|null|undefined} raw
 * @returns {Object}
 */
export const normalizeStoreSettings = (raw) => {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_STORE_SETTINGS };
  }

  const currencyPosition =
    raw.currencyPosition === "before" || raw.currencyPosition === "after"
      ? raw.currencyPosition
      : DEFAULT_STORE_SETTINGS.currencyPosition;

  const dateFormat = ["medium", "long", "short", "iso"].includes(raw.dateFormat)
    ? raw.dateFormat
    : DEFAULT_STORE_SETTINGS.dateFormat;

  const rawPrefix =
    typeof raw.invoicePrefix === "string" ? raw.invoicePrefix.trim().toUpperCase() : "";
  const invoicePrefix = rawPrefix || DEFAULT_STORE_SETTINGS.invoicePrefix;

  const taxNum = Number(raw.taxPercentage);
  const taxPercentage =
    Number.isFinite(taxNum) && taxNum >= 0 && taxNum <= 100
      ? taxNum
      : DEFAULT_STORE_SETTINGS.taxPercentage;

  return {
    storeName:
      typeof raw.storeName === "string" && raw.storeName.trim()
        ? raw.storeName.trim()
        : DEFAULT_STORE_SETTINGS.storeName,
    storeDescription:
      typeof raw.storeDescription === "string"
        ? raw.storeDescription.trim()
        : DEFAULT_STORE_SETTINGS.storeDescription,
    storeLogo:
      typeof raw.storeLogo === "string" ? raw.storeLogo.trim() : "",
    storeEmail:
      typeof raw.storeEmail === "string" && raw.storeEmail.trim()
        ? raw.storeEmail.trim()
        : DEFAULT_STORE_SETTINGS.storeEmail,
    storePhone:
      typeof raw.storePhone === "string"
        ? raw.storePhone.trim()
        : DEFAULT_STORE_SETTINGS.storePhone,
    country:
      typeof raw.country === "string"
        ? raw.country.trim()
        : DEFAULT_STORE_SETTINGS.country,
    city:
      typeof raw.city === "string"
        ? raw.city.trim()
        : DEFAULT_STORE_SETTINGS.city,
    streetAddress:
      typeof raw.streetAddress === "string"
        ? raw.streetAddress.trim()
        : DEFAULT_STORE_SETTINGS.streetAddress,
    postalCode:
      typeof raw.postalCode === "string" ? raw.postalCode.trim() : "",
    currencyCode:
      typeof raw.currencyCode === "string" && raw.currencyCode.trim()
        ? raw.currencyCode.trim().toUpperCase()
        : DEFAULT_STORE_SETTINGS.currencyCode,
    currencySymbol:
      typeof raw.currencySymbol === "string" && raw.currencySymbol.trim()
        ? raw.currencySymbol.trim()
        : DEFAULT_STORE_SETTINGS.currencySymbol,
    currencyPosition,
    locale:
      typeof raw.locale === "string" && raw.locale.trim()
        ? raw.locale.trim()
        : DEFAULT_STORE_SETTINGS.locale,
    dateFormat,
    defaultShippingFee: toNonNegativeNumber(
      raw.defaultShippingFee,
      DEFAULT_STORE_SETTINGS.defaultShippingFee
    ),
    freeShippingEnabled: Boolean(raw.freeShippingEnabled),
    freeShippingThreshold: toNonNegativeNumber(
      raw.freeShippingThreshold,
      DEFAULT_STORE_SETTINGS.freeShippingThreshold
    ),
    minimumOrderAmount: toNonNegativeNumber(
      raw.minimumOrderAmount,
      DEFAULT_STORE_SETTINGS.minimumOrderAmount
    ),
    invoicePrefix,
    invoiceFooter:
      typeof raw.invoiceFooter === "string" ? raw.invoiceFooter.trim() : "",
    showStoreInfoOnInvoice:
      raw.showStoreInfoOnInvoice === undefined
        ? DEFAULT_STORE_SETTINGS.showStoreInfoOnInvoice
        : Boolean(raw.showStoreInfoOnInvoice),
    taxPercentage,
  };
};

/**
 * Validates candidate store settings form data before saving.
 *
 * @param {Object} candidate
 * @returns {{ valid: boolean, errors: Record<string, string>, settings: Object }}
 */
export const validateStoreSettings = (candidate = {}) => {
  const errors = {};

  const storeName =
    typeof candidate.storeName === "string" ? candidate.storeName.trim() : "";
  if (!storeName) {
    errors.storeName = "Store name is required.";
  }

  const storeEmail =
    typeof candidate.storeEmail === "string" ? candidate.storeEmail.trim() : "";
  if (!storeEmail) {
    errors.storeEmail = "Store email is required.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(storeEmail)) {
    errors.storeEmail = "Please enter a valid store email address.";
  }

  const currencySymbol =
    typeof candidate.currencySymbol === "string"
      ? candidate.currencySymbol.trim()
      : "";
  if (!currencySymbol) {
    errors.currencySymbol = "Currency symbol/display label is required.";
  }

  const shippingFee = Number(candidate.defaultShippingFee);
  if (
    candidate.defaultShippingFee === "" ||
    candidate.defaultShippingFee === null ||
    candidate.defaultShippingFee === undefined ||
    !Number.isFinite(shippingFee) ||
    shippingFee < 0
  ) {
    errors.defaultShippingFee = "Shipping fee must be 0 or greater.";
  }

  const threshold = Number(candidate.freeShippingThreshold);
  if (
    candidate.freeShippingThreshold !== "" &&
    candidate.freeShippingThreshold !== null &&
    candidate.freeShippingThreshold !== undefined &&
    (!Number.isFinite(threshold) || threshold < 0)
  ) {
    errors.freeShippingThreshold =
      "Free shipping threshold must be 0 or greater.";
  }

  const minOrder = Number(candidate.minimumOrderAmount);
  if (
    candidate.minimumOrderAmount !== "" &&
    candidate.minimumOrderAmount !== null &&
    candidate.minimumOrderAmount !== undefined &&
    (!Number.isFinite(minOrder) || minOrder < 0)
  ) {
    errors.minimumOrderAmount = "Minimum order amount must be 0 or greater.";
  }

  const prefix =
    typeof candidate.invoicePrefix === "string"
      ? candidate.invoicePrefix.trim().toUpperCase()
      : "";
  if (!prefix) {
    errors.invoicePrefix = "Invoice prefix is required (e.g., INV).";
  } else if (!/^[A-Z0-9-]{1,10}$/.test(prefix)) {
    errors.invoicePrefix =
      "Invoice prefix must be 1–10 alphanumeric characters or hyphens.";
  }

  const taxPct =
    candidate.taxPercentage === "" ||
    candidate.taxPercentage === null ||
    candidate.taxPercentage === undefined
      ? 0
      : Number(candidate.taxPercentage);
  if (!Number.isFinite(taxPct) || taxPct < 0 || taxPct > 100) {
    errors.taxPercentage = "Tax/VAT percentage must be between 0 and 100.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    settings: normalizeStoreSettings(candidate),
  };
};

/**
 * Loads store settings from a Storage-compatible object (defaults to localStorage).
 *
 * @param {Storage} [storage]
 * @returns {Object}
 */
export const loadStoreSettings = (
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  return readStoreSettingsFromStorage(storage).settings;
};

export const readStoreSettingsFromStorage = (
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  const fallback = { ...DEFAULT_STORE_SETTINGS };
  if (!storage) return { settings: fallback, status: "unavailable", raw: null };

  let raw;
  try {
    raw = storage.getItem(STORE_SETTINGS_STORAGE_KEY);
  } catch (error) {
    console.error("Could not read store settings from local storage.", error);
    return { settings: fallback, status: "unavailable", raw: null };
  }

  if (raw === null || raw === undefined) {
    return { settings: fallback, status: "missing", raw: null };
  }

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      console.warn(
        "Local storage data for store settings is invalid. Defaults are in use and the stored value is being preserved."
      );
      return { settings: fallback, status: "invalid", raw };
    }
    return {
      settings: normalizeStoreSettings(parsed),
      status: "valid",
      raw,
    };
  } catch {
    console.warn(
      "Local storage data for store settings is invalid. Defaults are in use and the stored value is being preserved."
    );
    return { settings: fallback, status: "invalid", raw };
  }
};

/**
 * Persists store settings as a single JSON object in storage.
 *
 * @param {Object} settings
 * @param {Storage} [storage]
 * @returns {Object}
 */
export const saveStoreSettingsToStorage = (
  settings,
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  const normalized = normalizeStoreSettings(settings);
  if (storage) {
    storage.setItem(STORE_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  }
  return normalized;
};

/**
 * Resets store settings in storage back to `DEFAULT_STORE_SETTINGS`.
 *
 * @param {Storage} [storage]
 * @returns {Object}
 */
export const resetStoreSettingsInStorage = (
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  const defaults = { ...DEFAULT_STORE_SETTINGS };
  if (storage) {
    storage.setItem(STORE_SETTINGS_STORAGE_KEY, JSON.stringify(defaults));
  }
  return defaults;
};

/**
 * Computes formatted full store address from store address fields.
 *
 * @param {Object} [settings]
 * @returns {string}
 */
export const formatStoreAddress = (settings = DEFAULT_STORE_SETTINGS) => {
  const s = settings || DEFAULT_STORE_SETTINGS;
  return [s.streetAddress, s.city, s.postalCode, s.country]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean)
    .join(", ");
};

/**
 * Calculates checkout shipping fee using configured default fee and free-shipping threshold.
 *
 * @param {number} subtotal
 * @param {number} itemCount
 * @param {Object} [settings]
 * @returns {{
 *   shippingFee: number,
 *   isFreeShippingApplied: boolean,
 *   amountRemainingForFreeShipping: number
 * }}
 */
export const calculateCheckoutShipping = (
  subtotal,
  itemCount,
  settings = DEFAULT_STORE_SETTINGS
) => {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const s = settings || DEFAULT_STORE_SETTINGS;

  if (!itemCount || itemCount <= 0) {
    return {
      shippingFee: 0,
      isFreeShippingApplied: false,
      amountRemainingForFreeShipping: 0,
    };
  }

  const defaultFee = toNonNegativeNumber(
    s.defaultShippingFee,
    DEFAULT_STORE_SETTINGS.defaultShippingFee
  );
  const threshold = toNonNegativeNumber(s.freeShippingThreshold, 0);

  if (s.freeShippingEnabled && safeSubtotal >= threshold) {
    return {
      shippingFee: 0,
      isFreeShippingApplied: true,
      amountRemainingForFreeShipping: 0,
    };
  }

  return {
    shippingFee: defaultFee,
    isFreeShippingApplied: false,
    amountRemainingForFreeShipping: s.freeShippingEnabled
      ? Math.max(0, threshold - safeSubtotal)
      : 0,
  };
};

/**
 * Checks whether an order subtotal meets the configured minimum order amount.
 *
 * @param {number} subtotal
 * @param {Object} [settings]
 * @returns {{ belowMinimum: boolean, minimumAmount: number, remainingAmount: number }}
 */
export const checkMinimumOrderAmount = (
  subtotal,
  settings = DEFAULT_STORE_SETTINGS
) => {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const minAmount = toNonNegativeNumber(settings?.minimumOrderAmount, 0);
  const belowMinimum = minAmount > 0 && safeSubtotal < minAmount;
  return {
    belowMinimum,
    minimumAmount: minAmount,
    remainingAmount: belowMinimum ? Math.max(0, minAmount - safeSubtotal) : 0,
  };
};

/**
 * Formats a numerical amount using configured regional locale and currency settings
 * without mutating stored numeric values.
 *
 * @param {number} amount
 * @param {Object} [settings]
 * @returns {string}
 */
export const formatStoreCurrency = (
  amount,
  settings = DEFAULT_STORE_SETTINGS
) => {
  const s = settings || DEFAULT_STORE_SETTINGS;
  const num = Number(amount);
  const safeNum = Number.isFinite(num) ? num : 0;
  const locale = s.locale || DEFAULT_STORE_SETTINGS.locale;
  const symbol = s.currencySymbol || DEFAULT_STORE_SETTINGS.currencySymbol;
  const position = s.currencyPosition || DEFAULT_STORE_SETTINGS.currencyPosition;

  let formattedNum;
  try {
    formattedNum = safeNum.toLocaleString(locale, {
      maximumFractionDigits: 2,
    });
  } catch {
    formattedNum = safeNum.toLocaleString("en-US", {
      maximumFractionDigits: 2,
    });
  }

  return position === "before"
    ? `${symbol}${formattedNum}`
    : `${formattedNum} ${symbol}`;
};

/**
 * Formats a date string according to configured locale and date format settings.
 *
 * @param {string|Date|number} dateInput
 * @param {Object} [settings]
 * @param {string} [fallback]
 * @returns {string}
 */
export const formatStoreDate = (
  dateInput,
  settings = DEFAULT_STORE_SETTINGS,
  fallback = "N/A"
) => {
  if (!dateInput) return fallback;
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return fallback;

  const s = settings || DEFAULT_STORE_SETTINGS;
  const format = s.dateFormat || "medium";
  const locale = s.locale || "en-US";

  if (format === "iso") {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  const options =
    format === "long"
      ? { year: "numeric", month: "long", day: "numeric" }
      : format === "short"
        ? { year: "numeric", month: "numeric", day: "numeric" }
        : { year: "numeric", month: "short", day: "numeric" };

  try {
    return date.toLocaleDateString(locale, options);
  } catch {
    return date.toLocaleDateString("en-US", options);
  }
};
