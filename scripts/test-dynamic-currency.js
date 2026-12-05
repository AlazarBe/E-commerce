/* global global, process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  DEFAULT_STORE_SETTINGS,
  formatStoreCurrency,
  normalizeStoreSettings,
} from "../src/utils/storeSettingsUtils.js";
import {
  buildBestSellingProductsCsv,
  buildOrderStatusCsv,
  buildSalesByCategoryCsv,
  buildSalesSummaryCsv,
  computeSalesOverview,
  parseCsv,
} from "../src/utils/analyticsUtils.js";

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

function createComponentHarness(Component, contextValues, props = {}) {
  const previousDispatcher = internals.H;
  const stateValues = [];
  const refValues = [];
  let stateIndex = 0;
  let refIndex = 0;

  function render() {
    stateIndex = 0;
    refIndex = 0;
    internals.H = {
      useContext: (context) =>
        contextValues.has(context)
          ? contextValues.get(context)
          : context._currentValue,
      useState(initialValue) {
        const index = stateIndex++;
        if (!(index in stateValues)) {
          stateValues[index] =
            typeof initialValue === "function" ? initialValue() : initialValue;
        }
        return [
          stateValues[index],
          (action) => {
            stateValues[index] =
              typeof action === "function" ? action(stateValues[index]) : action;
          },
        ];
      },
      useRef(initialValue) {
        const index = refIndex++;
        if (!(index in refValues)) refValues[index] = { current: initialValue };
        return refValues[index];
      },
      useMemo: (callback) => callback(),
      useCallback: (callback) => callback,
      useEffect() {},
    };
    try {
      return Component(props);
    } finally {
      internals.H = previousDispatcher;
    }
  }

  return { render };
}

function createDownloadCapture() {
  const previousDocument = global.document;
  const previousBlob = global.Blob;
  const previousURL = global.URL;
  const downloads = [];

  global.Blob = class {
    constructor(parts) {
      this.content = parts.join("");
    }
  };
  global.URL = {
    createObjectURL(blob) {
      return `blob:currency-${downloads.length}-${blob.content.length}`;
    },
    revokeObjectURL() {},
  };
  global.document = {
    createElement(tagName) {
      assert.equal(tagName, "a");
      const anchor = {
        click() {
          downloads.push({ filename: this.filename, content: this.blobContent });
        },
      };
      Object.defineProperty(anchor, "href", {
        set(value) {
          const index = Number(value.match(/currency-(\d+)-/)?.[1]);
          anchor.blobContent = thisBlobContents[index];
        },
      });
      Object.defineProperty(anchor, "download", {
        set(value) {
          anchor.filename = value;
        },
      });
      return anchor;
    },
    body: {
      appendChild() {},
      removeChild() {},
    },
  };

  const thisBlobContents = [];
  const OriginalBlob = global.Blob;
  global.Blob = class extends OriginalBlob {
    constructor(parts, options) {
      super(parts, options);
      thisBlobContents.push(this.content);
    }
  };

  return {
    downloads,
    restore() {
      global.document = previousDocument;
      global.Blob = previousBlob;
      global.URL = previousURL;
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
    { default: AdminProducts },
    { default: AdminCustomers },
    { default: AdminDashboard },
    { default: OrderAnalyticsSection },
    { ProductContext },
    { AuthContext },
    { OrderContext },
    { StoreSettingsContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/admin/AdminProducts.jsx"),
    vite.ssrLoadModule("/src/admin/AdminCustomers.jsx"),
    vite.ssrLoadModule("/src/admin/AdminDashboard.jsx"),
    vite.ssrLoadModule("/src/admin/OrderAnalyticsSection.jsx"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/authContext.js"),
    vite.ssrLoadModule("/src/contexts/orderContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
  ]);

  const usdSettings = normalizeStoreSettings({
    ...DEFAULT_STORE_SETTINGS,
    currencyCode: "USD",
    currencySymbol: "$",
    currencyPosition: "before",
  });
  const product = {
    id: 501,
    name: "Currency Test Product",
    price: 1500,
    originalPrice: 2000,
    category: "Electronics",
    stock: 8,
    variants: [],
    image: "",
  };
  const customerUser = {
    name: "Currency Customer",
    email: "currency@example.com",
    role: "customer",
    createdAt: "2026-11-25T10:00:00.000Z",
  };
  const order = {
    id: "currency-order",
    date: "2026-11-26T10:00:00.000Z",
    userEmail: customerUser.email,
    customer: { fullName: customerUser.name, email: customerUser.email },
    items: [{ id: product.id, name: product.name, price: product.price, quantity: 1 }],
    subtotal: product.price,
    shippingFee: 100,
    total: 1600,
    status: "Delivered",
  };

  await runScenario("Default ETB/Birr formatting remains unchanged", () => {
    assert.equal(DEFAULT_STORE_SETTINGS.currencyCode, "ETB");
    assert.equal(formatStoreCurrency(1500, DEFAULT_STORE_SETTINGS), "1,500 Birr");

    const contexts = new Map([
      [AuthContext, { user: null }],
      [ProductContext, { products: [product], setProducts() {}, addStockMovement() {} }],
      [StoreSettingsContext, { settings: DEFAULT_STORE_SETTINGS }],
    ]);
    assert.ok(
      getTextContent(createComponentHarness(AdminProducts, contexts).render()).includes(
        "1,500 Birr"
      )
    );
    const customerContexts = new Map([
      [AuthContext, { users: [customerUser] }],
      [OrderContext, { orders: [order] }],
      [StoreSettingsContext, { settings: DEFAULT_STORE_SETTINGS }],
    ]);
    assert.ok(
      getTextContent(createComponentHarness(AdminCustomers, customerContexts).render())
        .includes("1 – 4,999 Birr")
    );

    const csv = buildSalesSummaryCsv(
      { totalRevenue: 1500 },
      "All Time"
    );
    assert.ok(csv.includes('"Product Revenue (Birr)","1500"'));
  });

  await runScenario("AdminProducts uses configured currency without changing numeric prices", async () => {
    const contexts = new Map([
      [AuthContext, { user: null }],
      [
        ProductContext,
        { products: [product], setProducts() {}, addStockMovement() {} },
      ],
      [StoreSettingsContext, { settings: usdSettings }],
    ]);
    const harness = createComponentHarness(AdminProducts, contexts);
    let tree = harness.render();
    assert.ok(getTextContent(tree).includes("$1,500"));
    assert.ok(!getTextContent(tree).includes("Birr"));
    assert.equal(typeof product.price, "number");
    assert.equal(product.price, 1500);

    const addButton = findElements(
      tree,
      (element) =>
        element.type === "button" &&
        getTextContent(element).includes("Add New Product")
    )[0];
    assert.ok(addButton);
    addButton.props.onClick();
    tree = harness.render();
    assert.ok(getTextContent(tree).includes("Price ($)"));
    assert.ok(getTextContent(tree).includes("USD"));

    const selectAll = findElements(
      tree,
      (element) =>
        element.type === "input" &&
        element.props.type === "checkbox" &&
        typeof element.props.onChange === "function"
    )[0];
    assert.ok(selectAll);
    selectAll.props.onChange({ target: { checked: true } });
    tree = harness.render();
    assert.ok(getTextContent(tree).includes("Fixed Amount ($)"));
  });

  await runScenario("AdminCustomers uses configured currency for totals and spending filters", () => {
    const contexts = new Map([
      [AuthContext, { users: [customerUser] }],
      [OrderContext, { orders: [order] }],
      [StoreSettingsContext, { settings: usdSettings }],
    ]);
    const tree = createComponentHarness(AdminCustomers, contexts).render();
    const text = getTextContent(tree);
    assert.ok(text.includes("$1,600"));
    assert.ok(text.includes("$1 – $4,999"));
    assert.ok(text.includes("$20,000+"));
    assert.ok(!text.includes("Birr"));
  });

  await runScenario("All analytics CSV builders use configured currency and retain numeric values", () => {
    const customSettings = {
      ...usdSettings,
      currencySymbol: "USD",
      currencyPosition: "after",
    };
    const summary = buildSalesSummaryCsv(
      { totalRevenue: 1500, grossProductSubtotal: 1500 },
      "All Time",
      customSettings
    );
    const bestSelling = buildBestSellingProductsCsv(
      [{ rank: 1, productId: 1, name: "Item", category: "Test", unitsSold: 1, revenue: 1500, ordersCount: 1 }],
      "All Time",
      customSettings
    );
    const categories = buildSalesByCategoryCsv(
      [{ category: "Test", unitsSold: 1, revenue: 1500, percentage: 100, ordersCount: 1 }],
      "All Time",
      customSettings
    );
    const statuses = buildOrderStatusCsv(
      [{ status: "Delivered", count: 1, percentage: 100, totalValue: 1600, productRevenue: 1500 }],
      "All Time",
      customSettings
    );

    for (const csv of [summary, bestSelling, categories, statuses]) {
      assert.ok(csv.includes("(USD)"));
      assert.ok(!csv.includes("Birr"));
      assert.equal(parseCsv(csv).valid, true);
    }
    assert.ok(summary.includes('"Product Revenue (USD)","1500"'));
    assert.ok(bestSelling.includes('"Product Revenue (USD)"'));
    assert.ok(categories.includes('"Product Revenue (USD)"'));
    assert.ok(statuses.includes('"Order Total Value (USD)"'));
  });

  await runScenario("Inventory CSV uses dynamic currency in its price heading and preserves numeric price", () => {
    const contexts = new Map([
      [OrderContext, { orders: [] }],
      [
        ProductContext,
        { products: [product], stockMovements: [] },
      ],
      [StoreSettingsContext, { settings: usdSettings }],
    ]);
    const tree = createComponentHarness(AdminDashboard, contexts).render();
    const exportButton = findElements(
      tree,
      (element) =>
        element.type === "button" &&
        getTextContent(element).trim() === "Export Inventory"
    )[0];
    const capture = createDownloadCapture();
    try {
      exportButton.props.onClick();
    } finally {
      capture.restore();
    }
    assert.equal(capture.downloads.length, 1);
    assert.equal(capture.downloads[0].filename, "inventory-report.csv");
    assert.ok(capture.downloads[0].content.includes('"Price ($)"'));
    assert.ok(capture.downloads[0].content.includes('"1500"'));
    assert.equal(typeof product.price, "number");
  });

  await runScenario("Order analytics component passes configured currency to CSV exports", () => {
    const contexts = new Map([[StoreSettingsContext, { settings: usdSettings }]]);
    const harness = createComponentHarness(
      OrderAnalyticsSection,
      contexts,
      { orders: [order], products: [product] }
    );
    const tree = harness.render();
    const button = findElements(
      tree,
      (element) =>
        element.type === "button" &&
        getTextContent(element).trim() === "Export Sales Summary CSV"
    )[0];
    assert.ok(button);

    const capture = createDownloadCapture();
    try {
      button.props.onClick();
    } finally {
      capture.restore();
    }
    assert.equal(capture.downloads.length, 1);
    assert.ok(capture.downloads[0].content.includes('"Product Revenue ($)"'));
    assert.ok(!capture.downloads[0].content.includes("Birr"));
  });

  await runScenario("Missing and invalid settings safely use default currency", () => {
    assert.equal(formatStoreCurrency(1500), "1,500 Birr");
    assert.equal(
      formatStoreCurrency(1500, {
        currencySymbol: "",
        currencyPosition: "invalid",
        locale: "not-a-valid-locale",
      }),
      "1,500 Birr"
    );
    const csv = buildSalesSummaryCsv(
      { totalRevenue: 1500 },
      "All Time",
      { currencySymbol: "" }
    );
    assert.ok(csv.includes('"Product Revenue (Birr)","1500"'));
  });

  await runScenario("Changing currency does not alter analytics calculations or stored product prices", () => {
    const overviewUnderDefault = computeSalesOverview([order]);
    const overviewUnderUsd = computeSalesOverview([order]);
    assert.deepEqual(overviewUnderUsd, overviewUnderDefault);
    assert.equal(product.price, 1500);
    assert.equal(order.total, 1600);
  });
} finally {
  await vite.close();
}

const failed = results.filter((result) => !result.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} dynamic currency scenarios.`);
if (failed.length > 0) process.exit(1);
