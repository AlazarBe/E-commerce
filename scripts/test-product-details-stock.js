/* global process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const internals =
  React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

const results = [];

async function runScenario(name, fn) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`✅ ${name}`);
  } catch (error) {
    results.push({ name, passed: false });
    console.error(`❌ ${name}: ${error.stack || error.message}`);
  }
}

function findElements(node, predicate, matches = []) {
  if (node == null || typeof node === "boolean") return matches;
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, predicate, matches);
    return matches;
  }
  if (typeof node === "object" && "type" in node && "props" in node) {
    if (predicate(node)) matches.push(node);
    findElements(node.props.children, predicate, matches);
  }
  return matches;
}

function getTextContent(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(getTextContent).join("");
  if (typeof node === "object" && node.props) {
    return getTextContent(node.props.children);
  }
  return "";
}

function getDirectChildren(element) {
  const children = element?.props?.children;
  return Array.isArray(children) ? children : children ? [children] : [];
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [
    { default: ProductDetails },
    { CartContext },
    { ProductContext },
    { ReviewContext },
    { WishListContext },
    { RecentlyViewedContext },
    { QuestionContext },
    { AuthContext },
    { StoreSettingsContext },
    { DEFAULT_STORE_SETTINGS },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/pages/ProductDetails.jsx"),
    vite.ssrLoadModule("/src/contexts/cartContext.js"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/reviewContext.js"),
    vite.ssrLoadModule("/src/contexts/wishListContext.js"),
    vite.ssrLoadModule("/src/contexts/recentlyViewedContext.js"),
    vite.ssrLoadModule("/src/contexts/questionContext.js"),
    vite.ssrLoadModule("/src/contexts/authContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
    vite.ssrLoadModule("/src/utils/storeSettingsUtils.js"),
  ]);

  const product = {
    id: 21,
    name: "Stock Test Product",
    price: 250,
    category: "Test",
    image: "/stock-test.jpg",
    stock: 5,
    variants: [],
  };

  function createHarness({
    products = [product],
    cart = [],
    routeId = product.id,
  } = {}) {
    const previousDispatcher = internals.H;
    const hooks = [];
    let hookIndex = 0;
    let currentProducts = products;
    let currentCart = cart;
    const addCalls = [];
    const contextValues = new Map([
      [QuestionContext, { questions: [], addQuestion() {} }],
      [AuthContext, { user: null }],
      [ProductContext, { products: currentProducts }],
      [StoreSettingsContext, { settings: DEFAULT_STORE_SETTINGS }],
      [
        WishListContext,
        { addToWishList() {}, removeFromWishList() {}, isInWishList: () => false },
      ],
      [RecentlyViewedContext, { addToRecentlyViewed() {} }],
      [ReviewContext, { allReviews: [], setAllReviews() {} }],
      [CartContext, { cart: currentCart, addToCart: (...args) => addCalls.push(args) }],
    ]);

    function render() {
      hookIndex = 0;
      contextValues.set(ProductContext, { products: currentProducts });
      contextValues.set(CartContext, {
        cart: currentCart,
        addToCart: (...args) => addCalls.push(args),
      });
      internals.H = {
        useContext(context) {
          if (contextValues.has(context)) return contextValues.get(context);
          return { matches: [{ params: { id: String(routeId) } }] };
        },
        useState(initialValue) {
          const index = hookIndex++;
          if (!(index in hooks)) {
            hooks[index] =
              typeof initialValue === "function" ? initialValue() : initialValue;
          }
          return [
            hooks[index],
            (action) => {
              hooks[index] =
                typeof action === "function" ? action(hooks[index]) : action;
            },
          ];
        },
        useRef(initialValue) {
          const index = hookIndex++;
          if (!(index in hooks)) {
            hooks[index] = { current: initialValue };
          }
          return hooks[index];
        },
        useEffect() {},
      };
      try {
        return ProductDetails();
      } finally {
        internals.H = previousDispatcher;
      }
    }

    return {
      addCalls,
      render,
      setCart(nextCart) {
        currentCart = nextCart;
        return render();
      },
      setProducts(nextProducts) {
        currentProducts = nextProducts;
        return render();
      },
      cleanup() {
        internals.H = previousDispatcher;
      },
    };
  }

  const getAddButton = (tree) =>
    findElements(
      tree,
      (element) =>
        element.type === "button" &&
        [
          "Add to Cart",
          "Limit Reached",
          "Out of Stock",
          "Select Size",
          "Select Color",
          "Select Size & Color",
        ].includes(getTextContent(element).trim())
    )[0];
  const getQuantityControl = (tree) =>
    findElements(
      tree,
      (element) => {
        if (element.type !== "div") return false;
        const buttonNames = getDirectChildren(element)
          .filter((child) => child?.type === "button")
          .map((button) => button.props["aria-label"]);
        return (
          buttonNames.includes("Decrease quantity") &&
          buttonNames.includes("Increase quantity")
        );
      }
    )[0];
  const getQuantity = (tree) => {
    const control = getQuantityControl(tree);
    const value = getDirectChildren(control).find(
      (child) => child?.type === "span"
    );
    return getTextContent(value);
  };
  const getQuantityButtons = (tree) =>
    findElements(
      tree,
      (element) =>
        element.type === "button" &&
        ["Decrease quantity", "Increase quantity"].includes(
          element.props["aria-label"]
        )
    );
  const clickSize = (tree, size) => {
    const button = findElements(
      tree,
      (element) =>
        element.type === "button" &&
        element.props["aria-pressed"] !== undefined &&
        getTextContent(element) === size
    )[0];
    assert.ok(button, `Expected size option ${size}`);
    button.props.onClick();
  };
  const getStockStatus = (tree) =>
    findElements(
      tree,
      (element) =>
        element.type === "p" &&
        /^(In Stock: \d+ available|All available stock is already in your cart|Out of Stock(?: for this variant combination)?|Unavailable: This combination is not available)$/.test(
          getTextContent(element).trim()
        )
    )[0];

  await runScenario("Regular product with empty cart can add up to available stock", () => {
    const harness = createHarness();
    try {
      let tree = harness.render();
      assert.equal(getQuantity(tree), "1");
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 5 available");
      assert.equal(getQuantityButtons(tree)[1].props.disabled, false);

      for (let count = 1; count < 5; count += 1) {
        getQuantityButtons(tree)[1].props.onClick();
        tree = harness.render();
      }
      assert.equal(getQuantity(tree), "5");
      assert.equal(getQuantityButtons(tree)[1].props.disabled, true);
      getAddButton(tree).props.onClick();
      assert.equal(harness.addCalls.length, 1);
      assert.deepEqual(harness.addCalls[0], [product, 5, null]);
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Regular product subtracts its existing cart quantity", () => {
    const harness = createHarness({
      cart: [{ id: "21", cartItemId: "21", quantity: 2 }],
    });
    try {
      let tree = harness.render();
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 3 available");
      assert.equal(getQuantityButtons(tree)[1].props.disabled, false);
      for (let count = 1; count < 3; count += 1) {
        getQuantityButtons(tree)[1].props.onClick();
        tree = harness.render();
      }
      assert.equal(getQuantity(tree), "3");
      getAddButton(tree).props.onClick();
      assert.equal(harness.addCalls.length, 1);
      assert.equal(harness.addCalls[0][1], 3);
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Regular product with no physical stock shows Out of Stock", () => {
    const outOfStockProduct = { ...product, stock: 0 };
    const harness = createHarness({ products: [outOfStockProduct] });
    try {
      const tree = harness.render();
      assert.equal(getAddButton(tree).props.disabled, true);
      assert.equal(getTextContent(getAddButton(tree)), "Out of Stock");
      assert.equal(getTextContent(getStockStatus(tree)), "Out of Stock");
      getAddButton(tree).props.onClick();
      assert.equal(harness.addCalls.length, 0);
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Cart quantity equal to stock disables further additions", () => {
    const harness = createHarness({
      cart: [{ id: 21, cartItemId: "21", quantity: 5 }],
    });
    try {
      const tree = harness.render();
      assert.equal(getAddButton(tree).props.disabled, true);
      assert.equal(getTextContent(getAddButton(tree)), "Limit Reached");
      assert.match(getTextContent(getStockStatus(tree)), /already in your cart/);
      getAddButton(tree).props.onClick();
      assert.equal(harness.addCalls.length, 0);
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Cart quantity above current stock yields zero remaining stock", () => {
    const harness = createHarness({
      cart: [{ id: 21, quantity: 7 }],
    });
    try {
      const tree = harness.render();
      assert.equal(getAddButton(tree).props.disabled, true);
      assert.match(getTextContent(getStockStatus(tree)), /already in your cart/);
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Product IDs are normalized without matching similar IDs", () => {
    const stringIdProduct = { ...product, id: "21" };
    const harness = createHarness({
      products: [stringIdProduct],
      routeId: "21",
      cart: [
        { id: 21, quantity: 2 },
        { id: 210, quantity: 5 },
      ],
    });
    try {
      const tree = harness.render();
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 3 available");
    } finally {
      harness.cleanup();
    }
  });

  const variantProduct = {
    ...product,
    id: "variant-product",
    stock: 0,
    variants: [
      { id: "small-red", size: "S", color: "Red", stock: 5 },
      { id: "large-blue", size: "L", color: "Blue", stock: 4 },
    ],
  };

  await runScenario("Selected variant subtracts only its existing cart quantity", () => {
    const harness = createHarness({
      products: [variantProduct],
      routeId: variantProduct.id,
      cart: [
        {
          id: variantProduct.id,
          cartItemId: `${variantProduct.id}-small-red`,
          selectedVariant: { id: "small-red", size: "S", color: "Red" },
          quantity: 2,
        },
      ],
    });
    try {
      let tree = harness.render();
      clickSize(tree, "S");
      tree = harness.render();
      clickSize(tree, "Red");
      tree = harness.render();
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 3 available");
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Different variant quantities do not reduce selected variant availability", () => {
    const harness = createHarness({
      products: [variantProduct],
      routeId: variantProduct.id,
      cart: [
        {
          id: variantProduct.id,
          selectedVariant: { id: "large-blue", size: "L", color: "Blue" },
          quantity: 3,
        },
      ],
    });
    try {
      let tree = harness.render();
      clickSize(tree, "S");
      tree = harness.render();
      clickSize(tree, "Red");
      tree = harness.render();
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 5 available");
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Switching selected variants recalculates remaining stock", () => {
    const harness = createHarness({
      products: [variantProduct],
      routeId: variantProduct.id,
      cart: [
        {
          id: variantProduct.id,
          selectedVariant: { id: "small-red", size: "S", color: "Red" },
          quantity: 2,
        },
        {
          id: variantProduct.id,
          selectedVariant: { id: "large-blue", size: "L", color: "Blue" },
          quantity: 3,
        },
      ],
    });
    try {
      let tree = harness.render();
      clickSize(tree, "S");
      tree = harness.render();
      clickSize(tree, "Red");
      tree = harness.render();
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 3 available");

      clickSize(tree, "L");
      tree = harness.render();
      clickSize(tree, "Blue");
      tree = harness.render();
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 1 available");
      assert.equal(getQuantity(tree), "1");
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Cart updates recalculate remaining stock and quantity controls", () => {
    const harness = createHarness({
      cart: [{ id: 21, quantity: 1 }],
    });
    try {
      let tree = harness.render();
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 4 available");

      tree = harness.setCart([{ id: "21", quantity: 4 }]);
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 1 available");
      assert.equal(getQuantityButtons(tree)[1].props.disabled, true);

      tree = harness.setCart([]);
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 5 available");
      assert.equal(getQuantityButtons(tree)[1].props.disabled, false);
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Live catalog stock changes recalculate remaining availability", () => {
    const harness = createHarness({
      cart: [{ id: 21, quantity: 2 }],
    });
    try {
      let tree = harness.render();
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 3 available");

      tree = harness.setProducts([{ ...product, stock: 2 }]);
      assert.equal(getAddButton(tree).props.disabled, true);
      assert.equal(getTextContent(getAddButton(tree)), "Limit Reached");
      assert.match(getTextContent(getStockStatus(tree)), /already in your cart/);

      tree = harness.setProducts([{ ...product, stock: 6 }]);
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 4 available");
      assert.equal(getAddButton(tree).props.disabled, false);
    } finally {
      harness.cleanup();
    }
  });

  await runScenario("Variant attributes match legacy cart items without variant IDs", () => {
    const noVariantIds = {
      ...variantProduct,
      variants: [
        { size: "S", color: "Red", stock: 5 },
        { size: "S", color: "Blue", stock: 6 },
      ],
    };
    const harness = createHarness({
      products: [noVariantIds],
      routeId: noVariantIds.id,
      cart: [
        {
          id: noVariantIds.id,
          selectedVariant: { size: "S", color: "Red" },
          quantity: 2,
        },
        {
          id: noVariantIds.id,
          selectedVariant: { size: "S", color: "Blue" },
          quantity: 4,
        },
      ],
    });
    try {
      let tree = harness.render();
      clickSize(tree, "S");
      tree = harness.render();
      clickSize(tree, "Red");
      tree = harness.render();
      assert.equal(getTextContent(getStockStatus(tree)), "In Stock: 3 available");
    } finally {
      harness.cleanup();
    }
  });
} finally {
  await vite.close();
}

const failed = results.filter((result) => !result.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} ProductDetails stock scenarios.`);
if (failed.length > 0) process.exit(1);
