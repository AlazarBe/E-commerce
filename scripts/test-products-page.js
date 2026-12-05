/* global process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  DEFAULT_STORE_SETTINGS,
} from "../src/utils/storeSettingsUtils.js";
import {
  buildReviewStatsMap,
  getProductPricing,
} from "../src/utils/recommendationUtils.js";
import { computeProductStock } from "../src/utils/variantUtils.js";
import { formatStoreCurrency } from "../src/utils/storeSettingsUtils.js";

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
    console.error(`❌ ${name}: ${error.message}`);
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

function getProductCards(tree) {
  return findElements(
    tree,
    (element) =>
      element.type === "article" &&
      findElements(element, (child) => child.type === "h3").length > 0
  );
}

function getProductCard(tree, productName) {
  return getProductCards(tree).find((card) =>
    findElements(
      card,
      (element) =>
        element.type === "h3" &&
        getTextContent(element).trim() === productName
    ).length > 0
  );
}

function getProductName(card) {
  return getTextContent(
    findElements(card, (element) => element.type === "h3")[0]
  ).trim();
}

function getSearchField(tree) {
  return findElements(
    tree,
    (element) =>
      element.type === "input" &&
      element.props["aria-label"] === "Search products"
  )[0];
}

function getSortSelect(tree) {
  const label = findElements(
    tree,
    (element) =>
      element.type === "label" &&
      getTextContent(element).trim() === "Sort by:"
  )[0];
  return findElements(
    tree,
    (element) =>
      element.type === "select" && element.props.id === label?.props.htmlFor
  )[0];
}

function getCategoryButton(tree, category) {
  return findElements(
    tree,
    (element) =>
      element.type === "button" &&
      element.props["aria-pressed"] !== undefined &&
      getTextContent(element).trim() === category
  )[0];
}

function countOccurrences(text, value) {
  return value ? text.split(value).length - 1 : 0;
}

function depsChanged(previous, next) {
  return (
    !previous ||
    previous.length !== next.length ||
    next.some((value, index) => !Object.is(value, previous[index]))
  );
}

function createProductsPageHarness({
  Products,
  contexts,
  products,
  reviews,
}) {
  const previousDispatcher = internals.H;
  const hooks = [];
  let hookIndex = 0;
  let currentProducts = products;
  let tree;

  const contextValues = new Map([
    [contexts.ProductContext, { products: currentProducts }],
    [contexts.StoreSettingsContext, { settings: DEFAULT_STORE_SETTINGS }],
    [contexts.CartContext, { addToCart: () => {} }],
    [contexts.ReviewContext, { allReviews: reviews }],
    [
      contexts.WishListContext,
      {
        addToWishList: () => {},
        removeFromWishList: () => {},
        isInWishList: () => false,
      },
    ],
    [
      contexts.ComparisonContext,
      {
        addToCompare: () => {},
        removeFromCompare: () => {},
        isInCompare: () => false,
        compareList: [],
      },
    ],
  ]);

  const dispatcher = {
    useState(initialValue) {
      const index = hookIndex++;
      if (!hooks[index]) {
        hooks[index] = {
          value:
            typeof initialValue === "function" ? initialValue() : initialValue,
        };
      }
      return [
        hooks[index].value,
        (action) => {
          const previous = hooks[index].value;
          hooks[index].value =
            typeof action === "function" ? action(previous) : action;
        },
      ];
    },
    useMemo(factory, dependencies) {
      const index = hookIndex++;
      if (depsChanged(hooks[index]?.dependencies, dependencies)) {
        hooks[index] = { value: factory(), dependencies };
      }
      return hooks[index].value;
    },
    useContext(context) {
      return contextValues.get(context);
    },
  };

  function render() {
    contextValues.set(contexts.ProductContext, { products: currentProducts });
    hookIndex = 0;
    internals.H = dispatcher;
    try {
      tree = Products();
    } finally {
      internals.H = previousDispatcher;
    }
    return tree;
  }

  render();
  return {
    getTree: () => tree,
    render,
    setProducts(nextProducts) {
      currentProducts = nextProducts;
      return render();
    },
    cleanup() {
      internals.H = previousDispatcher;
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
    { default: Products },
    { ProductContext },
    { StoreSettingsContext },
    { CartContext },
    { ReviewContext },
    { WishListContext },
    { ComparisonContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/pages/Products.jsx"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
    vite.ssrLoadModule("/src/contexts/cartContext.js"),
    vite.ssrLoadModule("/src/contexts/reviewContext.js"),
    vite.ssrLoadModule("/src/contexts/wishListContext.js"),
    vite.ssrLoadModule("/src/contexts/comparisonContext.js"),
  ]);

  const uuid = "550e8400-e29b-41d4-a716-446655440000";
  const products = [
    { id: 1, name: "Out of Stock Product", category: "Electronics", price: 10, stock: 0 },
    { id: 2, name: "Low Stock Product", category: "Electronics", price: 20, stock: 5 },
    { id: 3, name: "In Stock Product", category: "Electronics", price: 30, stock: 6 },
    {
      id: 4,
      name: "Variant In Stock",
      category: "Electronics",
      price: 40,
      stock: 0,
      variants: [{ id: "v1", stock: 3 }, { id: "v2", stock: 4 }],
    },
    {
      id: 5,
      name: "Variant Low Stock",
      category: "Electronics",
      price: 50,
      stock: 50,
      variants: [{ id: "v1", stock: 2 }],
    },
    { id: 6, name: "Valid Sale", category: "Electronics", price: 75, originalPrice: 100, stock: 8 },
    { id: 7, name: "Equal Prices", category: "Electronics", price: 100, originalPrice: 100, stock: 8 },
    { id: 8, name: "Lower Original", category: "Electronics", price: 100, originalPrice: 80, stock: 8 },
    { id: 9, name: "Missing Original", category: "Electronics", price: 100, stock: 8 },
    { id: 10, name: "Null Original", category: "Electronics", price: 100, originalPrice: null, stock: 8 },
    { id: 11, name: "Zero Original", category: "Electronics", price: 100, originalPrice: 0, stock: 8 },
    { id: 12, name: "Invalid Original", category: "Electronics", price: 100, originalPrice: "invalid", stock: 8 },
    { id: 13, name: "Null Current Price", category: "Electronics", price: null, originalPrice: 100, stock: 8 },
    { id: 14, name: "Missing Current Price", category: "Electronics", originalPrice: 100, stock: 8 },
    { id: 15, name: "Zero Current Price", category: "Electronics", price: 0, originalPrice: 100, stock: 8 },
    { id: 16, name: "Invalid Current Price", category: "Electronics", price: "Infinity", originalPrice: 100, stock: 8 },
    { id: 17, name: "Numeric ID Rating", category: "Ratings", price: 30, stock: 8 },
    { id: "string-id", name: "String ID Rating", category: "Ratings", price: 20, stock: 8 },
    { id: uuid, name: "UUID Rating", category: "Ratings", price: 10, stock: 8 },
    { id: "no-reviews", name: "No Reviews", category: "Ratings", price: 5, stock: 8 },
    { id: "sort-a", name: "Sort A", category: "Fashion", price: 30, stock: 8 },
    { id: "sort-b", name: "Sort B", category: "Fashion", price: 10, stock: 8 },
    { id: "sort-c", name: "Sort C", category: "Fashion", price: 20, stock: 8 },
  ];
  const reviews = [
    { productId: "17", rating: 4 },
    { productId: 17, rating: 5 },
    { productId: "string-id", rating: 3 },
    { productId: "string-id", rating: 5 },
    { productId: uuid, rating: 4 },
    { productId: uuid, rating: 5 },
  ];

  const harness = createProductsPageHarness({
    Products,
    contexts: {
      ProductContext,
      StoreSettingsContext,
      CartContext,
      ReviewContext,
      WishListContext,
      ComparisonContext,
    },
    products,
    reviews,
  });

  try {
    await runScenario("Stock badges are exclusive and variant stock uses aggregate inventory", () => {
      const expected = new Map([
        ["Out of Stock Product", "Out of Stock"],
        ["Low Stock Product", "Low Stock"],
        ["In Stock Product", "In Stock"],
        ["Variant In Stock", "In Stock"],
        ["Variant Low Stock", "Low Stock"],
      ]);

      for (const [name, label] of expected) {
        const card = getProductCard(harness.getTree(), name);
        assert.ok(card, `Missing card for ${name}`);
        const badges = findElements(
          card,
          (element) =>
            element.type === "span" &&
            getTextContent(element).trim() === label
        );
        assert.equal(badges.length, 1, `${name} should have one stock badge`);
        assert.equal(getTextContent(badges[0]), label);
      }

      assert.equal(computeProductStock(products[3]), 7);
      assert.equal(computeProductStock(products[4]), 2);
    });

    await runScenario("Only valid discounts display sale labels and original prices", () => {
      const cardFor = (name) => getProductCard(harness.getTree(), name);
      const sale = cardFor("Valid Sale");
      assert.ok(sale, "Expected the discounted product card");
      assert.equal(
        getTextContent(
          findElements(
            sale,
            (element) =>
              element.type === "span" &&
              /^\d+% OFF$/.test(getTextContent(element).trim())
          )[0]
        ).trim(),
        "25% OFF"
      );
      assert.equal(
        countOccurrences(
          getTextContent(sale),
          formatStoreCurrency(100, DEFAULT_STORE_SETTINGS)
        ),
        1,
        "The valid sale should display its original price"
      );

      for (const name of [
        "Equal Prices",
        "Lower Original",
        "Missing Original",
        "Null Original",
        "Zero Original",
        "Invalid Original",
        "Null Current Price",
        "Missing Current Price",
        "Invalid Current Price",
      ]) {
        const card = cardFor(name);
        assert.ok(card, `Missing card for ${name}`);
        const saleBadges = findElements(
          card,
          (element) =>
            element.type === "span" &&
            /^\d+% OFF$/.test(getTextContent(element).trim())
        );
        assert.equal(saleBadges.length, 0, `${name} should not show a sale label`);
        const product = products.find((item) => item.name === name);
        const pricing = getProductPricing(product);
        if (pricing.originalPrice !== null) {
          const originalPriceText = formatStoreCurrency(
            pricing.originalPrice,
            DEFAULT_STORE_SETTINGS
          );
          const displayedPriceText = formatStoreCurrency(
            pricing.price,
            DEFAULT_STORE_SETTINGS
          );
          assert.equal(
            countOccurrences(getTextContent(card), originalPriceText),
            originalPriceText === displayedPriceText ? 1 : 0,
            `${name} should not show a separate original price`
          );
        }
        assert.doesNotMatch(getTextContent(card), /NaN|Infinity/);
      }

      const zeroCurrentPrice = cardFor("Zero Current Price");
      assert.equal(
        getTextContent(
          findElements(
            zeroCurrentPrice,
            (element) =>
              element.type === "span" &&
              /^\d+% OFF$/.test(getTextContent(element).trim())
          )[0]
        ).trim(),
        "100% OFF"
      );

      assert.equal(getProductPricing({ price: null, originalPrice: 100 }).hasDiscount, false);
      assert.equal(getProductPricing({ price: 10, originalPrice: " " }).hasDiscount, false);
      assert.equal(getProductPricing({ price: 10, originalPrice: Infinity }).hasDiscount, false);
      assert.equal(getProductPricing({ price: 10, originalPrice: -1 }).hasDiscount, false);
    });

    await runScenario("Counts use singular and plural forms, including zero results", () => {
      const countText = () =>
        getTextContent(
          findElements(
            harness.getTree(),
            (element) =>
              element.type === "p" &&
              /^Showing \d+ products?$/.test(getTextContent(element).trim())
          )[0]
        ).trim();
      assert.equal(countText(), "Showing 23 products");

      const search = getSearchField(harness.getTree());
      search.props.onChange({ target: { value: "No Reviews" } });
      harness.render();
      assert.equal(countText(), "Showing 1 product");

      const updatedSearch = getSearchField(harness.getTree());
      updatedSearch.props.onChange({ target: { value: "not-a-product" } });
      harness.render();
      assert.equal(countText(), "Showing 0 products");
    });

    await runScenario("Default sorting preserves catalog order and active sorts preserve filters", () => {
      findElements(
        harness.getTree(),
        (element) => element.type === "button" && getTextContent(element) === "Clear Filters"
      )[0].props.onClick();
      harness.render();

      const getProductNames = () =>
        getProductCards(harness.getTree()).map(getProductName);
      const setSort = (sortOrder) => {
        getSortSelect(harness.getTree()).props.onChange({
          target: { value: sortOrder },
        });
        harness.render();
      };
      const originalIds = products.map((product) => product.id);

      assert.deepEqual(getProductNames(), products.map((product) => product.name));

      getCategoryButton(harness.getTree(), "Fashion").props.onClick();
      harness.render();
      setSort("low-high");
      assert.deepEqual(getProductNames(), ["Sort B", "Sort C", "Sort A"]);
      assert.deepEqual(products.map((product) => product.id), originalIds);

      setSort("high-low");
      assert.deepEqual(getProductNames(), ["Sort A", "Sort C", "Sort B"]);
      setSort("name");
      assert.deepEqual(getProductNames(), ["Sort A", "Sort B", "Sort C"]);

      setSort("high-low");
      const search = getSearchField(harness.getTree());
      search.props.onChange({ target: { value: "Sort B" } });
      harness.render();
      assert.deepEqual(getProductNames(), ["Sort B"]);

      const updatedSearch = getSearchField(harness.getTree());
      updatedSearch.props.onChange({ target: { value: "no matching product" } });
      harness.render();
      assert.deepEqual(getProductNames(), []);

      const emptySearch = getSearchField(harness.getTree());
      emptySearch.props.onChange({ target: { value: "Sort" } });
      harness.render();
      setSort("default");
      assert.deepEqual(getProductNames(), ["Sort A", "Sort B", "Sort C"]);

      findElements(
        harness.getTree(),
        (element) => element.type === "button" && getTextContent(element) === "Clear Filters"
      )[0].props.onClick();
      harness.render();
      assert.deepEqual(getProductNames(), products.map((product) => product.name));
    });

    await runScenario("Ratings normalize IDs, use actual reviews, and show no-review copy", () => {
      findElements(
        harness.getTree(),
        (element) => element.type === "button" && getTextContent(element) === "Clear Filters"
      )[0].props.onClick();
      harness.render();

      const ratings = new Map(
        getProductCards(harness.getTree()).map((card) => {
          const heading = findElements(card, (element) => element.type === "h3")[0];
          const rating = findElements(
            card,
            (element) =>
              element.type === "p" &&
              typeof element.props["aria-label"] === "string"
          )[0];
          return [getTextContent(heading), rating];
        })
      );

      for (const name of ["Numeric ID Rating", "String ID Rating", "UUID Rating"]) {
        const rating = ratings.get(name);
        assert.match(getTextContent(rating), /\/ 5 \(2 reviews\)/);
        assert.match(rating.props["aria-label"], /from 2 reviews$/);
      }
      assert.match(getTextContent(ratings.get("Numeric ID Rating")), /4\.5 \/ 5/);
      assert.match(getTextContent(ratings.get("String ID Rating")), /4\.0 \/ 5/);
      assert.match(getTextContent(ratings.get("UUID Rating")), /4\.5 \/ 5/);
      assert.equal(getTextContent(ratings.get("No Reviews")), "⭐ No reviews yet");
      assert.equal(ratings.get("No Reviews").props["aria-label"], "No reviews yet");

      const stats = buildReviewStatsMap([{ productId: "17", rating: 4 }]);
      assert.equal(stats.get("17").count, 1);
    });

    await runScenario("Search, category filtering, sorting, and product navigation remain available", () => {
      harness.render();
      const search = getSearchField(harness.getTree());
      search.props.onChange({ target: { value: "Sale" } });
      harness.render();
      assert.equal(
        getProductCards(harness.getTree()).length,
        1
      );

      const clearButton = findElements(
        harness.getTree(),
        (element) => element.type === "button" && getTextContent(element) === "Clear Filters"
      )[0];
      clearButton.props.onClick();
      harness.render();

      const sortingCategory = getCategoryButton(harness.getTree(), "Fashion");
      sortingCategory.props.onClick();
      harness.render();
      const sortSelect = getSortSelect(harness.getTree());
      sortSelect.props.onChange({ target: { value: "low-high" } });
      harness.render();
      const sortedNames = getProductCards(harness.getTree()).map(getProductName);
      assert.deepEqual(sortedNames, ["Sort B", "Sort C", "Sort A"]);

      const productLink = findElements(
        harness.getTree(),
        (element) =>
          element.props.to === "/products/sort-b" &&
          getTextContent(element).trim() === "Sort B"
      )[0];
      assert.ok(productLink, "Expected product detail navigation link");
    });
  } finally {
    harness.cleanup();
  }
} finally {
  await vite.close();
}

const failed = results.filter((result) => !result.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} product-page scenarios.`);
if (failed.length > 0) process.exit(1);
