/* global global, process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { DEFAULT_STORE_SETTINGS } from "../src/utils/storeSettingsUtils.js";
import {
  normalizeStockMovement,
  planBulkProductEdit,
  planInventoryCsvImport,
} from "../src/utils/inventoryUtils.js";
import { applyAtomicOrderStockDeduction } from "../src/utils/checkoutUtils.js";
import { parseCsv } from "../src/utils/analyticsUtils.js";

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

function depsChanged(previous, next) {
  return (
    !previous ||
    previous.length !== next.length ||
    next.some((value, index) => !Object.is(value, previous[index]))
  );
}

function renderWithContexts(Component, contextValues) {
  const previousDispatcher = internals.H;
  internals.H = {
    useContext: (context) => contextValues.get(context),
  };
  try {
    return Component();
  } finally {
    internals.H = previousDispatcher;
  }
}

function mountAdminProductsRestock(vite, products) {
  const previousStorage = global.localStorage;
  const previousSetTimeout = global.setTimeout;
  const storage = {
    values: new Map(),
    getItem(key) {
      return this.values.get(key) ?? null;
    },
    setItem(key, value) {
      this.values.set(key, String(value));
    },
  };
  global.localStorage = storage;
  global.setTimeout = () => ({ unref() {} });

  const hooks = [];
  let hookIndex = 0;
  let firstRender = true;
  let productState = products;
  const movements = [];
  const currentUser = {
    id: "admin_1",
    email: "admin@example.com",
    name: "Test Admin",
    role: "super_admin",
    isActive: true,
  };

  const productContext = {
    get products() {
      return productState;
    },
    setProducts(updater) {
      productState =
        typeof updater === "function" ? updater(productState) : updater;
    },
    addStockMovement(movement) {
      movements.push(movement);
    },
  };

  const previousDispatcher = internals.H;
  let AdminProducts;
  let ProductContext;
  let AuthContext;

  const dispatcher = {
    useState(initial) {
      const index = hookIndex++;
      if (firstRender) {
        hooks[index] = {
          value: typeof initial === "function" ? initial() : initial,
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
    useRef(initial) {
      const index = hookIndex++;
      if (firstRender) hooks[index] = { current: initial };
      return hooks[index];
    },
    useMemo(factory, dependencies) {
      const index = hookIndex++;
      if (firstRender || depsChanged(hooks[index]?.dependencies, dependencies)) {
        hooks[index] = { value: factory(), dependencies };
      }
      return hooks[index].value;
    },
    useContext(context) {
      if (context === ProductContext) return productContext;
      if (context === AuthContext) return { user: currentUser };
      return context?._currentValue;
    },
  };

  function render() {
    hookIndex = 0;
    internals.H = dispatcher;
    try {
      const tree = AdminProducts();
      firstRender = false;
      return tree;
    } finally {
      internals.H = previousDispatcher;
    }
  }

  const restoreModules = vite.ssrLoadModule("/src/admin/AdminProducts.jsx").then(
    async ({ default: Component }) => {
      AdminProducts = Component;
      ({ ProductContext } = await vite.ssrLoadModule("/src/contexts/productContext.js"));
      ({ AuthContext } = await vite.ssrLoadModule("/src/contexts/authContext.js"));
    }
  );

  return restoreModules.then(() => {
    let tree = render();

    function restock(productName, quantity, variantId = null) {
      const row = findElements(
        tree,
        (element) =>
          element.type === "tr" && getTextContent(element).includes(productName)
      )[0];
      assert.ok(row, `Expected catalog row for ${productName}`);
      const restockButton = findElements(
        row,
        (element) => element.type === "button" && getTextContent(element).trim() === "Restock"
      )[0];
      assert.ok(restockButton, `Expected Restock action for ${productName}`);
      restockButton.props.onClick();
      tree = render();

      const quantityLabel = `Quantity to restock for ${productName}`;
      const currentRow = () =>
        findElements(tree, (element) => {
          if (
            element.type !== "tr" ||
            !getTextContent(element).includes(productName)
          ) {
            return false;
          }
          return true;
        })[0];
      const currentForm = () =>
        findElements(
          currentRow(),
          (element) =>
            element.type === "form" &&
            findElements(
              element,
              (child) =>
                child.type === "input" &&
                child.props["aria-label"] === quantityLabel
            ).length > 0
        )[0];
      const formForCurrentRow = currentForm();
      assert.ok(formForCurrentRow, `Expected restock form for ${productName}`);

      if (variantId !== null) {
        const select = findElements(
          formForCurrentRow,
          (element) =>
            element.type === "select" &&
            element.props["aria-label"] === `Variant to restock for ${productName}`
        )[0];
        assert.ok(select, `Expected a variant selector for ${productName}`);
        select.props.onChange({ target: { value: variantId } });
        tree = render();
      }

      const activeForm = currentForm();
      const quantityInput = findElements(
        activeForm,
        (element) =>
          element.type === "input" &&
          element.props["aria-label"] === quantityLabel
      )[0];
      quantityInput.props.onChange({ target: { value: String(quantity) } });
      tree = render();

      const submittedForm = currentForm();
      submittedForm.props.onSubmit({ preventDefault() {} });
      tree = render();
      return tree;
    }

    return {
      restock,
      getMovements: () => movements,
      getProducts: () => productState,
      cleanup() {
        internals.H = previousDispatcher;
        global.localStorage = previousStorage;
        global.setTimeout = previousSetTimeout;
      },
    };
  });
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [
    { default: AdminDashboard },
    { OrderContext },
    { ProductContext },
    { StoreSettingsContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/admin/AdminDashboard.jsx"),
    vite.ssrLoadModule("/src/contexts/orderContext.js"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
  ]);

  const movementFixtures = [
    { id: "r1", productName: "Restock item", movementType: "Restock", quantityAdded: 5, previousStock: 2, newStock: 7 },
    { id: "r2", productName: "Bulk item", movementType: "Bulk Restock", quantityAdded: 3, previousStock: 4, newStock: 7 },
    { id: "i1", productName: "Import add", movementType: "Import", quantityChanged: 4, previousStock: 3, newStock: 7 },
    { id: "i2", productName: "Import remove", movementType: "Import", quantityChanged: -2, previousStock: 7, newStock: 5 },
    { id: "o1", productName: "Order item", movementType: "Order", quantityChanged: 6, previousStock: 8, newStock: 2 },
    { id: "c1", productName: "Cancellation", movementType: "Order Cancelled", quantityAdded: 2, previousStock: 2, newStock: 4 },
    { id: "a1", productName: "Adjustment remove", movementType: "Adjustment", quantityChanged: 3, previousStock: 10, newStock: 7 },
    { id: "a2", productName: "Adjustment add", movementType: "Adjustment", quantityChanged: 3, previousStock: 5, newStock: 8 },
    { id: "bad-restock", productName: "Bad restock", movementType: "Restock", quantityAdded: -9 },
    { id: "bad-import", productName: "Bad import", movementType: "Import", quantityChanged: "NaN" },
    { id: "old-order", productName: "Legacy order", movementType: "Order", previousStock: 10, newStock: 8 },
    { id: "bad-adjustment", productName: "Bad adjustment", movementType: "Adjustment", quantityChanged: "invalid" },
  ];

  const originalHistory = JSON.stringify(movementFixtures);
  const normalizedById = new Map(
    movementFixtures.map((movement) => [
      movement.id,
      normalizeStockMovement(movement),
    ])
  );

  await runScenario("Movement normalization classifies every supported type and signed quantity", () => {
    const expected = new Map([
      ["r1", ["Restocked", 5]],
      ["r2", ["Restocked", 3]],
      ["i1", ["Imported Stock Added", 4]],
      ["i2", ["Imported Stock Removed", -2]],
      ["o1", ["Order Deduction", -6]],
      ["c1", ["Order Cancellation Restoration", 2]],
      ["a1", ["Stock Removed", -3]],
      ["a2", ["Stock Added", 3]],
    ]);

    for (const [id, [description, quantity]] of expected) {
      assert.equal(normalizedById.get(id).exportDescription, description);
      assert.equal(normalizedById.get(id).quantity, quantity);
    }
    for (const id of ["bad-restock", "bad-import", "bad-adjustment"]) {
      assert.equal(normalizedById.get(id).quantity, 0);
      assert.ok(Number.isFinite(normalizedById.get(id).quantity));
    }
    assert.equal(normalizedById.get("old-order").quantity, -2);
    assert.equal(JSON.stringify(movementFixtures), originalHistory);
  });

  await runScenario("Bulk edit and CSV import create the movement types consumed by reports", () => {
    const products = [
      { id: 1, name: "Bulk Restock Product", stock: 10, price: 10 },
      { id: 2, name: "Bulk Adjustment Product", stock: 10, price: 10 },
      { id: 3, name: "Imported Product", stock: 5, price: 10 },
    ];
    const restockPlan = planBulkProductEdit({
      productList: products,
      selectedProductIds: [1],
      bulkStockDirection: "add",
      bulkStockQuantity: "4",
    });
    assert.equal(restockPlan.movements[0].movementType, "Bulk Restock");
    assert.equal(normalizeStockMovement(restockPlan.movements[0]).quantity, 4);

    const adjustmentPlan = planBulkProductEdit({
      productList: products,
      selectedProductIds: [2],
      bulkStockDirection: "remove",
      bulkStockQuantity: "3",
    });
    assert.equal(adjustmentPlan.movements[0].movementType, "Adjustment");
    assert.equal(normalizeStockMovement(adjustmentPlan.movements[0]).quantity, -3);

    const importPlan = planInventoryCsvImport(
      "Product Name,Stock\nImported Product,8\n",
      products
    );
    assert.equal(importPlan.movements[0].movementType, "Import");
    assert.equal(normalizeStockMovement(importPlan.movements[0]).quantity, 3);
  });

  await runScenario("Dashboard KPIs use consistent classification and exclude cancellation restorations", () => {
    const contextValues = new Map([
      [OrderContext, { orders: [] }],
      [
        ProductContext,
        { products: [], stockMovements: movementFixtures },
      ],
      [StoreSettingsContext, { settings: DEFAULT_STORE_SETTINGS }],
    ]);
    const tree = renderWithContexts(AdminDashboard, contextValues);
    const reportCardFor = (title) =>
      findElements(
        tree,
        (element) =>
          element.type === "div" &&
          getDirectChildren(element).some(
            (child) =>
              child?.type === "h3" && getTextContent(child).trim() === title
          )
      )[0];
    const cardValue = (title) => {
      const card = reportCardFor(title);
      assert.ok(card, `Expected inventory report titled "${title}"`);
      const value = getDirectChildren(card).find(
        (child) => child?.type === "h2"
      );
      return getTextContent(value).trim();
    };

    assert.equal(cardValue("Total Units Restocked"), "+12");
    assert.equal(cardValue("Total Units Removed"), "-13");

    const rows = findElements(tree, (element) => element.type === "tr");
    const importRemovalRow = rows.find((row) =>
      getTextContent(row).includes("Import remove")
    );
    assert.match(getTextContent(importRemovalRow), /CSV Import/);
    assert.match(getTextContent(importRemovalRow), /-2 units/);
    assert.equal(JSON.stringify(movementFixtures), originalHistory);
  });

  await runScenario("CSV export preserves headers and maps every movement to safe descriptions and quantities", () => {
    const previousDocument = global.document;
    const previousBlob = global.Blob;
    const previousURL = global.URL;
    let exportedContent = "";
    let downloadedFile = "";

    global.Blob = class {
      constructor(parts) {
        exportedContent = parts.join("");
      }
    };
    global.URL = {
      createObjectURL: () => "blob:stock-report",
      revokeObjectURL: () => {},
    };
    global.document = {
      createElement(tagName) {
        assert.equal(tagName, "a");
        return {
          set href(value) {
            this.hrefValue = value;
          },
          set download(value) {
            downloadedFile = value;
          },
          click() {},
        };
      },
    };

    try {
      const contextValues = new Map([
        [OrderContext, { orders: [] }],
        [ProductContext, { products: [], stockMovements: movementFixtures }],
        [StoreSettingsContext, { settings: DEFAULT_STORE_SETTINGS }],
      ]);
      const tree = renderWithContexts(AdminDashboard, contextValues);
      const exportButton = findElements(
        tree,
        (element) =>
          element.type === "button" &&
          getTextContent(element).trim() === "Export Stock Movements"
      )[0];
      exportButton.props.onClick();
    } finally {
      global.document = previousDocument;
      global.Blob = previousBlob;
      global.URL = previousURL;
    }

    assert.equal(downloadedFile, "stock-movement-report.csv");
    const parsed = parseCsv(exportedContent);
    assert.equal(parsed.valid, true);
    assert.deepEqual(parsed.rows[0], [
      "Product Name",
      "Movement Type",
      "Previous Stock",
      "Quantity Changed",
      "New Stock",
      "Reason",
      "Date",
    ]);

    const rowsByProduct = new Map(parsed.rows.slice(1).map((row) => [row[0], row]));
    for (const [id, productName] of [
      ["r1", "Restock item"],
      ["r2", "Bulk item"],
      ["i1", "Import add"],
      ["i2", "Import remove"],
      ["o1", "Order item"],
      ["c1", "Cancellation"],
      ["a1", "Adjustment remove"],
      ["a2", "Adjustment add"],
    ]) {
      const normalized = normalizedById.get(id);
      const row = rowsByProduct.get(productName);
      assert.equal(row[1], normalized.exportDescription);
      assert.equal(Number(row[3]), normalized.quantity);
      assert.ok(Number.isFinite(Number(row[3])));
    }
    for (const productName of ["Bad restock", "Bad import", "Bad adjustment"]) {
      const row = rowsByProduct.get(productName);
      assert.equal(row[3], "0");
      assert.doesNotMatch(row[3], /undefined|NaN|Infinity/);
    }
    assert.equal(JSON.stringify(movementFixtures), originalHistory);
  });

  await runScenario("Regular and variant restocks create one correctly typed history entry", async () => {
    const host = await mountAdminProductsRestock(vite, [
      { id: 1, name: "Regular Item", price: 10, stock: 5, category: "Electronics" },
      {
        id: 2,
        name: "Variant Item",
        price: 20,
        stock: 4,
        category: "Fashion",
        variants: [{ id: "v1", size: "M", color: "Blue", stock: 4 }],
      },
    ]);
    try {
      host.restock("Regular Item", 3);
      assert.equal(host.getMovements().length, 1);
      assert.equal(host.getMovements()[0].movementType, "Restock");
      assert.equal(host.getMovements()[0].quantityAdded, 3);
      assert.equal(host.getProducts()[0].stock, 8);

      host.restock("Variant Item", 2, "v1");
      assert.equal(host.getMovements().length, 2);
      assert.equal(host.getMovements()[1].movementType, "Restock");
      assert.equal(host.getMovements()[1].variantId, "v1");
      assert.equal(host.getMovements()[1].quantityAdded, 2);
      assert.equal(host.getProducts()[1].variants[0].stock, 6);
    } finally {
      host.cleanup();
    }
  });

  await runScenario("Order deduction helpers continue producing one history movement", () => {
    const result = applyAtomicOrderStockDeduction(
      [{ id: 91, name: "Ordered Product", stock: 5 }],
      [{ id: 91, name: "Ordered Product", quantity: 2 }]
    );
    assert.equal(result.success, true);
    assert.equal(result.movements.length, 1);
    assert.equal(result.movements[0].movementType, "Order");
    assert.equal(normalizeStockMovement(result.movements[0]).quantity, -2);
  });
} finally {
  await vite.close();
}

const failed = results.filter((result) => !result.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} stock movement reporting scenarios.`);
if (failed.length > 0) process.exit(1);
