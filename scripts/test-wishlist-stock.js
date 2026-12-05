/* global process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { DEFAULT_STORE_SETTINGS } from "../src/utils/storeSettingsUtils.js";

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

function renderWithContexts(Component, contextValues) {
  const previousDispatcher = internals.H;
  internals.H = {
    useContext: (context) =>
      contextValues.has(context)
        ? contextValues.get(context)
        : context._currentValue,
  };
  try {
    return Component();
  } finally {
    internals.H = previousDispatcher;
  }
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [
    { default: WishList },
    { WishListContext },
    { CartContext },
    { ProductContext },
    { StoreSettingsContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/pages/WishList.jsx"),
    vite.ssrLoadModule("/src/contexts/wishListContext.js"),
    vite.ssrLoadModule("/src/contexts/cartContext.js"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
  ]);

  const renderWishList = ({
    wishList,
    products,
    addToCart = () => {},
    removeFromWishList = () => {},
  }) =>
    renderWithContexts(
      WishList,
      new Map([
        [WishListContext, { wishList, removeFromWishList }],
        [CartContext, { addToCart }],
        [ProductContext, { products }],
        [StoreSettingsContext, { settings: DEFAULT_STORE_SETTINGS }],
      ])
    );

  const findProductArticle = (tree, productName) =>
    findElements(
      tree,
      (element) =>
        element.type === "article" &&
        findElements(
          element,
          (child) =>
            child.type === "h3" &&
            getTextContent(child).trim() === productName
        ).length > 0
    )[0];

  const findAddButton = (tree, productName) => {
    const article = findProductArticle(tree, productName);
    return (
      findElements(
        article,
        (element) =>
          element.type === "button" &&
          ["Add to Cart", "Out of Stock", "Unavailable"].includes(
            getTextContent(element).trim()
          )
      )[0] || undefined
    );
  };

  await runScenario("Regular in-stock product retains enabled Add to Cart with live catalog data", () => {
    const savedProduct = {
      id: "101",
      name: "Old Product Name",
      price: 99,
      stock: 0,
    };
    const liveProduct = {
      ...savedProduct,
      id: 101,
      name: "Live Product Name",
      price: 500,
      stock: 4,
      variants: [],
    };
    const addedProducts = [];
    const tree = renderWishList({
      wishList: [savedProduct],
      products: [liveProduct],
      addToCart: (product) => addedProducts.push(product),
    });
    const button = findAddButton(tree, liveProduct.name);

    assert.ok(button);
    assert.equal(button.props.disabled, false);
    assert.equal(getTextContent(button), "Add to Cart");
    assert.ok(getTextContent(tree).includes("Live Product Name"));
    assert.ok(getTextContent(tree).includes("500 Birr"));
    assert.ok(!getTextContent(tree).includes("Old Product Name"));
    button.props.onClick();
    assert.deepEqual(addedProducts, [liveProduct]);
  });

  await runScenario("Regular out-of-stock product shows disabled Out of Stock action", () => {
    const liveProduct = {
      id: 102,
      name: "Sold Out Product",
      price: 200,
      stock: 0,
      variants: [],
    };
    let addCalls = 0;
    const tree = renderWishList({
      wishList: [{ ...liveProduct, stock: 5 }],
      products: [liveProduct],
      addToCart: () => {
        addCalls += 1;
      },
    });
    const button = findAddButton(tree, liveProduct.name);

    assert.ok(button);
    assert.equal(button.props.disabled, true);
    assert.equal(getTextContent(button), "Out of Stock");
    button.props.onClick();
    assert.equal(addCalls, 0);
  });

  await runScenario("Low-stock regular products remain purchasable", () => {
    const liveProduct = {
      id: 103,
      name: "Low Stock Product",
      price: 300,
      stock: 1,
      variants: [],
    };
    const addedProducts = [];
    const tree = renderWishList({
      wishList: [liveProduct],
      products: [liveProduct],
      addToCart: (product) => addedProducts.push(product),
    });
    const button = findAddButton(tree, liveProduct.name);

    assert.equal(button.props.disabled, false);
    button.props.onClick();
    assert.deepEqual(addedProducts, [liveProduct]);
  });

  await runScenario("Variant products retain View Options and never expose direct Add to Cart", () => {
    const variantProduct = {
      id: "variant-live",
      name: "Variant Product",
      price: 1200,
      stock: 0,
      variants: [{ id: "v1", size: "M", stock: 3 }],
    };
    let addCalls = 0;
    const tree = renderWishList({
      wishList: [{ ...variantProduct, stock: 50 }],
      products: [variantProduct],
      addToCart: () => {
        addCalls += 1;
      },
    });
    const article = findProductArticle(tree, variantProduct.name);
    const optionsLink = findElements(
      article,
      (element) =>
        element.props.to === `/products/${variantProduct.id}` &&
        getTextContent(element).trim() === "View Options"
    )[0];

    assert.ok(optionsLink);
    assert.equal(optionsLink.props.to, "/products/variant-live");
    assert.equal(getTextContent(optionsLink), "View Options");
    assert.equal(findAddButton(tree, variantProduct.name), undefined);
    assert.equal(addCalls, 0);
  });

  await runScenario("Variant products with no available variant stock still require option selection", () => {
    const variantProduct = {
      id: 104,
      name: "Unavailable Variant Product",
      price: 700,
      stock: 20,
      variants: [
        { id: "v1", size: "S", stock: 0 },
        { id: "v2", size: "M", stock: 0 },
      ],
    };
    const tree = renderWishList({
      wishList: [{ ...variantProduct, variants: [{ id: "stale", stock: 20 }] }],
      products: [variantProduct],
    });
    const article = findProductArticle(tree, variantProduct.name);
    const optionsLink = findElements(
      article,
      (element) =>
        element.props.to === `/products/${variantProduct.id}` &&
        getTextContent(element).trim() === "View Options"
    )[0];

    assert.ok(optionsLink);
    assert.equal(optionsLink.props.to, "/products/104");
    assert.equal(findAddButton(tree, variantProduct.name), undefined);
  });

  await runScenario("Deleted products are marked unavailable and remain removable", () => {
    const deletedProduct = {
      id: "deleted-1",
      name: "Deleted Product",
      price: 100,
      stock: 8,
    };
    const removedIds = [];
    let addCalls = 0;
    const tree = renderWishList({
      wishList: [deletedProduct],
      products: [],
      addToCart: () => {
        addCalls += 1;
      },
      removeFromWishList: (id) => removedIds.push(id),
    });
    const article = findProductArticle(tree, deletedProduct.name);
    const unavailableButton = findAddButton(tree, deletedProduct.name);
    const removeButton = findElements(
      article,
      (element) =>
        element.type === "button" &&
        element.props["aria-label"] === `Remove ${deletedProduct.name} from wishlist`
    )[0];

    assert.ok(getTextContent(tree).includes("Product unavailable"));
    assert.equal(unavailableButton.props.disabled, true);
    assert.equal(getTextContent(unavailableButton), "Unavailable");
    assert.equal(unavailableButton.props.onClick, undefined);
    removeButton.props.onClick();
    assert.equal(addCalls, 0);
    assert.deepEqual(removedIds, ["deleted-1"]);
  });

  await runScenario("Wishlist removal continues using the current product ID", () => {
    const liveProduct = {
      id: 105,
      name: "Removable Product",
      price: 900,
      stock: 2,
      variants: [],
    };
    const removedIds = [];
    const tree = renderWishList({
      wishList: [{ id: "105", name: "Stale Product" }],
      products: [liveProduct],
      removeFromWishList: (id) => removedIds.push(id),
    });
    const article = findProductArticle(tree, liveProduct.name);
    const removeButton = findElements(
      article,
      (element) =>
        element.type === "button" &&
        element.props["aria-label"] === `Remove ${liveProduct.name} from wishlist`
    )[0];

    removeButton.props.onClick();
    assert.deepEqual(removedIds, [105]);
  });

  await runScenario("Wishlist rechecks live stock at click time", () => {
    const liveProduct = {
      id: 106,
      name: "Stock Changed Product",
      price: 400,
      stock: 3,
      variants: [],
    };
    let addCalls = 0;
    const tree = renderWishList({
      wishList: [{ ...liveProduct, stock: 3 }],
      products: [liveProduct],
      addToCart: () => {
        addCalls += 1;
      },
    });

    assert.equal(findAddButton(tree, liveProduct.name).props.disabled, false);
    liveProduct.stock = 0;
    findAddButton(tree, liveProduct.name).props.onClick();
    assert.equal(addCalls, 0);
  });
} finally {
  await vite.close();
}

const failed = results.filter((result) => !result.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} wishlist stock scenarios.`);
if (failed.length > 0) process.exit(1);
