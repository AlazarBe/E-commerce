/* global global, process */
/**
 * Focused regression tests for BUG-013:
 * Compare Page Stale Product Data, Variant Cart Actions, and Real Ratings
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { DEFAULT_STORE_SETTINGS } from "../src/utils/storeSettingsUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const { renderToStaticMarkup } = await import(require.resolve("react-dom/server"));
const { MemoryRouter } = await import(require.resolve("react-router-dom"));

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

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

function depsChanged(prevDeps, nextDeps) {
  if (!prevDeps || !nextDeps || prevDeps.length !== nextDeps.length) return true;
  for (let i = 0; i < prevDeps.length; i++) {
    if (!Object.is(prevDeps[i], nextDeps[i])) return true;
  }
  return false;
}

function findElements(node, predicate, acc = []) {
  if (node === null || node === undefined || typeof node === "boolean") return acc;
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, predicate, acc);
    return acc;
  }
  if (typeof node === "object" && "type" in node && "props" in node) {
    if (predicate(node)) acc.push(node);
    if (node.props?.children !== undefined) {
      findElements(node.props.children, predicate, acc);
    }
  }
  return acc;
}

function getTextContent(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(getTextContent).join("");
  if (typeof node === "object" && node.props) return getTextContent(node.props.children);
  return "";
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [
    { default: Compare },
    { default: ComparisonProvider },
    { default: CartProvider },
    { ComparisonContext },
    { CartContext },
    { ReviewContext },
    { ProductContext },
    { StoreSettingsContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/pages/Compare.jsx"),
    vite.ssrLoadModule("/src/contexts/ComparisonContext.jsx"),
    vite.ssrLoadModule("/src/contexts/CartContext.jsx"),
    vite.ssrLoadModule("/src/contexts/comparisonContext.js"),
    vite.ssrLoadModule("/src/contexts/cartContext.js"),
    vite.ssrLoadModule("/src/contexts/reviewContext.js"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
  ]);

  const uuidId = "550e8400-e29b-41d4-a716-446655440000";

  function renderCompareHtml({
    products,
    compareList,
    reviews = [],
    cart = [],
    addToCart = () => {},
    removeFromCompare = () => {},
    clearCompare = () => {},
  }) {
    const prevStorage = global.localStorage;
    const prevWindow = global.window;
    global.localStorage = createMemoryStorage();
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      localStorage: global.localStorage,
    };

    try {
      return renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/compare"] },
          React.createElement(
            StoreSettingsContext.Provider,
            { value: { settings: DEFAULT_STORE_SETTINGS } },
            React.createElement(
              ProductContext.Provider,
              { value: { products } },
              React.createElement(
                ComparisonContext.Provider,
                {
                  value: {
                    compareList,
                    addToCompare: () => {},
                    removeFromCompare,
                    isInCompare: () => false,
                    clearCompare,
                  },
                },
                React.createElement(
                  CartContext.Provider,
                  { value: { cart, addToCart } },
                  React.createElement(
                    ReviewContext.Provider,
                    { value: { allReviews: reviews, setAllReviews: () => {} } },
                    React.createElement(Compare)
                  )
                )
              )
            )
          )
        )
      );
    } finally {
      global.localStorage = prevStorage;
      global.window = prevWindow;
    }
  }

  function mountComparisonProvider({ products, initialCompareList = [] }) {
    const prevStorage = global.localStorage;
    const prevAlert = global.alert;
    const alerts = [];
    const storage = createMemoryStorage({
      compareList: JSON.stringify(initialCompareList),
    });
    global.localStorage = storage;
    global.alert = (msg) => alerts.push(msg);

    const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const prevDispatcher = internals.H;

    let currentProducts = products;
    let hookIdx = 0;
    let first = true;
    const hooks = [];
    const effects = [];
    let latestValue = null;

    const dispatcher = {
      useState(initial) {
        const i = hookIdx++;
        if (first) {
          const value = typeof initial === "function" ? initial() : initial;
          hooks[i] = {
            value,
            setState: (action) => {
              const prev = hooks[i].value;
              hooks[i].value = typeof action === "function" ? action(prev) : action;
            },
          };
        }
        return [hooks[i].value, hooks[i].setState];
      },
      useRef(initial) {
        const i = hookIdx++;
        if (first) hooks[i] = { current: initial };
        return hooks[i];
      },
      useCallback(fn, deps) {
        const i = hookIdx++;
        if (first || depsChanged(hooks[i]?.deps, deps)) {
          hooks[i] = { value: fn, deps };
        }
        return hooks[i].value;
      },
      useMemo(fn, deps) {
        const i = hookIdx++;
        if (first || depsChanged(hooks[i]?.deps, deps)) {
          hooks[i] = { value: fn(), deps };
        }
        return hooks[i].value;
      },
      useEffect(fn) {
        effects.push(fn);
      },
      useContext(ctx) {
        if (ctx === ProductContext) return { products: currentProducts };
        return ctx?._currentValue;
      },
    };

    function render() {
      hookIdx = 0;
      effects.length = 0;
      internals.H = dispatcher;
      try {
        const el = ComparisonProvider({ children: null });
        latestValue = el.props.value;
      } finally {
        internals.H = prevDispatcher;
      }
      first = false;
      effects.forEach((fx) => fx());
      return latestValue;
    }

    render();

    return {
      getValue: () => render(),
      setProducts: (nextProducts) => {
        currentProducts = nextProducts;
        return render();
      },
      getAlerts: () => alerts,
      cleanup: () => {
        internals.H = prevDispatcher;
        global.localStorage = prevStorage;
        global.alert = prevAlert;
      },
    };
  }

  function mountCompareComponent({ products, compareList, reviews = [], addToCart = () => {}, removeFromCompare = () => {} }) {
    const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const prevDispatcher = internals.H;

    function render() {
      internals.H = {
        useContext(ctx) {
          if (ctx === ProductContext) return { products };
          if (ctx === StoreSettingsContext) return { settings: DEFAULT_STORE_SETTINGS };
          if (ctx === ComparisonContext) {
            return {
              compareList,
              removeFromCompare,
              clearCompare: () => {},
            };
          }
          if (ctx === CartContext) return { addToCart };
          if (ctx === ReviewContext) return { allReviews: reviews };
          return ctx?._currentValue;
        },
        useMemo(fn) {
          return fn();
        },
        useCallback(fn) {
          return fn;
        },
        useState(v) {
          return [typeof v === "function" ? v() : v, () => {}];
        },
        useRef(v) {
          return { current: v };
        },
        useEffect() {},
      };
      try {
        return Compare();
      } finally {
        internals.H = prevDispatcher;
      }
    }

    return render();
  }

  function mountCartProvider() {
    const prevStorage = global.localStorage;
    const prevAlert = global.alert;
    global.localStorage = createMemoryStorage();
    global.alert = () => {};

    const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const prevDispatcher = internals.H;

    let hookIdx = 0;
    let first = true;
    const hooks = [];
    const effects = [];
    let latestValue = null;

    const dispatcher = {
      useState(initial) {
        const i = hookIdx++;
        if (first) {
          const value = typeof initial === "function" ? initial() : initial;
          hooks[i] = {
            value,
            setState: (action) => {
              const prev = hooks[i].value;
              hooks[i].value = typeof action === "function" ? action(prev) : action;
            },
          };
        }
        return [hooks[i].value, hooks[i].setState];
      },
      useRef(initial) {
        const i = hookIdx++;
        if (first) hooks[i] = { current: initial };
        return hooks[i];
      },
      useCallback(fn, deps) {
        const i = hookIdx++;
        if (first || depsChanged(hooks[i]?.deps, deps)) {
          hooks[i] = { value: fn, deps };
        }
        return hooks[i].value;
      },
      useMemo(fn, deps) {
        const i = hookIdx++;
        if (first || depsChanged(hooks[i]?.deps, deps)) {
          hooks[i] = { value: fn(), deps };
        }
        return hooks[i].value;
      },
      useEffect(fn) {
        effects.push(fn);
      },
    };

    function render() {
      hookIdx = 0;
      effects.length = 0;
      internals.H = dispatcher;
      try {
        const el = CartProvider({ children: null });
        latestValue = el.props.value;
      } finally {
        internals.H = prevDispatcher;
      }
      first = false;
      effects.forEach((fx) => fx());
      return latestValue;
    }

    render();

    return {
      getValue: () => render(),
      cleanup: () => {
        internals.H = prevDispatcher;
        global.localStorage = prevStorage;
        global.alert = prevAlert;
      },
    };
  }

  await runScenario(1, "Compared products resolve to live catalog records", () => {
    const liveProducts = [
      { id: 1, name: "Live Headset", price: 1800, category: "Electronics", stock: 12 },
      { id: 2, name: "Live Mouse", price: 750, category: "Accessories", stock: 6 },
    ];
    const staleCompareList = [
      { id: 1, name: "Old Headset", price: 1500, category: "Electronics", stock: 2 },
      { id: 2, name: "Old Mouse", price: 500, category: "Accessories", stock: 1 },
    ];

    const provider = mountComparisonProvider({
      products: liveProducts,
      initialCompareList: staleCompareList,
    });
    try {
      const ctxVal = provider.getValue();
      assert.equal(ctxVal.compareList.length, 2);
      assert.equal(ctxVal.compareList[0].name, "Live Headset");
      assert.equal(ctxVal.compareList[0].price, 1800);
      assert.equal(ctxVal.compareList[1].name, "Live Mouse");
      assert.equal(ctxVal.compareList[1].price, 750);
    } finally {
      provider.cleanup();
    }
  });

  await runScenario(2, "Numeric and string IDs match across catalog and compare snapshots", () => {
    const liveProducts = [
      { id: 10, name: "Numeric Product Live", price: 400, category: "Electronics", stock: 4 },
      { id: "str-20", name: "String Product Live", price: 900, category: "Fashion", stock: 9 },
    ];
    const staleCompareList = [
      { id: "10", name: "Numeric Snapshot", price: 100, category: "Old", stock: 1 },
      { id: "str-20", name: "String Snapshot", price: 200, category: "Old", stock: 1 },
    ];

    const html = renderCompareHtml({ products: liveProducts, compareList: staleCompareList });
    assert.ok(html.includes("Numeric Product Live"));
    assert.ok(html.includes("String Product Live"));
    assert.equal(html.includes("Numeric Snapshot"), false);
    assert.equal(html.includes("String Snapshot"), false);
  });

  await runScenario(3, "UUID IDs match", () => {
    const liveProducts = [
      { id: uuidId, name: "UUID Smart Watch", price: 3200, category: "Electronics", stock: 3 },
    ];
    const staleCompareList = [
      { id: uuidId, name: "Old Watch", price: 2900, category: "Electronics", stock: 1 },
    ];

    const html = renderCompareHtml({ products: liveProducts, compareList: staleCompareList });
    assert.ok(html.includes("UUID Smart Watch"));
    assert.ok(html.includes("3,200 Birr"));
    assert.ok(html.includes(`/products/${uuidId}`));
  });

  await runScenario(4, "Updated product prices and details appear without stale snapshots", () => {
    const staleCompareList = [
      {
        id: 1,
        name: "Stale Name",
        price: 100,
        originalPrice: null,
        category: "Old Cat",
        stock: 99,
      },
    ];
    const updatedProducts = [
      {
        id: 1,
        name: "Updated Pro Keyboard",
        price: 1600,
        originalPrice: 2000,
        category: "Electronics",
        stock: 4,
      },
    ];

    const html = renderCompareHtml({ products: updatedProducts, compareList: staleCompareList });
    assert.ok(html.includes("Updated Pro Keyboard"));
    assert.ok(html.includes("1,600 Birr"));
    assert.ok(html.includes("2,000 Birr"));
    assert.ok(html.includes("-20%"));
    assert.ok(html.includes("In Stock (4 left)"));
    assert.equal(html.includes("Stale Name"), false);
    assert.equal(html.includes("Old Cat"), false);
    assert.equal(html.includes("99 left"), false);
  });

  await runScenario(5, "Deleted products are handled safely without showing stale data", () => {
    const productsWithOneDeleted = [
      { id: 1, name: "Surviving Product", price: 500, category: "Electronics", stock: 5 },
    ];
    const compareWithDeleted = [
      { id: 999, name: "Deleted Ghost Product", price: 100, category: "Fashion", stock: 10 },
      { id: 1, name: "Stale Surviving", price: 100, category: "Electronics", stock: 1 },
    ];

    const partialHtml = renderCompareHtml({
      products: productsWithOneDeleted,
      compareList: compareWithDeleted,
    });
    assert.ok(partialHtml.includes("Surviving Product"));
    assert.equal(partialHtml.includes("Deleted Ghost Product"), false);
    assert.ok(partialHtml.includes("1 / 3 Products"));

    // When all compared products are deleted, render clean empty state without crashing
    const allDeletedHtml = renderCompareHtml({
      products: [],
      compareList: compareWithDeleted,
    });
    assert.ok(allDeletedHtml.includes("No products to compare yet"));
    assert.equal(allDeletedHtml.includes("Deleted Ghost Product"), false);
  });

  await runScenario(6, "Removing a compared product works", () => {
    const liveProducts = [
      { id: 1, name: "Item One", price: 100, category: "Electronics", stock: 5 },
      { id: uuidId, name: "Item Two", price: 200, category: "Fashion", stock: 5 },
    ];
    const provider = mountComparisonProvider({
      products: liveProducts,
      initialCompareList: [{ id: "1" }, { id: uuidId }],
    });

    try {
      let ctxVal = provider.getValue();
      assert.equal(ctxVal.compareList.length, 2);
      assert.equal(ctxVal.isInCompare(1), true);
      assert.equal(ctxVal.isInCompare("1"), true);

      // Remove using numeric 1 against stored "1"
      ctxVal.removeFromCompare(1);
      ctxVal = provider.getValue();
      assert.equal(ctxVal.compareList.length, 1);
      assert.equal(ctxVal.compareList[0].id, uuidId);

      // Verify Compare component remove button invokes removeFromCompare with product ID
      const removedIds = [];
      const tree = mountCompareComponent({
        products: liveProducts,
        compareList: ctxVal.compareList,
        removeFromCompare: (id) => removedIds.push(id),
      });
      const removeBtns = findElements(
        tree,
        (el) =>
          el.type === "button" &&
          el.props["aria-label"] === "Remove Item Two from comparison"
      );
      assert.equal(removeBtns.length, 1);
      removeBtns[0].props.onClick();
      assert.deepEqual(removedIds, [uuidId]);
    } finally {
      provider.cleanup();
    }
  });

  await runScenario(7, "Variant products display View Options rather than direct Add to Cart", () => {
    const variantProduct = {
      id: "var-prod-1",
      name: "Variant Sneakers",
      price: 2200,
      category: "Fashion",
      stock: 0,
      variants: [
        { id: "v1", size: "42", color: "Black", stock: 3 },
        { id: "v2", size: "43", color: "White", stock: 4 },
      ],
    };

    const html = renderCompareHtml({
      products: [variantProduct],
      compareList: [{ id: "var-prod-1" }],
    });

    assert.ok(html.includes("View Options"));
    assert.ok(html.includes('href="/products/var-prod-1"'));
    assert.ok(html.includes("In Stock (7 left)"), "Should sum variant stock to 7");
    assert.equal(html.includes("Add to Cart"), false, "Variant product must not show direct Add to Cart");

    // Also verify CartProvider rejects direct variant add without selectedVariant
    const cartCtrl = mountCartProvider();
    try {
      const res = cartCtrl.getValue().addToCart(variantProduct);
      assert.equal(res.success, false);
      assert.equal(cartCtrl.getValue().cart.length, 0);
    } finally {
      cartCtrl.cleanup();
    }
  });

  await runScenario(8, "Regular products retain Add to Cart behavior", () => {
    const regularProduct = {
      id: 55,
      name: "USB-C Hub",
      price: 950,
      category: "Electronics",
      stock: 5,
      variants: [],
    };

    const cartCtrl = mountCartProvider();
    try {
      const tree = mountCompareComponent({
        products: [regularProduct],
        compareList: [{ id: 55 }],
        addToCart: (p) => cartCtrl.getValue().addToCart(p),
      });

      const addButtons = findElements(
        tree,
        (el) =>
          el.type === "button" &&
          getTextContent(el).trim() === "Add to Cart"
      );
      assert.equal(addButtons.length, 2);
      assert.equal(addButtons[0].props.disabled, false);

      addButtons[0].props.onClick();
      const cartState = cartCtrl.getValue().cart;
      assert.equal(cartState.length, 1);
      assert.equal(cartState[0].id, 55);
      assert.equal(cartState[0].quantity, 1);
    } finally {
      cartCtrl.cleanup();
    }
  });

  await runScenario(9, "Out-of-stock products cannot be added to cart", () => {
    const oosProduct = {
      id: 77,
      name: "Sold Out Lamp",
      price: 600,
      category: "Home & Living",
      stock: 0,
    };
    const unavailableProduct = {
      id: 78,
      name: "Unavailable Stand",
      price: 700,
      category: "Accessories",
      stock: 5,
      available: false,
    };

    let addCalls = 0;
    const tree = mountCompareComponent({
      products: [oosProduct, unavailableProduct],
      compareList: [{ id: 77 }, { id: 78 }],
      addToCart: () => {
        addCalls += 1;
      },
    });

    const addButtons = findElements(
      tree,
      (el) =>
        el.type === "button" &&
        getTextContent(el).trim() === "Out of Stock"
    );
    assert.equal(addButtons.length, 4);
    for (const btn of addButtons) {
      assert.equal(btn.props.disabled, true);
      assert.ok(getTextContent(btn).includes("Out of Stock"));
      btn.props.onClick();
    }
    assert.equal(addCalls, 0, "Clicking disabled/out-of-stock handler must not call addToCart");
  });

  await runScenario(10, "Actual review averages and counts are displayed", () => {
    const products = [
      { id: 1, name: "Product One", price: 500, category: "Electronics", stock: 5 },
      { id: uuidId, name: "Product Two", price: 800, category: "Fashion", stock: 5 },
    ];
    const reviews = [
      { id: "r1", productId: "1", rating: 5 },
      { id: "r2", productId: 1, rating: 4 },
      { id: "r3", productId: uuidId, rating: 3 },
      { id: "r4", productId: uuidId, rating: 4 },
      { id: "r5", productId: uuidId, rating: 5 },
    ];

    const html = renderCompareHtml({
      products,
      compareList: [{ id: 1 }, { id: uuidId }],
      reviews,
    });

    assert.ok(html.includes("4.5") && html.includes("(2 reviews)"));
    assert.ok(html.includes("4.0") && html.includes("(3 reviews)"));
  });

  await runScenario(11, "Products without reviews do not receive fabricated ratings", () => {
    const unreviewedProducts = [
      { id: 301, name: "Brand New Item", price: 400, category: "Accessories", stock: 10 },
      { id: 302, name: "Zero Rated Item", price: 450, category: "Accessories", stock: 8, rating: 0, reviews: 0 },
    ];

    const html = renderCompareHtml({
      products: unreviewedProducts,
      compareList: [{ id: 301 }, { id: 302 }],
      reviews: [],
    });

    assert.equal(html.includes("4.5"), false, "Must never fabricate a 4.5 rating");
    assert.ok(html.includes("0.0"));
    assert.ok(html.includes("No reviews yet"));
  });

  await runScenario(12, "Existing comparison maximum of three remains enforced", () => {
    const products = [
      { id: 1, name: "P1", price: 100, category: "Electronics", stock: 5 },
      { id: 2, name: "P2", price: 200, category: "Electronics", stock: 5 },
      { id: 3, name: "P3", price: 300, category: "Electronics", stock: 5 },
      { id: 4, name: "P4", price: 400, category: "Electronics", stock: 5 },
    ];

    const provider = mountComparisonProvider({ products });
    try {
      provider.getValue().addToCompare(products[0]);
      provider.getValue().addToCompare(products[1]);
      provider.getValue().addToCompare(products[2]);
      assert.equal(provider.getValue().compareList.length, 3);

      // Adding a 4th product is rejected
      provider.getValue().addToCompare(products[3]);
      const val = provider.getValue();
      assert.equal(val.compareList.length, 3);
      assert.deepEqual(
        val.compareList.map((p) => p.id),
        [1, 2, 3]
      );
      assert.equal(provider.getAlerts().length, 1);

      // Even if storage had 4 items, Compare caps and preserves order of first 3 live items
      const html = renderCompareHtml({
        products,
        compareList: [{ id: 4 }, { id: 2 }, { id: 1 }, { id: 3 }],
      });
      assert.ok(html.includes("3 / 3 Products"));
      assert.ok(html.includes("P4"));
      assert.ok(html.includes("P2"));
      assert.ok(html.includes("P1"));
      assert.equal(html.includes(">P3<"), false);
    } finally {
      provider.cleanup();
    }
  });
} finally {
  await vite.close();
}

const passed = results.filter((r) => r.passed).length;
const failed = results.filter((r) => !r.passed).length;
console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${results.length})`);
if (failed > 0) {
  process.exit(1);
}
