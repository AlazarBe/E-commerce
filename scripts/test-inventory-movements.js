/* global global, process */
/**
 * Focused verification tests for BUG-005 (Duplicate stock movements caused by impure state updaters)
 * Covers pure helpers (applyAtomicOrderStockDeduction, applyOrderStockRestoration) and live
 * ProductProvider execution under StrictMode-style double-invocation of every state initializer
 * and functional state updater callback.
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  applyAtomicOrderStockDeduction,
  applyOrderStockRestoration,
} from "../src/utils/checkoutUtils.js";
import productsData from "../src/data/products.js";
import { computeProductStock } from "../src/utils/variantUtils.js";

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

const createSampleProducts = () => [
  {
    id: 1,
    name: "Classic Tee",
    price: 25,
    stock: 10,
    image: "/tee.jpg",
  },
  {
    id: 2,
    name: "Running Shoes",
    price: 90,
    stock: 9,
    image: "/shoes.jpg",
    variants: [
      { id: "v-42-blk", size: "42", color: "Black", stock: 5 },
      { id: "v-43-wht", size: "43", color: "White", stock: 4 },
    ],
  },
];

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

/**
 * Lightweight StrictMode hook harness for executing ProductProvider directly in Node:
 * - Invokes every useState lazy initializer TWICE (StrictMode mount semantics), keeping the second result.
 * - Invokes every functional setState(updater) callback TWICE with the same prev state (StrictMode updater semantics), keeping the second result.
 */
async function mountStrictModeProductProvider(
  vite,
  initialProducts,
  { storage: existingStorage = null, deferEffects = false } = {}
) {
  const previousStorage = global.localStorage;
  const mockStorage =
    existingStorage ||
    createMockStorage({
      products: JSON.stringify(initialProducts),
      stockMovements: JSON.stringify([]),
    });
  global.localStorage = mockStorage;

  const { default: ProductProvider } = await vite.ssrLoadModule("/src/contexts/ProductContext.jsx");
  const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const prevDispatcher = internals.H;

  let hookIndex = 0;
  let isFirstRender = true;
  const hooks = [];
  const effects = [];
  let updaterInvocationLog = [];
  let latestContextValue = null;

  const strictModeDispatcher = {
    useState(initial) {
      const idx = hookIndex++;
      if (isFirstRender) {
        let value;
        if (typeof initial === "function") {
          // StrictMode double-invokes lazy initializers
          initial();
          value = initial();
        } else {
          value = initial;
        }
        const setState = (action) => {
          const prev = hooks[idx].value;
          if (typeof action === "function") {
            // StrictMode double-invokes functional state updaters with identical prev
            updaterInvocationLog.push({ hookIndex: idx, invocations: 2 });
            action(prev);
            hooks[idx].value = action(prev);
          } else {
            updaterInvocationLog.push({ hookIndex: idx, invocations: 0 });
            hooks[idx].value = action;
          }
        };
        hooks[idx] = { value, setState };
      }
      return [hooks[idx].value, hooks[idx].setState];
    },
    useRef(initial) {
      const idx = hookIndex++;
      if (isFirstRender) {
        hooks[idx] = { current: initial };
      }
      return hooks[idx];
    },
    useCallback(fn) {
      const idx = hookIndex++;
      hooks[idx] = fn;
      return hooks[idx];
    },
    useMemo(fn) {
      const idx = hookIndex++;
      if (isFirstRender) {
        fn();
        hooks[idx] = fn();
      }
      return hooks[idx];
    },
    useEffect(fn) {
      effects.push(fn);
    },
  };

  function renderProvider() {
    hookIndex = 0;
    effects.length = 0;
    internals.H = strictModeDispatcher;
    try {
      const el = ProductProvider({ children: null });
      latestContextValue = el.props.value;
    } finally {
      internals.H = prevDispatcher;
    }
    isFirstRender = false;
    if (!deferEffects) {
      effects.splice(0).forEach((fx) => fx());
    }
    return latestContextValue;
  }

  renderProvider();

  return {
    getValue: () => renderProvider(),
    getUpdaterLog: () => updaterInvocationLog,
    resetUpdaterLog: () => {
      updaterInvocationLog = [];
    },
    getStorage: () => mockStorage,
    flushEffects: () => effects.splice(0).forEach((fx) => fx()),
    cleanup: () => {
      internals.H = prevDispatcher;
      global.localStorage = previousStorage;
    },
  };
}

await runScenario(1, "Regular product stock deduction creates exactly one movement record", () => {
  const products = createSampleProducts();
  const result = applyAtomicOrderStockDeduction(products, [
    { id: 1, name: "Classic Tee", quantity: 3 },
  ]);

  assert.equal(result.success, true);
  assert.equal(result.movements.length, 1);

  const [movement] = result.movements;
  assert.equal(movement.productId, 1);
  assert.equal(movement.movementType, "Order");
  assert.equal(movement.previousStock, 10);
  assert.equal(movement.quantityChanged, 3);
  assert.equal(movement.newStock, 7);

  assert.equal(result.updatedProducts[0].stock, 7);
  // Original array untouched
  assert.equal(products[0].stock, 10);
});

await runScenario(2, "Variant stock deduction creates the correct movement record(s)", () => {
  const products = createSampleProducts();
  const result = applyAtomicOrderStockDeduction(products, [
    {
      id: 2,
      name: "Running Shoes",
      quantity: 2,
      selectedVariant: { id: "v-42-blk", size: "42", color: "Black" },
    },
    {
      id: 2,
      name: "Running Shoes",
      quantity: 1,
      selectedVariant: { id: "v-43-wht", size: "43", color: "White" },
    },
  ]);

  assert.equal(result.success, true);
  assert.equal(result.movements.length, 2);

  assert.equal(result.movements[0].variantId, "v-42-blk");
  assert.equal(result.movements[0].variantInfo, "Size: 42 / Color: Black");
  assert.equal(result.movements[0].previousStock, 5);
  assert.equal(result.movements[0].quantityChanged, 2);
  assert.equal(result.movements[0].newStock, 3);

  assert.equal(result.movements[1].variantId, "v-43-wht");
  assert.equal(result.movements[1].previousStock, 4);
  assert.equal(result.movements[1].quantityChanged, 1);
  assert.equal(result.movements[1].newStock, 3);

  assert.equal(result.updatedProducts[1].stock, 6);
});

await runScenario(3, "Regular product restoration creates exactly one movement record", () => {
  const deducted = applyAtomicOrderStockDeduction(createSampleProducts(), [
    { id: 1, name: "Classic Tee", quantity: 3 },
  ]).updatedProducts;

  const restored = applyOrderStockRestoration(deducted, [
    { id: 1, name: "Classic Tee", quantity: 3 },
  ]);

  assert.equal(restored.changed, true);
  assert.equal(restored.movements.length, 1);

  const [movement] = restored.movements;
  assert.equal(movement.productId, 1);
  assert.equal(movement.movementType, "Order Cancelled");
  assert.equal(movement.previousStock, 7);
  assert.equal(movement.quantityAdded, 3);
  assert.equal(movement.newStock, 10);
  assert.equal(restored.updatedProducts[0].stock, 10);
});

await runScenario(4, "Variant restoration creates the correct movement record(s)", () => {
  const deducted = applyAtomicOrderStockDeduction(createSampleProducts(), [
    {
      id: 2,
      name: "Running Shoes",
      quantity: 2,
      selectedVariant: { id: "v-42-blk", size: "42", color: "Black" },
    },
  ]).updatedProducts;

  const restored = applyOrderStockRestoration(deducted, [
    {
      id: 2,
      name: "Running Shoes",
      quantity: 2,
      selectedVariant: { id: "v-42-blk", size: "42", color: "Black" },
    },
  ]);

  assert.equal(restored.changed, true);
  assert.equal(restored.movements.length, 1);

  const [movement] = restored.movements;
  assert.equal(movement.productId, 2);
  assert.equal(movement.movementType, "Order Cancelled");
  assert.equal(movement.variantId, "v-42-blk");
  assert.equal(movement.variantInfo, "Size: 42 / Color: Black");
  assert.equal(movement.previousStock, 3);
  assert.equal(movement.quantityAdded, 2);
  assert.equal(movement.newStock, 5);
  // Variant 42 restored, untouched variant 43 stays at 4, total = 9
  assert.equal(restored.updatedProducts[1].variants[0].stock, 5);
  assert.equal(restored.updatedProducts[1].variants[1].stock, 4);
  assert.equal(restored.updatedProducts[1].stock, 9);
});

await runScenario(5, "Failed stock deduction creates no movement records", () => {
  const products = createSampleProducts();
  const insufficient = applyAtomicOrderStockDeduction(products, [
    { id: 1, name: "Classic Tee", quantity: 99 },
  ]);
  assert.equal(insufficient.success, false);
  assert.equal(insufficient.movements, undefined);

  const missingVariant = applyAtomicOrderStockDeduction(products, [
    { id: 2, name: "Running Shoes", quantity: 1, selectedVariant: { id: "v-gone" } },
  ]);
  assert.equal(missingVariant.success, false);
  assert.equal(missingVariant.movements, undefined);
});

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  await runScenario(6, "StrictMode repeated state-updater invocation in ProductProvider never duplicates stock movements", async () => {
    const host = await mountStrictModeProductProvider(vite, createSampleProducts());
    try {
      let ctx = host.getValue();
      assert.equal(ctx.stockMovements.length, 0);

      // Failed deduction must produce zero movements even under StrictMode updater runner
      const failed = ctx.deductStockForOrder([{ id: 1, name: "Classic Tee", quantity: 50 }]);
      assert.equal(failed.success, false);
      ctx = host.getValue();
      assert.equal(ctx.stockMovements.length, 0);
      assert.equal(ctx.products[0].stock, 10);

      // Single regular + variant checkout deduction under StrictMode double-invoked updaters
      host.resetUpdaterLog();
      const deductRes = ctx.deductStockForOrder([
        { id: 1, name: "Classic Tee", quantity: 2 },
        { id: 2, name: "Running Shoes", quantity: 1, selectedVariant: { id: "v-42-blk" } },
      ]);
      assert.equal(deductRes.success, true);

      // Verify StrictMode really invoked functional updaters twice (for addStockMovement) without duplicating entries
      assert.ok(host.getUpdaterLog().some((entry) => entry.invocations === 2));

      ctx = host.getValue();
      assert.equal(ctx.products[0].stock, 8);
      assert.equal(ctx.products[1].variants[0].stock, 4);
      assert.equal(ctx.products[1].stock, 8);
      assert.equal(ctx.stockMovements.length, 2, "Expected exactly 2 deduction movements (no StrictMode duplicates)");

      // Order cancellation stock restoration under StrictMode double-invoked updaters
      ctx.restoreStockForOrder([
        { id: 1, name: "Classic Tee", quantity: 2 },
        { id: 2, name: "Running Shoes", quantity: 1, selectedVariant: { id: "v-42-blk" } },
      ]);

      ctx = host.getValue();
      assert.equal(ctx.products[0].stock, 10);
      assert.equal(ctx.products[1].variants[0].stock, 5);
      assert.equal(ctx.products[1].stock, 9);
      assert.equal(ctx.stockMovements.length, 4, "Expected exactly 2 deduction + 2 restoration movements");
      assert.equal(
        ctx.stockMovements.filter((m) => m.movementType === "Order").length,
        2
      );
      assert.equal(
        ctx.stockMovements.filter((m) => m.movementType === "Order Cancelled").length,
        2
      );
    } finally {
      host.cleanup();
    }
  });

  await runScenario(7, "ProductProvider setProducts works cleanly outside StrictMode updaters and preserves ref sync", async () => {
    const host = await mountStrictModeProductProvider(vite, createSampleProducts());
    try {
      let ctx = host.getValue();
      ctx.setProducts((prev) =>
        prev.map((p) => (p.id === 1 ? { ...p, stock: 15 } : p))
      );

      // Immediate deduction in the same logical flow sees the updated ref stock (15 -> 12)
      const res = ctx.deductStockForOrder([{ id: 1, name: "Classic Tee", quantity: 3 }]);
      assert.equal(res.success, true);

      ctx = host.getValue();
      assert.equal(ctx.products[0].stock, 12);
      assert.equal(ctx.stockMovements.length, 1);
      assert.equal(ctx.stockMovements[0].previousStock, 15);
      assert.equal(ctx.stockMovements[0].newStock, 12);
    } finally {
      host.cleanup();
    }
  });

  await runScenario(8, "Reset catalog persists through ProductProvider and stale effects use the latest ref", async () => {
    const host = await mountStrictModeProductProvider(vite, createSampleProducts(), {
      deferEffects: true,
    });
    let restoredHost = null;
    try {
      const staleContext = host.getValue();
      const expectedDemoCatalog = productsData.map((product) =>
        Array.isArray(product.variants) && product.variants.length > 0
          ? { ...product, stock: computeProductStock(product) }
          : product
      );

      staleContext.setProducts(expectedDemoCatalog);
      host.flushEffects();
      assert.deepEqual(
        JSON.parse(host.getStorage().getItem("products")),
        expectedDemoCatalog
      );

      let updaterInput;
      staleContext.setProducts((currentProducts) => {
        updaterInput = currentProducts;
        return currentProducts;
      });
      assert.deepEqual(updaterInput, expectedDemoCatalog);

      host.getValue();
      host.flushEffects();
      assert.deepEqual(
        JSON.parse(host.getStorage().getItem("products")),
        expectedDemoCatalog
      );
      assert.deepEqual(
        JSON.parse(host.getStorage().getItem("stockMovements")),
        []
      );

      host.cleanup();
      restoredHost = await mountStrictModeProductProvider(vite, [], {
        storage: host.getStorage(),
      });
      assert.deepEqual(restoredHost.getValue().products, expectedDemoCatalog);
    } finally {
      if (restoredHost) restoredHost.cleanup();
      else host.cleanup();
    }
  });

  await runScenario(9, "Restoration is all-or-nothing for malformed or unresolvable order items", async () => {
    const products = [
      { id: 1, name: "Regular Item", stock: 4 },
      {
        id: 2,
        name: "Variant Item",
        stock: 3,
        variants: [{ id: "v1", stock: 3 }],
      },
      { id: 3, name: "Former Variant Item", stock: 9 },
      { id: 4, name: "Fractional Stock Item", stock: 1.5 },
      { id: 5, name: "Missing Stock Item" },
    ];
    const originalProducts = JSON.stringify(products);
    const restored = applyOrderStockRestoration(products, [
      { id: 1, name: "Regular Item" },
      { id: 1, name: "Regular Item", quantity: 2 },
      { id: 2, name: "Variant Item", quantity: "1", selectedVariant: { id: "v1" } },
      { id: "1", name: "Regular Item", quantity: 1 },
    ]);

    assert.equal(restored.success, true);
    assert.equal(restored.updatedProducts[0].stock, 8);
    assert.equal(restored.updatedProducts[1].variants[0].stock, 4);
    assert.equal(restored.updatedProducts[1].stock, 4);
    assert.equal(restored.updatedProducts[2].stock, 9);
    assert.equal(restored.movements.length, 4);
    assert.equal(
      restored.movements.reduce((sum, movement) => sum + movement.quantityAdded, 0),
      5
    );
    assert.equal(JSON.stringify(products), originalProducts);

    const unresolvableItems = [
      { id: 1, name: "Regular Item", quantity: 0 },
      { id: 1, name: "Regular Item", quantity: -2 },
      { id: 1, name: "Regular Item", quantity: 1.5 },
      { id: 1, name: "Regular Item", quantity: "invalid" },
      { id: 1, name: "Regular Item", quantity: Number.MAX_SAFE_INTEGER + 1 },
      { id: 99, name: "Deleted Product", quantity: 1 },
      { id: 3, name: "Former Variant Item", quantity: 2, variantId: "removed-v1" },
      { id: 2, name: "Variant Item", quantity: 1, selectedVariant: { id: "missing-v" } },
      { id: 4, name: "Fractional Stock Item", quantity: 1 },
      { id: 5, name: "Missing Stock Item", quantity: 1 },
      null,
    ];
    for (const invalidItem of unresolvableItems) {
      const failedRestoration = applyOrderStockRestoration(products, [
        { id: 1, name: "Regular Item", quantity: 1 },
        invalidItem,
      ]);
      assert.equal(failedRestoration.success, false);
      assert.equal(failedRestoration.changed, false);
      assert.deepEqual(failedRestoration.movements, []);
      assert.equal(
        JSON.stringify(failedRestoration.updatedProducts),
        originalProducts
      );
    }

    assert.equal(applyOrderStockRestoration(products, undefined).success, false);
    assert.equal(applyOrderStockRestoration(products, []).success, true);
  });
} finally {
  await vite.close();
}

const failed = results.filter((r) => !r.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} inventory movement scenarios.`);
if (failed.length > 0) {
  process.exit(1);
}
