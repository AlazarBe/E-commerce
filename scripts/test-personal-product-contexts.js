/* global global */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const internals =
  React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

function createMockStorage(initial = {}) {
  const values = { ...initial };
  const writes = [];
  return {
    getItem: (key) => Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null,
    setItem: (key, value) => {
      values[key] = String(value);
      writes.push({ key, value: String(value) });
    },
    getWriteCount: (key) => writes.filter((write) => write.key === key).length,
    readArray: (key) => JSON.parse(values[key] ?? "[]"),
  };
}

function depsChanged(previous, next) {
  return (
    !previous ||
    previous.length !== next.length ||
    next.some((value, index) => !Object.is(value, previous[index]))
  );
}

function mountStrictProvider({ Provider, ProductContext, products, storage }) {
  const previousStorage = global.localStorage;
  const previousAlert = global.alert;
  global.localStorage = storage;
  global.alert = () => {};

  const previousDispatcher = internals.H;
  const hooks = [];
  let hookIndex = 0;
  let isFirstRender = true;
  let effects = [];

  const dispatcher = {
    useState(initialValue) {
      const index = hookIndex++;
      if (isFirstRender) {
        if (typeof initialValue === "function") initialValue();
        const value =
          typeof initialValue === "function" ? initialValue() : initialValue;
        hooks[index] = {
          value,
          setValue(action) {
            const previous = hooks[index].value;
            if (typeof action === "function") action(previous);
            hooks[index].value =
              typeof action === "function" ? action(previous) : action;
          },
        };
      }
      return [hooks[index].value, hooks[index].setValue];
    },
    useRef(initialValue) {
      const index = hookIndex++;
      if (isFirstRender) hooks[index] = { current: initialValue };
      return hooks[index];
    },
    useMemo(factory, dependencies) {
      const index = hookIndex++;
      if (isFirstRender || depsChanged(hooks[index]?.dependencies, dependencies)) {
        if (isFirstRender) factory();
        hooks[index] = { value: factory(), dependencies };
      }
      return hooks[index].value;
    },
    useCallback(callback, dependencies) {
      const index = hookIndex++;
      if (isFirstRender || depsChanged(hooks[index]?.dependencies, dependencies)) {
        hooks[index] = { value: callback, dependencies };
      }
      return hooks[index].value;
    },
    useEffect(effect, dependencies) {
      const index = hookIndex++;
      if (isFirstRender || depsChanged(hooks[index]?.dependencies, dependencies)) {
        effects.push({ effect, strictMount: isFirstRender });
        hooks[index] = { dependencies };
      }
    },
    useContext(context) {
      if (context === ProductContext) return { products };
      return context?._currentValue;
    },
  };

  function render(nextProducts = products) {
    products = nextProducts;
    hookIndex = 0;
    effects = [];
    internals.H = dispatcher;
    let value;
    try {
      value = Provider({ children: null }).props.value;
    } finally {
      internals.H = previousDispatcher;
    }

    const pendingEffects = effects;
    effects = [];
    for (const { effect, strictMount } of pendingEffects) {
      effect();
      if (strictMount) effect();
    }
    isFirstRender = false;
    return value;
  }

  return {
    render,
    cleanup() {
      internals.H = previousDispatcher;
      global.localStorage = previousStorage;
      global.alert = previousAlert;
    },
  };
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [
    { default: WishListProvider },
    { default: RecentlyViewedProvider },
    { default: ComparisonProvider },
    { ProductContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/contexts/WishListContext.jsx"),
    vite.ssrLoadModule("/src/contexts/RecentlyViewedContext.jsx"),
    vite.ssrLoadModule("/src/contexts/ComparisonContext.jsx"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
  ]);

  const firstProduct = { id: 1, name: "Live Product One", price: 10 };
  const secondProduct = { id: 2, name: "Live Product Two", price: 20 };
  const thirdProduct = { id: 3, name: "Live Product Three", price: 30 };
  const fourthProduct = { id: 4, name: "Live Product Four", price: 40 };
  const products = [firstProduct, secondProduct, thirdProduct, fourthProduct];

  {
    const storage = createMockStorage({
      wishList: JSON.stringify([
        { id: 1, name: "Stale Product One", price: 1 },
        { id: 99, name: "Deleted Product" },
      ]),
    });
    const host = mountStrictProvider({
      Provider: WishListProvider,
      ProductContext,
      products,
      storage,
    });
    try {
      let context = host.render();
      assert.deepEqual(context.wishList, [firstProduct]);
      assert.equal(storage.getWriteCount("wishList"), 1);
      assert.deepEqual(storage.readArray("wishList"), [firstProduct]);

      const updatedFirstProduct = { ...firstProduct, name: "Updated Product One" };
      context = host.render([updatedFirstProduct, secondProduct, thirdProduct, fourthProduct]);
      assert.deepEqual(context.wishList, [updatedFirstProduct]);
      assert.equal(storage.readArray("wishList")[0].name, "Updated Product One");
      assert.equal(storage.getWriteCount("wishList"), 2);

      context.addToWishList(secondProduct);
      context = host.render();
      assert.deepEqual(context.wishList, [updatedFirstProduct, secondProduct]);
      assert.equal(storage.readArray("wishList").length, 2);
      const writesAfterAdd = storage.getWriteCount("wishList");
      context.addToWishList(secondProduct);
      context = host.render();
      assert.equal(context.wishList.length, 2);
      assert.equal(storage.getWriteCount("wishList"), writesAfterAdd);

      context.removeFromWishList(1);
      context = host.render();
      assert.deepEqual(context.wishList, [secondProduct]);
      assert.deepEqual(storage.readArray("wishList"), [secondProduct]);
    } finally {
      host.cleanup();
    }
  }

  {
    const storage = createMockStorage({
      recentlyViewed: JSON.stringify([{ id: 1, name: "Stale Product One" }]),
    });
    const host = mountStrictProvider({
      Provider: RecentlyViewedProvider,
      ProductContext,
      products,
      storage,
    });
    try {
      let context = host.render();
      assert.deepEqual(context.recentlyViewed, [firstProduct]);
      assert.equal(storage.getWriteCount("recentlyViewed"), 1);
      assert.deepEqual(storage.readArray("recentlyViewed"), [firstProduct]);

      context.addToRecentlyViewed(secondProduct);
      context = host.render();
      assert.deepEqual(context.recentlyViewed, [secondProduct, firstProduct]);

      context.addToRecentlyViewed(firstProduct);
      context = host.render();
      assert.deepEqual(context.recentlyViewed, [firstProduct, secondProduct]);
      context.removeFromRecentlyViewed(2);
      context = host.render();
      assert.deepEqual(context.recentlyViewed, [firstProduct]);

      const updatedFirstProduct = { ...firstProduct, name: "Updated Product One" };
      context = host.render([updatedFirstProduct, secondProduct, thirdProduct, fourthProduct]);
      assert.deepEqual(context.recentlyViewed, [updatedFirstProduct]);
      assert.equal(storage.readArray("recentlyViewed")[0].name, "Updated Product One");
    } finally {
      host.cleanup();
    }
  }

  {
    const initialCompareList = [{ id: 1, name: "Stale Product One" }];
    const storage = createMockStorage({
      compareList: JSON.stringify(initialCompareList),
    });
    const host = mountStrictProvider({
      Provider: ComparisonProvider,
      ProductContext,
      products,
      storage,
    });
    try {
      let context = host.render();
      assert.deepEqual(context.compareList, [firstProduct]);
      assert.equal(storage.getWriteCount("compareList"), 0);

      context.addToCompare(secondProduct);
      context = host.render();
      context.addToCompare(thirdProduct);
      context = host.render();
      context.addToCompare(fourthProduct);
      context = host.render();
      assert.deepEqual(context.compareList, [firstProduct, secondProduct, thirdProduct]);
      assert.equal(storage.readArray("compareList").length, 3);

      context.removeFromCompare(2);
      context = host.render();
      assert.deepEqual(context.compareList, [firstProduct, thirdProduct]);
      assert.equal(storage.readArray("compareList").length, 2);

      const updatedFirstProduct = { ...firstProduct, name: "Updated Product One" };
      context = host.render([updatedFirstProduct, secondProduct, thirdProduct, fourthProduct]);
      assert.deepEqual(context.compareList[0], updatedFirstProduct);
    } finally {
      host.cleanup();
    }
  }

  console.log("Wishlist, recently viewed, and comparison context regressions passed.");
} finally {
  await vite.close();
}
