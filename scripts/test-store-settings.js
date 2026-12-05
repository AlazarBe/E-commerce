/* global process */
/**
 * Verification tests for Store Settings utilities, persistence, shipping, currency, and invoice integration.
 */

import assert from "node:assert/strict";
import {
  calculateCheckoutShipping,
  checkMinimumOrderAmount,
  DEFAULT_STORE_SETTINGS,
  formatStoreAddress,
  formatStoreCurrency,
  formatStoreDate,
  loadStoreSettings,
  readStoreSettingsFromStorage,
  resetStoreSettingsInStorage,
  saveStoreSettingsToStorage,
  STORE_SETTINGS_STORAGE_KEY,
  validateStoreSettings,
} from "../src/utils/storeSettingsUtils.js";
import {
  buildInvoiceStoreInfo,
  getInvoiceNumber,
  getOrderFinancials,
} from "../src/utils/invoiceUtils.js";

const results = [];

function runScenario(num, name, fn) {
  try {
    fn();
    results.push({ num, name, passed: true });
    console.log(`✅ Scenario ${num}: ${name} - PASSED`);
  } catch (err) {
    results.push({ num, name, passed: false, error: err.message });
    console.error(`❌ Scenario ${num}: ${name} - FAILED:`, err.message);
  }
}

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    keys: () => Array.from(store.keys()),
  };
}

runScenario(1, "Default settings preserve Ethiopian Birr (ETB) and existing store defaults", () => {
  const storage = createMemoryStorage();
  const loaded = loadStoreSettings(storage);

  assert.equal(loaded.storeName, "My Store");
  assert.equal(loaded.currencyCode, "ETB");
  assert.equal(loaded.currencySymbol, "Birr");
  assert.equal(loaded.currencyPosition, "after");
  assert.equal(loaded.defaultShippingFee, 100);
  assert.equal(loaded.freeShippingEnabled, false);
  assert.equal(loaded.invoicePrefix, "INV");
  assert.equal(formatStoreCurrency(1500, loaded), "1,500 Birr");
});

runScenario(2, "Saving settings persists as a single object and survives reload", () => {
  const storage = createMemoryStorage();
  const custom = {
    ...DEFAULT_STORE_SETTINGS,
    storeName: "Habesha Mart",
    storeDescription: "Curated Ethiopian Goods",
    storeLogo: "https://example.com/logo.png",
    storeEmail: "hello@habeshamart.et",
    storePhone: "+251 11 555 1234",
    streetAddress: "Kazanchis",
    city: "Addis Ababa",
    country: "Ethiopia",
    postalCode: "1000",
    currencyCode: "USD",
    currencySymbol: "$",
    currencyPosition: "before",
    locale: "en-US",
    dateFormat: "iso",
    defaultShippingFee: 15,
    freeShippingEnabled: true,
    freeShippingThreshold: 200,
    minimumOrderAmount: 25,
    invoicePrefix: "HM",
    invoiceFooter: "Thank you for supporting local artisans.",
    taxPercentage: 15,
  };

  saveStoreSettingsToStorage(custom, storage);
  assert.deepEqual(storage.keys(), [STORE_SETTINGS_STORAGE_KEY]);

  const reloaded = loadStoreSettings(storage);
  assert.equal(reloaded.storeName, "Habesha Mart");
  assert.equal(reloaded.currencySymbol, "$");
  assert.equal(reloaded.currencyPosition, "before");
  assert.equal(reloaded.defaultShippingFee, 15);
  assert.equal(reloaded.freeShippingEnabled, true);
  assert.equal(reloaded.freeShippingThreshold, 200);
  assert.equal(reloaded.minimumOrderAmount, 25);
  assert.equal(reloaded.invoicePrefix, "HM");
  assert.equal(reloaded.taxPercentage, 15);
  assert.equal(formatStoreAddress(reloaded), "Kazanchis, Addis Ababa, 1000, Ethiopia");
  assert.equal(formatStoreCurrency(1500, reloaded), "$1,500");
  assert.equal(formatStoreDate("2026-11-26T10:00:00.000Z", reloaded), "2026-11-26");
});

runScenario(3, "Resetting defaults restores factory settings in storage", () => {
  const storage = createMemoryStorage();
  saveStoreSettingsToStorage(
    { ...DEFAULT_STORE_SETTINGS, storeName: "Temp Store", defaultShippingFee: 250 },
    storage
  );
  const reset = resetStoreSettingsInStorage(storage);
  const reloaded = loadStoreSettings(storage);

  assert.equal(reset.storeName, "My Store");
  assert.equal(reloaded.storeName, "My Store");
  assert.equal(reloaded.defaultShippingFee, 100);
  assert.equal(reloaded.currencyCode, "ETB");
});

runScenario(4, "Validation rejects invalid or negative settings", () => {
  const bad = validateStoreSettings({
    ...DEFAULT_STORE_SETTINGS,
    storeName: "   ",
    storeEmail: "not-an-email",
    currencySymbol: "",
    defaultShippingFee: -50,
    freeShippingThreshold: -10,
    minimumOrderAmount: -5,
    invoicePrefix: "INV BAD!",
    taxPercentage: 120,
  });

  assert.equal(bad.valid, false);
  assert.ok(bad.errors.storeName);
  assert.ok(bad.errors.storeEmail);
  assert.ok(bad.errors.currencySymbol);
  assert.ok(bad.errors.defaultShippingFee);
  assert.ok(bad.errors.freeShippingThreshold);
  assert.ok(bad.errors.minimumOrderAmount);
  assert.ok(bad.errors.invoicePrefix);
  assert.ok(bad.errors.taxPercentage);

  const negativeTax = validateStoreSettings({
    ...DEFAULT_STORE_SETTINGS,
    taxPercentage: -1,
  });
  assert.equal(negativeTax.valid, false);
  assert.ok(negativeTax.errors.taxPercentage);
});

runScenario(5, "Shipping fee, free shipping threshold, and minimum order integrate cleanly", () => {
  const settings = {
    ...DEFAULT_STORE_SETTINGS,
    defaultShippingFee: 180,
    freeShippingEnabled: true,
    freeShippingThreshold: 2000,
    minimumOrderAmount: 500,
  };

  // Empty cart -> 0 shipping
  assert.equal(calculateCheckoutShipping(0, 0, settings).shippingFee, 0);

  // Below threshold -> configured defaultShippingFee (180)
  const below = calculateCheckoutShipping(1500, 2, settings);
  assert.equal(below.shippingFee, 180);
  assert.equal(below.isFreeShippingApplied, false);
  assert.equal(below.amountRemainingForFreeShipping, 500);

  // At or above threshold -> 0 shipping
  const atThreshold = calculateCheckoutShipping(2000, 2, settings);
  assert.equal(atThreshold.shippingFee, 0);
  assert.equal(atThreshold.isFreeShippingApplied, true);

  // Disabled free shipping -> always defaultShippingFee
  const disabled = calculateCheckoutShipping(5000, 2, {
    ...settings,
    freeShippingEnabled: false,
  });
  assert.equal(disabled.shippingFee, 180);
  assert.equal(disabled.isFreeShippingApplied, false);

  // Minimum order checks
  const tooLow = checkMinimumOrderAmount(350, settings);
  assert.equal(tooLow.belowMinimum, true);
  assert.equal(tooLow.remainingAmount, 150);

  const ok = checkMinimumOrderAmount(500, settings);
  assert.equal(ok.belowMinimum, false);
});

runScenario(6, "Invoice settings apply to new orders while preserving historical orders", () => {
  const customSettings = {
    ...DEFAULT_STORE_SETTINGS,
    storeName: "Addis Goods",
    storeLogo: "https://example.com/addis.png",
    storeEmail: "billing@addisgoods.et",
    invoicePrefix: "AG",
    invoiceFooter: "All sales final after 7 days.",
    showStoreInfoOnInvoice: true,
    taxPercentage: 15,
  };

  const info = buildInvoiceStoreInfo(customSettings);
  assert.equal(info.name, "Addis Goods");
  assert.equal(info.logo, "https://example.com/addis.png");
  assert.equal(info.invoiceFooter, "All sales final after 7 days.");

  // New order without persisted invoiceNumber gets configured prefix
  const newOrder = {
    id: "ord_new_123",
    date: "2026-11-26T10:00:00.000Z",
    items: [{ id: 1, name: "Headphones", price: 1500, quantity: 1 }],
    subtotal: 1500,
    shippingFee: 180,
    discountAmount: 0,
    total: 1680,
  };
  const newInv = getInvoiceNumber(newOrder, info.invoicePrefix);
  assert.ok(newInv.startsWith("AG-20261126-"));

  // Existing historical order keeps its stored invoiceNumber & historical shippingFee (100)
  const legacyOrder = {
    id: "ord_old_999",
    date: "2026-11-01T10:00:00.000Z",
    invoiceNumber: "INV-20261101-DEADBEEF",
    items: [{ id: 1, name: "Headphones", price: 1500, quantity: 1 }],
    subtotal: 1500,
    shippingFee: 100,
    discountAmount: 0,
    total: 1600,
  };
  assert.equal(getInvoiceNumber(legacyOrder, info.invoicePrefix), "INV-20261101-DEADBEEF");
  const legacyFin = getOrderFinancials(legacyOrder);
  assert.equal(legacyFin.shippingFee, 100);
  assert.equal(legacyFin.total, 1600);
});

runScenario(7, "Malformed settings fall back without overwriting the recoverable raw value", () => {
  const storage = createMemoryStorage();
  storage.setItem(STORE_SETTINGS_STORAGE_KEY, "{bad");

  const result = readStoreSettingsFromStorage(storage);
  assert.equal(result.status, "invalid");
  assert.deepEqual(result.settings, DEFAULT_STORE_SETTINGS);
  assert.equal(storage.getItem(STORE_SETTINGS_STORAGE_KEY), "{bad");
  assert.deepEqual(loadStoreSettings(storage), DEFAULT_STORE_SETTINGS);
  assert.equal(storage.getItem(STORE_SETTINGS_STORAGE_KEY), "{bad");
});

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} store settings unit scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
