/* global global, process */
/**
 * Focused verification tests for BUG-006:
 * - Bulk Edit variant stock protection & mixed updates
 * - CSV Import variant stock protection & accurate reporting
 * - RFC 4180 CSV parsing (commas in quotes, escaped "", BOM, empty/malformed rows, round-trip)
 * - Reload persistence via ProductProvider + localStorage
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { buildCsvString, parseCsv } from "../src/utils/analyticsUtils.js";
import {
  planBulkProductEdit,
  planInventoryCsvImport,
} from "../src/utils/inventoryUtils.js";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  loadActivityLogs,
  logActivity,
} from "../src/utils/activityLogUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;

const results = [];

async function runScenario(num, name, fn) {
  try {
    await fn();
    results.push({ num, name, passed: true });
    console.log(`✅ Scenario ${num}: ${name} - PASSED`);
  } catch (err) {
    results.push({ num, name, passed: false, error: err.stack || err.message });
    console.error(`❌ Scenario ${num}: ${name} - FAILED:`, err.message);
  }
}

function createMockStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
    setItem: (key, val) => {
      store[key] = String(val);
    },
    removeItem: (key) => {
      delete store[key];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
    snapshot: () => ({ ...store }),
  };
}

const createCatalog = () => [
  {
    id: 1,
    name: "Wireless Mouse",
    category: "Electronics",
    price: 50,
    stock: 20,
    image: "/mouse.jpg",
  },
  {
    id: 2,
    name: "USB-C Hub, 7-in-1",
    category: "Electronics",
    price: 80,
    stock: 15,
    image: "/hub.jpg",
  },
  {
    id: 3,
    name: 'Pro "Ultra" Stand, 15"',
    category: "Accessories",
    price: 120,
    stock: 8,
    image: "/stand.jpg",
  },
  {
    id: 4,
    name: "Graphic T-Shirt",
    category: "Fashion",
    price: 30,
    stock: 11,
    image: "/tshirt.jpg",
    variants: [
      { id: "v-s", size: "S", color: "Black", stock: 5 },
      { id: "v-m", size: "M", color: "White", stock: 6 },
    ],
  },
];

async function mountProductProviderWithStorage(vite, storage) {
  const previousStorage = global.localStorage;
  global.localStorage = storage;

  const { default: ProductProvider } = await vite.ssrLoadModule("/src/contexts/ProductContext.jsx");
  const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const prevDispatcher = internals.H;

  let hookIndex = 0;
  let isFirstRender = true;
  const hooks = [];
  const effects = [];
  let latestValue = null;

  const dispatcher = {
    useState(initial) {
      const idx = hookIndex++;
      if (isFirstRender) {
        const value = typeof initial === "function" ? initial() : initial;
        const setState = (action) => {
          const prev = hooks[idx].value;
          hooks[idx].value = typeof action === "function" ? action(prev) : action;
        };
        hooks[idx] = { value, setState };
      }
      return [hooks[idx].value, hooks[idx].setState];
    },
    useRef(initial) {
      const idx = hookIndex++;
      if (isFirstRender) hooks[idx] = { current: initial };
      return hooks[idx];
    },
    useCallback(fn) {
      const idx = hookIndex++;
      hooks[idx] = fn;
      return hooks[idx];
    },
    useMemo(fn) {
      const idx = hookIndex++;
      if (isFirstRender) hooks[idx] = fn();
      return hooks[idx];
    },
    useEffect(fn) {
      effects.push(fn);
    },
  };

  function render() {
    hookIndex = 0;
    effects.length = 0;
    internals.H = dispatcher;
    try {
      const el = ProductProvider({ children: null });
      latestValue = el.props.value;
    } finally {
      internals.H = prevDispatcher;
    }
    isFirstRender = false;
    effects.forEach((fx) => fx());
    return latestValue;
  }

  render();

  return {
    getValue: () => render(),
    cleanup: () => {
      internals.H = prevDispatcher;
      global.localStorage = previousStorage;
    },
  };
}

// --- BULK EDIT TESTS ---

await runScenario(1, "Bulk Edit: regular product stock adjustment succeeds and logs accurate movements/activity", () => {
  const products = createCatalog();
  const planAdd = planBulkProductEdit({
    productList: products,
    selectedProductIds: [1, 2],
    bulkStockDirection: "add",
    bulkStockQuantity: "5",
  });

  assert.equal(planAdd.ok, true);
  assert.equal(planAdd.toastType, "success");
  assert.equal(planAdd.updatedCount, 2);
  assert.equal(planAdd.movements.length, 2);
  assert.equal(planAdd.movements[0].movementType, "Bulk Restock");
  assert.equal(planAdd.movements[0].previousStock, 20);
  assert.equal(planAdd.movements[0].quantityAdded, 5);
  assert.equal(planAdd.movements[0].newStock, 25);
  assert.equal(planAdd.updatedProducts[0].stock, 25);
  assert.equal(planAdd.updatedProducts[1].stock, 20);

  const planRemove = planBulkProductEdit({
    productList: planAdd.updatedProducts,
    selectedProductIds: [1],
    bulkStockDirection: "remove",
    bulkStockQuantity: "10",
  });
  assert.equal(planRemove.ok, true);
  assert.equal(planRemove.movements[0].movementType, "Adjustment");
  assert.equal(planRemove.movements[0].quantityChanged, 10);
  assert.equal(planRemove.updatedProducts[0].stock, 15);
  assert.equal(planRemove.activity.metadata.stockUpdatedCount, 1);
  assert.equal(planRemove.activity.metadata.skippedVariantCount, 0);
});

await runScenario(2, "Bulk Edit: variant-only stock adjustment is rejected without mutating variant stock or movements", () => {
  const products = createCatalog();
  const plan = planBulkProductEdit({
    productList: products,
    selectedProductIds: [4],
    bulkStockDirection: "add",
    bulkStockQuantity: "10",
  });

  assert.equal(plan.ok, false);
  assert.equal(plan.toastType, "error");
  assert.match(plan.message, /variant/i);
  assert.match(plan.message, /individually/i);
  assert.equal(plan.skippedVariantStockProducts.length, 1);
  assert.equal(products[3].stock, 11);
  assert.equal(products[3].variants[0].stock, 5);
  assert.equal(products[3].variants[1].stock, 6);
});

await runScenario(3, "Bulk Edit: mixed selection applies price/category to all and stock only to regular products", () => {
  const products = createCatalog();
  const plan = planBulkProductEdit({
    productList: products,
    selectedProductIds: [1, 4],
    bulkCategory: "Accessories",
    bulkPriceDirection: "increase",
    bulkPriceType: "amount",
    bulkPriceValue: "10",
    bulkStockDirection: "add",
    bulkStockQuantity: "5",
  });

  assert.equal(plan.ok, true);
  assert.equal(plan.toastType, "info");
  assert.match(plan.message, /Skipped stock change for 1 variant product/i);
  assert.match(plan.message, /individually/i);

  // Regular product updated category, price, and stock
  assert.equal(plan.updatedProducts[0].category, "Accessories");
  assert.equal(plan.updatedProducts[0].price, 60);
  assert.equal(plan.updatedProducts[0].stock, 25);

  // Variant product updated category and price, but variant stocks and aggregate stock stayed intact
  assert.equal(plan.updatedProducts[3].category, "Accessories");
  assert.equal(plan.updatedProducts[3].price, 40);
  assert.equal(plan.updatedProducts[3].stock, 11);
  assert.equal(plan.updatedProducts[3].variants[0].stock, 5);
  assert.equal(plan.updatedProducts[3].variants[1].stock, 6);

  // Only 1 stock movement created (for regular product id 1)
  assert.equal(plan.movements.length, 1);
  assert.equal(plan.movements[0].productId, 1);
  assert.deepEqual(plan.activity.metadata.stockUpdatedProductNames, ["Wireless Mouse"]);
  assert.deepEqual(plan.activity.metadata.skippedVariantNames, ["Graphic T-Shirt"]);
});

// --- CSV PARSER & IMPORT TESTS ---

await runScenario(4, "RFC 4180 parseCsv parses quoted commas, escaped quotes, UTF-8 BOM, empty rows, and app exports", () => {
  const exported = "\uFEFF" + buildCsvString(
    ["Product Name", "Category", "Price", "Stock", "Status"],
    [
      ["USB-C Hub, 7-in-1", "Electronics", 80, 30, "In Stock"],
      ['Pro "Ultra" Stand, 15"', "Accessories", 120, 14, "In Stock"],
    ]
  );

  const csvWithBlanks = `${exported}\n\n   \n`;
  const parsed = parseCsv(csvWithBlanks);

  assert.equal(parsed.valid, true);
  assert.equal(parsed.rows.length, 3);
  assert.deepEqual(parsed.rows[0], ["Product Name", "Category", "Price", "Stock", "Status"]);
  assert.equal(parsed.rows[1][0], "USB-C Hub, 7-in-1");
  assert.equal(parsed.rows[1][3], "30");
  assert.equal(parsed.rows[2][0], 'Pro "Ultra" Stand, 15"');
  assert.equal(parsed.rows[2][3], "14");
});

await runScenario(5, "CSV Import: regular products including quoted commas & escaped quotes update accurately", () => {
  const products = createCatalog();
  const csv = [
    "Product Name,Category,Stock",
    '"USB-C Hub, 7-in-1","Electronics, Hardware",32',
    '"Pro ""Ultra"" Stand, 15""",Accessories,12',
    "Wireless Mouse,Electronics,40",
  ].join("\n");

  const plan = planInventoryCsvImport(csv, products);
  assert.equal(plan.ok, true);
  assert.equal(plan.toastType, "success");
  assert.equal(plan.updatedCount, 3);
  assert.equal(plan.skippedVariantCount, 0);
  assert.equal(plan.movements.length, 3);
  assert.equal(plan.updatedProducts[0].stock, 40);
  assert.equal(plan.updatedProducts[1].stock, 32);
  assert.equal(plan.updatedProducts[2].stock, 12);
});

await runScenario(6, "CSV Import: variant product stock is skipped and reported accurately without corrupting stock", () => {
  const products = createCatalog();

  // Case A: only variant product in CSV
  const variantOnlyCsv = "Product Name,Stock\nGraphic T-Shirt,99\n";
  const variantOnlyPlan = planInventoryCsvImport(variantOnlyCsv, products);
  assert.equal(variantOnlyPlan.ok, false);
  assert.equal(variantOnlyPlan.toastType, "error");
  assert.equal(variantOnlyPlan.updatedCount, 0);
  assert.equal(variantOnlyPlan.skippedVariantCount, 1);
  assert.match(variantOnlyPlan.message, /Skipped 1 variant product/i);
  assert.match(variantOnlyPlan.message, /individually/i);

  // Case B: mixed regular + variant + unmatched
  const mixedCsv = [
    "Product Name,Stock",
    "Wireless Mouse,27",
    "Graphic T-Shirt,99",
    "Nonexistent Gizmo,5",
  ].join("\n");
  const mixedPlan = planInventoryCsvImport(mixedCsv, products);
  assert.equal(mixedPlan.ok, true);
  assert.equal(mixedPlan.toastType, "info");
  assert.equal(mixedPlan.updatedCount, 1);
  assert.equal(mixedPlan.skippedVariantCount, 1);
  assert.equal(mixedPlan.unmatchedCount, 1);
  assert.equal(mixedPlan.movements.length, 1);
  assert.equal(mixedPlan.movements[0].productId, 1);
  assert.equal(mixedPlan.updatedProducts[0].stock, 27);
  // Variant stays untouched
  assert.equal(mixedPlan.updatedProducts[3].stock, 11);
  assert.equal(mixedPlan.updatedProducts[3].variants[0].stock, 5);
  assert.equal(mixedPlan.updatedProducts[3].variants[1].stock, 6);
  assert.deepEqual(mixedPlan.activitySummary.skippedVariantNames, ["Graphic T-Shirt"]);
  assert.match(mixedPlan.message, /1 product updated/i);
  assert.match(mixedPlan.message, /1 variant product skipped/i);
  assert.match(mixedPlan.message, /1 unmatched skipped/i);
});

await runScenario(7, "CSV Import: handles empty rows and malformed inputs safely without crashing", () => {
  const products = createCatalog();

  // Broken rows mixed with one valid row
  const noisyCsv = [
    "Product Name,Stock",
    "",
    "   ",
    "OnlyOneColumnRow",
    "Wireless Mouse,abc",
    "Wireless Mouse,-5",
    "Wireless Mouse,3.5",
    '"Broken"QuoteRow,12',
    "Wireless Mouse,25",
  ].join("\n");

  const noisyPlan = planInventoryCsvImport(noisyCsv, products);
  assert.equal(noisyPlan.ok, true);
  assert.equal(noisyPlan.updatedCount, 1);
  assert.equal(noisyPlan.invalidRowCount, 5);
  assert.equal(noisyPlan.updatedProducts[0].stock, 25);
  assert.match(noisyPlan.message, /5 invalid\/malformed rows skipped/i);

  // Unclosed quote across EOF rejected cleanly
  const unclosedCsv = 'Product Name,Stock\n"Unclosed Name,10';
  const unclosedPlan = planInventoryCsvImport(unclosedCsv, products);
  assert.equal(unclosedPlan.ok, false);
  assert.equal(unclosedPlan.toastType, "error");
  assert.match(unclosedPlan.message, /unclosed/i);

  // Header only
  const headerOnlyPlan = planInventoryCsvImport("Product Name,Stock\n\n", products);
  assert.equal(headerOnlyPlan.ok, false);
  assert.match(headerOnlyPlan.message, /no product records/i);
});

await runScenario(8, "Bulk stock edits reject fractional and unsafe quantities without modifying variant stock", () => {
  const products = createCatalog();
  const originalProducts = JSON.stringify(products);

  for (const stockQuantity of ["1.5", "9007199254740992"]) {
    const plan = planBulkProductEdit({
      productList: products,
      selectedProductIds: [4],
      bulkStockDirection: "add",
      bulkStockQuantity: stockQuantity,
    });
    assert.equal(plan.ok, false);
    assert.match(plan.message, /whole stock quantity/i);
    assert.equal(JSON.stringify(products), originalProducts);
  }
});

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  await runScenario(9, "Reload persistence: Bulk Edit and CSV Import keep regular stock updates and protect variant stock across reloads", async () => {
    const storage = createMockStorage({
      products: JSON.stringify(createCatalog()),
      stockMovements: JSON.stringify([]),
      activityLogs: JSON.stringify([]),
    });

    const previousStorage = global.localStorage;
    const host1 = await mountProductProviderWithStorage(vite, storage);
    try {
      let ctx = host1.getValue();

      // 1. Run Bulk Edit on regular (#1) + variant (#4)
      const bulkPlan = planBulkProductEdit({
        productList: ctx.products,
        selectedProductIds: [1, 4],
        bulkPriceDirection: "increase",
        bulkPriceType: "amount",
        bulkPriceValue: "5",
        bulkStockDirection: "add",
        bulkStockQuantity: "4",
      });
      assert.equal(bulkPlan.ok, true);
      const bulkMap = new Map(bulkPlan.updatedProductsList.map((p) => [p.id, p]));
      ctx.setProducts((prev) => prev.map((p) => bulkMap.get(p.id) || p));
      bulkPlan.movements.forEach((m) => ctx.addStockMovement(m));
      logActivity({
        actor: { name: "Admin", email: "admin@example.com", role: "Super Admin" },
        action: ACTIVITY_ACTIONS.INVENTORY_BULK_UPDATED,
        entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
        entityId: "bulk_operation",
        entityName: bulkPlan.activity.entityName,
        description: bulkPlan.activity.description,
        metadata: bulkPlan.activity.metadata,
      });

      // Re-render to flush useEffect writes to storage
      ctx = host1.getValue();

      // 2. Run CSV Import touching quoted regular (#2) + variant (#4)
      const csvPlan = planInventoryCsvImport(
        'Product Name,Stock\n"USB-C Hub, 7-in-1",44\nGraphic T-Shirt,999\n',
        ctx.products
      );
      assert.equal(csvPlan.ok, true);
      const csvMap = new Map(
        csvPlan.matchedProducts.map(({ product, newStock }) => [
          product.id,
          { ...product, stock: newStock },
        ])
      );
      ctx.setProducts((prev) => prev.map((p) => csvMap.get(p.id) || p));
      csvPlan.movements.forEach((m) => ctx.addStockMovement(m));
      logActivity({
        actor: { name: "Admin", email: "admin@example.com", role: "Super Admin" },
        action: ACTIVITY_ACTIONS.INVENTORY_CSV_IMPORTED,
        entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
        entityId: "update.csv",
        entityName: "update.csv",
        description: `Imported CSV inventory "update.csv": updated ${csvPlan.updatedCount} products${csvPlan.activitySummary.descriptionSuffix}`,
        metadata: {
          updatedCount: csvPlan.updatedCount,
          skippedVariantCount: csvPlan.skippedVariantCount,
          skippedVariantNames: csvPlan.activitySummary.skippedVariantNames,
        },
      });

      host1.getValue(); // Flush to localStorage
    } finally {
      host1.cleanup();
    }

    // Remount a brand-new ProductProvider from persisted localStorage (simulating page reload)
    const host2 = await mountProductProviderWithStorage(vite, storage);
    try {
      global.localStorage = storage;
      const reloaded = host2.getValue();
      const mouse = reloaded.products.find((p) => p.id === 1);
      const hub = reloaded.products.find((p) => p.id === 2);
      const tshirt = reloaded.products.find((p) => p.id === 4);

      assert.equal(mouse.price, 55);
      assert.equal(mouse.stock, 24);
      assert.equal(hub.stock, 44);

      // Variant product: price increased by 5 (30 -> 35), stock untouched (5 + 6 = 11)
      assert.equal(tshirt.price, 35);
      assert.equal(tshirt.stock, 11);
      assert.equal(tshirt.variants[0].stock, 5);
      assert.equal(tshirt.variants[1].stock, 6);

      // Exactly 2 movements (1 Bulk Restock for id 1, 1 CSV Import for id 2; 0 for variant id 4)
      assert.equal(reloaded.stockMovements.length, 2);
      assert.ok(reloaded.stockMovements.every((m) => m.productId !== 4));

      const logs = loadActivityLogs();
      assert.equal(logs.length, 2);
      assert.equal(logs[0].metadata.skippedVariantCount, 1);
      assert.deepEqual(logs[0].metadata.skippedVariantNames, ["Graphic T-Shirt"]);
    } finally {
      host2.cleanup();
      global.localStorage = previousStorage;
    }
  });
} finally {
  await vite.close();
}

const failed = results.filter((r) => !r.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} bulk edit & CSV import scenarios.`);
if (failed.length > 0) {
  process.exit(1);
}
