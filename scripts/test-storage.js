/* global global, process */
/**
 * Focused verification tests for safe localStorage deserialization, provider
 * recovery, and authentication fallback behavior.
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  readArrayFromStorage,
  safeReadArrayFromStorage,
  shouldPersistStorageState,
} from "../src/utils/storageUtils.js";
import {
  migrateLegacyUserCredentials,
  PASSWORD_CREDENTIALS_KEY,
  verifyStoredPassword,
} from "../src/utils/authStorageUtils.js";
import reviewsSeed from "../src/data/reviews.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const { renderToStaticMarkup } = await import(require.resolve("react-dom/server"));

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
  const writes = [];
  return {
    getItem: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
    setItem: (key, val) => {
      store[key] = String(val);
      writes.push(key);
    },
    removeItem: (key) => {
      delete store[key];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
    getWriteCount: (key) =>
      key
        ? writes.filter((writtenKey) => writtenKey === key).length
        : writes.length,
    snapshot: () => ({ ...store }),
  };
}

function renderProviderWithEffects(Provider, storage, contextValues = new Map()) {
  const previousStorage = global.localStorage;
  const previousWindow = global.window;
  const internals =
    React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H;
  const hooks = [];
  const effects = [];
  let hookIndex = 0;

  const dispatcher = {
    useState(initialValue) {
      const index = hookIndex++;
      if (!hooks[index]) {
        hooks[index] = {
          value:
            typeof initialValue === "function" ? initialValue() : initialValue,
        };
        hooks[index].setValue = (action) => {
          hooks[index].value =
            typeof action === "function"
              ? action(hooks[index].value)
              : action;
        };
      }
      return [hooks[index].value, hooks[index].setValue];
    },
    useRef(initialValue) {
      const index = hookIndex++;
      if (!hooks[index]) hooks[index] = { current: initialValue };
      return hooks[index];
    },
    useEffect(effect) {
      effects.push(effect);
    },
    useCallback(callback) {
      return callback;
    },
    useMemo(factory) {
      return factory();
    },
    useContext(context) {
      return contextValues.has(context)
        ? contextValues.get(context)
        : context?._currentValue;
    },
  };

  const render = () => {
    hookIndex = 0;
    effects.length = 0;
    let element;
    try {
      internals.H = dispatcher;
      element = Provider({ children: null });
    } finally {
      internals.H = previousDispatcher;
    }
    return element.props.value;
  };
  const runEffects = () => {
    effects.forEach((effect) => {
      effect();
      effect();
    });
  };
  const withBrowserGlobals = (callback) => {
    global.localStorage = storage;
    global.window = {
      addEventListener() {},
      removeEventListener() {},
    };
    try {
      return callback();
    } finally {
      global.localStorage = previousStorage;
      global.window = previousWindow;
    }
  };

  const value = withBrowserGlobals(() => {
    const result = render();
    runEffects();
    return result;
  });

  return {
    value,
    rerender: () =>
      withBrowserGlobals(() => {
        const result = render();
        runEffects();
        return result;
      }),
  };
}

const SIX_KEYS = [
  { key: "orders", fallback: [] },
  { key: "compareList", fallback: [] },
  { key: "recentlyViewed", fallback: [] },
  { key: "wishList", fallback: [] },
  { key: "reviews", fallback: reviewsSeed },
  { key: "questions", fallback: [] },
];

await runScenario(1, "safeReadArrayFromStorage handles all 6 edge cases across all 6 storage keys without mutating storage", () => {
  for (const { key, fallback } of SIX_KEYS) {
    // 1. Missing key
    const sMissing = createMockStorage();
    assert.deepEqual(safeReadArrayFromStorage(key, fallback, sMissing), fallback);
    assert.equal(sMissing.getWriteCount(), 0);
    assert.equal(readArrayFromStorage(key, fallback, sMissing).status, "missing");

    // 2. Valid JSON array
    const validArr = [{ id: 101, label: `valid-${key}` }];
    const sValid = createMockStorage({ [key]: JSON.stringify(validArr) });
    assert.deepEqual(safeReadArrayFromStorage(key, fallback, sValid), validArr);
    assert.equal(sValid.getWriteCount(), 0);
    assert.equal(sValid.getItem(key), JSON.stringify(validArr));
    assert.equal(readArrayFromStorage(key, fallback, sValid).status, "valid");

    // 3. Malformed JSON ("{bad")
    const sMalformed = createMockStorage({ [key]: "{bad" });
    assert.deepEqual(safeReadArrayFromStorage(key, fallback, sMalformed), fallback);
    assert.equal(sMalformed.getWriteCount(), 0);
    const malformedRead = readArrayFromStorage(key, fallback, sMalformed);
    assert.equal(malformedRead.status, "invalid");
    assert.equal(malformedRead.value, fallback);
    assert.equal(shouldPersistStorageState(malformedRead, malformedRead.value), false);
    assert.equal(
      shouldPersistStorageState(malformedRead, [...malformedRead.value]),
      true
    );
    assert.equal(sMalformed.getItem(key), "{bad");

    // 4. JSON null
    const sNull = createMockStorage({ [key]: "null" });
    assert.deepEqual(safeReadArrayFromStorage(key, fallback, sNull), fallback);
    assert.equal(sNull.getWriteCount(), 0);
    assert.equal(readArrayFromStorage(key, fallback, sNull).status, "invalid");

    // 5. JSON object instead of array
    const sObject = createMockStorage({ [key]: '{"id":1}' });
    assert.deepEqual(safeReadArrayFromStorage(key, fallback, sObject), fallback);
    assert.equal(sObject.getWriteCount(), 0);

    // 6. Valid empty array ("[]")
    const sEmpty = createMockStorage({ [key]: "[]" });
    assert.deepEqual(safeReadArrayFromStorage(key, fallback, sEmpty), []);
    assert.equal(sEmpty.getWriteCount(), 0);
  }
});

// Boot real React Context Providers via Vite SSR with isolated mock localStorage
const vite = await createServer({
  root: process.cwd(),
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
  ssr: {
    external: ["react", "react-dom", "react-router-dom"],
  },
});

try {
  const { default: StoreSettingsProvider } = await vite.ssrLoadModule("/src/contexts/StoreSettingsContext.jsx");
  const { default: AuthProvider } = await vite.ssrLoadModule("/src/contexts/AuthContext.jsx");
  const { default: ProductProvider } = await vite.ssrLoadModule("/src/contexts/ProductContext.jsx");
  const { default: CartProvider } = await vite.ssrLoadModule("/src/contexts/CartContext.jsx");
  const { default: OrderProvider } = await vite.ssrLoadModule("/src/contexts/OrderContext.jsx");
  const { default: ComparisonProvider } = await vite.ssrLoadModule("/src/contexts/ComparisonContext.jsx");
  const { default: RecentlyViewedProvider } = await vite.ssrLoadModule("/src/contexts/RecentlyViewedContext.jsx");
  const { default: WishListProvider } = await vite.ssrLoadModule("/src/contexts/WishListContext.jsx");
  const { default: ReviewProvider } = await vite.ssrLoadModule("/src/contexts/ReviewContext.jsx");
  const { default: QuestionProvider } = await vite.ssrLoadModule("/src/contexts/QuestionContext.jsx");

  const { AuthContext } = await vite.ssrLoadModule("/src/contexts/authContext.js");
  const { OrderContext } = await vite.ssrLoadModule("/src/contexts/orderContext.js");
  const { ComparisonContext } = await vite.ssrLoadModule("/src/contexts/comparisonContext.js");
  const { RecentlyViewedContext } = await vite.ssrLoadModule("/src/contexts/recentlyViewedContext.js");
  const { WishListContext } = await vite.ssrLoadModule("/src/contexts/wishListContext.js");
  const { ReviewContext } = await vite.ssrLoadModule("/src/contexts/reviewContext.js");
  const { QuestionContext } = await vite.ssrLoadModule("/src/contexts/questionContext.js");
  const { ProductContext } = await vite.ssrLoadModule("/src/contexts/productContext.js");

  await runScenario(2, "Provider mount effects preserve malformed data through StrictMode effect replay", () => {
    const corruptValues = {
      products: "{bad",
      stockMovements: "null",
      cart: "{bad",
      orders: '{"not":"an array"}',
      reviews: "{bad",
      questions: "null",
      wishList: "{bad",
      compareList: "null",
      recentlyViewed: "{bad",
    };
    const storage = createMockStorage(corruptValues);
    const contexts = new Map([
      [ProductContext, { products: [], restoreStockForOrder: () => ({ success: true }) }],
      [AuthContext, { user: null }],
    ]);

    [
      ProductProvider,
      CartProvider,
      OrderProvider,
      ReviewProvider,
      WishListProvider,
      ComparisonProvider,
      RecentlyViewedProvider,
      QuestionProvider,
    ].forEach((Provider) =>
      renderProviderWithEffects(Provider, storage, contexts)
    );

    for (const [key, raw] of Object.entries(corruptValues)) {
      assert.equal(storage.getItem(key), raw, `${key} should remain recoverable`);
      assert.equal(
        storage.getWriteCount(key),
        0,
        `${key} should not be overwritten on mount`
      );
    }

    const settingsStorage = createMockStorage({ storeSettings: "{bad" });
    renderProviderWithEffects(StoreSettingsProvider, settingsStorage, contexts);
    assert.equal(settingsStorage.getItem("storeSettings"), "{bad");
    assert.equal(settingsStorage.getWriteCount("storeSettings"), 0);

    const malformedRecords = {
      products: "[null]",
      stockMovements: "[null]",
      cart: "[null]",
      orders: "[null]",
      reviews: "[null]",
      questions: "[null]",
      wishList: "[null]",
      compareList: "[null]",
      recentlyViewed: "[null]",
    };
    const recordStorage = createMockStorage(malformedRecords);
    [
      ProductProvider,
      CartProvider,
      OrderProvider,
      ReviewProvider,
      WishListProvider,
      ComparisonProvider,
      RecentlyViewedProvider,
      QuestionProvider,
    ].forEach((Provider) =>
      renderProviderWithEffects(Provider, recordStorage, contexts)
    );
    for (const [key, raw] of Object.entries(malformedRecords)) {
      assert.equal(recordStorage.getItem(key), raw);
      assert.equal(recordStorage.getWriteCount(key), 0);
    }

    const productStorage = createMockStorage({ products: "{bad" });
    const productMount = renderProviderWithEffects(
      ProductProvider,
      productStorage,
      contexts
    );
    productMount.value.setProducts([
      { id: "recovered-product", name: "Recovered Product", stock: 3 },
    ]);
    productMount.rerender();
    assert.deepEqual(JSON.parse(productStorage.getItem("products")), [
      { id: "recovered-product", name: "Recovered Product", stock: 3 },
    ]);

    const cartStorage = createMockStorage({ cart: "{bad" });
    const cartMount = renderProviderWithEffects(
      CartProvider,
      cartStorage,
      contexts
    );
    assert.equal(
      cartMount.value.addToCart(
        { id: "recovered-item", name: "Recovered Item", price: 10, stock: 2 },
        1
      ).success,
      true
    );
    cartMount.rerender();
    assert.equal(JSON.parse(cartStorage.getItem("cart")).length, 1);
  });

  const mountProvidersAndReadState = (mockStorage) => {
    global.localStorage = mockStorage;
    const captured = {};

    function Probe() {
      captured.auth = React.useContext(AuthContext);
      captured.orders = React.useContext(OrderContext).orders;
      captured.compareList = React.useContext(ComparisonContext).compareList;
      captured.recentlyViewed = React.useContext(RecentlyViewedContext).recentlyViewed;
      captured.wishList = React.useContext(WishListContext).wishList;
      captured.allReviews = React.useContext(ReviewContext).allReviews;
      captured.questions = React.useContext(QuestionContext).questions;
      return React.createElement("div", null, "ok");
    }

    const html = renderToStaticMarkup(
      React.createElement(
        StoreSettingsProvider,
        null,
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ProductProvider,
            null,
            React.createElement(
              OrderProvider,
              null,
              React.createElement(
                ReviewProvider,
                null,
                React.createElement(
                  WishListProvider,
                  null,
                  React.createElement(
                    ComparisonProvider,
                    null,
                    React.createElement(
                      RecentlyViewedProvider,
                      null,
                      React.createElement(
                        QuestionProvider,
                        null,
                        React.createElement(Probe)
                      )
                    )
                  )
                )
              )
            )
          )
        )
      )
    );

    assert.match(html, /ok/);
    return captured;
  };

  await runScenario(3, "Application startup with a single corrupted key recovers safely and preserves valid keys", () => {
    const validOrders = [{ id: "ord_1", total: 1500, status: "Pending" }];
    const validWishList = [{ id: 1, name: "Wireless Headphones" }];
    const storage = createMockStorage({
      orders: JSON.stringify(validOrders),
      wishList: JSON.stringify(validWishList),
      compareList: "{bad", // single corrupted key
    });

    const state = mountProvidersAndReadState(storage);
    assert.deepEqual(state.compareList, []);
    assert.deepEqual(state.orders, validOrders);
    assert.deepEqual(
      state.wishList.map((product) => product.id),
      validWishList.map((product) => product.id)
    );
    assert.equal(state.allReviews.length, reviewsSeed.length);
  });

  await runScenario(4, "Application startup with all six keys + auth keys corrupted recovers safely without crashing", () => {
    const storage = createMockStorage({
      orders: "{bad",
      compareList: "null",
      recentlyViewed: '{"not":"array"}',
      wishList: "{bad",
      reviews: '{"rating":5}',
      questions: "null",
      users: "{bad",
      currentUser: "{bad",
    });

    const state = mountProvidersAndReadState(storage);
    assert.deepEqual(state.orders, []);
    assert.deepEqual(state.compareList, []);
    assert.deepEqual(state.recentlyViewed, []);
    assert.deepEqual(state.wishList, []);
    assert.deepEqual(state.allReviews, reviewsSeed);
    assert.deepEqual(state.questions, []);
    assert.equal(state.auth.user, null);
    assert.equal(state.auth.isAuthenticated, false);
    assert.deepEqual(state.auth.users, []);
  });

  await runScenario(5, "AuthContext does not create an insecure fallback Super Admin for malformed users storage", () => {
    for (const badValue of ["{bad", "null", '{"email":"x"}', "[null]"]) {
      const storage = createMockStorage({
        users: badValue,
        currentUser: "null",
      });
      const state = mountProvidersAndReadState(storage);
      assert.equal(state.auth.users.length, 0);
      assert.equal(state.auth.user, null);
      assert.equal(storage.getItem("users"), badValue);
    }
  });

  await runScenario(6, "Valid accounts survive fallback cleanup and plaintext credentials migrate", async () => {
    const fallbackAdmin = {
      name: "Admin",
      email: "admin@example.com",
      password: "Admin123",
      role: "super_admin",
      status: "Active",
      isActive: true,
      isPrimaryAdmin: true,
    };
    const legitimateAdmin = {
      ...fallbackAdmin,
      password: "CustomAdminPassword",
    };
    const existingUsers = [
      {
        name: "Alice Customer",
        email: "alice@example.com",
        password: "Password123",
        role: "customer",
        status: "Active",
        isActive: true,
      },
      fallbackAdmin,
      legitimateAdmin,
    ];
    const storage = createMockStorage({
      users: JSON.stringify(existingUsers),
      reviews: "[]", // valid empty array should stay [] (not overwritten by reviewsSeed)
      questions: JSON.stringify([{ id: "q1", productId: 1, question: "In stock?" }]),
      currentUser: JSON.stringify(fallbackAdmin),
    });

    const state = mountProvidersAndReadState(storage);
    assert.equal(state.auth.users.length, 2);
    assert.ok(state.auth.users.some((u) => u.email === "alice@example.com"));
    const activeAdmin = state.auth.users.find(
      (user) => user.email === "admin@example.com"
    );
    assert.equal(activeAdmin.role, "super_admin");
    assert.equal("password" in activeAdmin, false);

    await migrateLegacyUserCredentials(storage);
    const migratedUsers = JSON.parse(storage.getItem("users"));
    const storedCredentials = JSON.parse(
      storage.getItem(PASSWORD_CREDENTIALS_KEY)
    );
    assert.equal(migratedUsers.length, 2);
    assert.ok(migratedUsers.every((user) => !("password" in user)));
    assert.equal(migratedUsers[1].email, "admin@example.com");
    assert.equal(storage.getItem("currentUser"), null);
    assert.equal(storedCredentials.length, 2);
    assert.equal(
      await verifyStoredPassword("admin@example.com", "CustomAdminPassword", storage),
      true
    );
    assert.equal(
      await verifyStoredPassword("admin@example.com", "Admin123", storage),
      false
    );

    assert.deepEqual(state.allReviews, []);
    assert.equal(state.questions.length, 1);
  });
} finally {
  delete global.localStorage;
  await vite.close();
}

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} safe storage & context initialization scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
