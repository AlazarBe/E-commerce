/* global global, process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { applyOrderStockRestoration } from "../src/utils/checkoutUtils.js";
import {
  getAvailableOrderStatusTransitions,
} from "../src/utils/orderStatusUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const { renderToStaticMarkup } = await import(
  require.resolve("react-dom/server")
);
const { MemoryRouter } = await import(require.resolve("react-router-dom"));
const results = [];

function createStorage(initial) {
  const store = { ...initial };
  return {
    getItem: (key) => store[key] ?? null,
    setItem: (key, value) => {
      store[key] = String(value);
    },
    snapshot: () => ({ ...store }),
  };
}

async function mountOrderProvider(
  vite,
  initialOrders,
  user = { role: "manager", isActive: true },
  {
    products = [
      { id: 1, name: "Product One", stock: 3 },
      { id: 2, name: "Unrelated Product", stock: 8 },
    ],
    provideProductContext = true,
  } = {}
) {
  const previousStorage = global.localStorage;
  const inventory = { products, movements: [] };
  const storage = createStorage({
    orders: JSON.stringify(initialOrders),
    products: JSON.stringify(products),
  });
  global.localStorage = storage;

  const { AuthContext } = await vite.ssrLoadModule(
    "/src/contexts/authContext.js"
  );
  const { ProductContext } = await vite.ssrLoadModule(
    "/src/contexts/productContext.js"
  );
  const previousProductContextValue = ProductContext._currentValue;
  ProductContext._currentValue = provideProductContext
    ? {
        restoreStockForOrder: (items) => {
          const restoration = applyOrderStockRestoration(
            inventory.products,
            items
          );
          if (!restoration.success) return restoration;
          inventory.products = restoration.updatedProducts;
          inventory.movements.push(...restoration.movements);
          return restoration;
        },
      }
    : null;
  const { default: OrderProvider } = await vite.ssrLoadModule(
    "/src/contexts/OrderContext.jsx"
  );
  const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H;
  const hooks = [];
  const pendingStateUpdates = [];
  const pendingEffects = [];
  let hookIndex = 0;
  let isFirstRender = true;
  let contextValue;

  const dispatcher = {
    useState(initialValue) {
      const index = hookIndex++;
      if (isFirstRender) {
        hooks[index] = {
          value: typeof initialValue === "function" ? initialValue() : initialValue,
        };
      }
      return [
        hooks[index].value,
        (action) => pendingStateUpdates.push({ index, action }),
      ];
    },
    useRef(initialValue) {
      const index = hookIndex++;
      if (isFirstRender) hooks[index] = { current: initialValue };
      return hooks[index];
    },
    useContext(context) {
      hookIndex++;
      return context === AuthContext ? { user } : context?._currentValue;
    },
    useEffect(effect) {
      hookIndex++;
      pendingEffects.push(effect);
    },
    useCallback(callback) {
      hookIndex++;
      return callback;
    },
  };

  const render = () => {
    hookIndex = 0;
    internals.H = dispatcher;
    try {
      contextValue = OrderProvider({ children: null }).props.value;
    } finally {
      internals.H = previousDispatcher;
    }
    isFirstRender = false;
    return contextValue;
  };

  render();
  return {
    getValue: () => contextValue,
    flushStateAndRender: () => {
      for (const { index, action } of pendingStateUpdates.splice(0)) {
        const previous = hooks[index].value;
        hooks[index].value =
          typeof action === "function" ? action(previous) : action;
      }
      render();
    },
    flushEffects: () => pendingEffects.splice(0).forEach((effect) => effect()),
    storage,
    getInventory: () => ({
      products: inventory.products,
      movements: [...inventory.movements],
    }),
    cleanup: () => {
      internals.H = previousDispatcher;
      ProductContext._currentValue = previousProductContextValue;
      global.localStorage = previousStorage;
    },
  };
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const host = await mountOrderProvider(vite, [
    {
      id: "pending-1",
      status: "Pending",
      items: [{ id: 1, name: "Product One", quantity: 2 }],
    },
    { id: "unrelated", status: "Processing", items: [] },
  ]);
  try {
    const orders = host.getValue();
    const attemptCancellation = () => orders.cancelOrder("pending-1");

    const first = attemptCancellation();
    const repeatedBeforeRender = attemptCancellation();
    assert.equal(first.success, true);
    assert.equal(first.order.status, "Cancelled");
    assert.equal(repeatedBeforeRender.success, false);
    assert.match(repeatedBeforeRender.reason, /pending orders/i);
    const inventory = host.getInventory();
    assert.equal(inventory.products[0].stock, 5);
    assert.equal(inventory.products[1].stock, 8);
    assert.equal(inventory.movements.length, 1);
    assert.equal(inventory.movements[0].quantityAdded, 2);

    const nonCancellable = [
      { id: "unrelated", status: "Processing" },
      { id: "shipped", status: "Shipped" },
      { id: "delivered", status: "Delivered" },
      { id: "already-cancelled", status: "Cancelled" },
    ];
    for (const order of nonCancellable) {
      const result = orders.cancelOrder(order.id);
      assert.equal(result.success, false);
    }
    assert.equal(orders.cancelOrder("missing").success, false);
    assert.equal(host.getInventory().movements.length, 1);

    host.flushEffects();
    host.flushStateAndRender();
    host.flushEffects();
    const persistedOrders = JSON.parse(host.storage.getItem("orders"));
    assert.equal(
      persistedOrders.find((order) => order.id === "pending-1").status,
      "Cancelled"
    );
    assert.equal(
      persistedOrders.find((order) => order.id === "unrelated").status,
      "Processing"
    );
    assert.equal(
      JSON.parse(host.storage.getItem("activityLogs")).filter(
        (entry) => entry.action === "order_cancelled"
      ).length,
      1
    );
    console.log("✅ Pending cancellation is idempotent and restores stock once before React state sync");
    results.push({
      name: "Pending cancellation is idempotent and restores stock once before React state sync",
      passed: true,
    });
  } catch (error) {
    console.error(`❌ Cancellation concurrency scenario: ${error.stack || error.message}`);
    results.push({ name: "Cancellation concurrency scenario", passed: false });
  } finally {
    host.cleanup();
  }

  const malformedItems = await mountOrderProvider(
    vite,
    [
      {
        id: "malformed-items",
        status: "Pending",
        items: [
          { id: 1, name: "Product One", quantity: 2 },
          { id: 1, name: "Product One", quantity: 0 },
        ],
      },
    ]
  );
  try {
    const result = malformedItems.getValue().cancelOrder("malformed-items");
    assert.equal(result.success, false);
    assert.match(result.reason, /invalid quantity/i);
    assert.equal(malformedItems.getValue().orders[0].status, "Pending");
    assert.equal(malformedItems.getInventory().products[0].stock, 3);
    assert.equal(malformedItems.getInventory().movements.length, 0);
    console.log("✅ Malformed order items prevent cancellation and partial restoration");
    results.push({
      name: "Malformed order items prevent cancellation and partial restoration",
      passed: true,
    });
  } catch (error) {
    console.error(`❌ Malformed order items scenario: ${error.stack || error.message}`);
    results.push({ name: "Malformed order items scenario", passed: false });
  } finally {
    malformedItems.cleanup();
  }

  const missingVariant = await mountOrderProvider(
    vite,
    [
      {
        id: "missing-variant",
        status: "Pending",
        items: [
          {
            id: 1,
            name: "Product One",
            quantity: 1,
            selectedVariant: { id: "removed-variant" },
          },
        ],
      },
    ],
    { role: "manager", isActive: true },
    {
      products: [
        {
          id: 1,
          name: "Product One",
          stock: 3,
          variants: [{ id: "current-variant", stock: 3 }],
        },
      ],
    }
  );
  try {
    const result = missingVariant.getValue().cancelOrder("missing-variant");
    assert.equal(result.success, false);
    assert.match(result.reason, /variant.*no longer exists/i);
    assert.equal(missingVariant.getValue().orders[0].status, "Pending");
    assert.equal(missingVariant.getInventory().products[0].variants[0].stock, 3);
    assert.equal(missingVariant.getInventory().movements.length, 0);
    console.log("✅ Removed historical variants prevent cancellation without stock restoration");
    results.push({
      name: "Removed historical variants prevent cancellation without stock restoration",
      passed: true,
    });
  } catch (error) {
    console.error(`❌ Missing historical variant scenario: ${error.stack || error.message}`);
    results.push({ name: "Missing historical variant scenario", passed: false });
  } finally {
    missingVariant.cleanup();
  }

  const missingInventoryProvider = await mountOrderProvider(
    vite,
    [
      {
        id: "missing-inventory-provider",
        status: "Pending",
        items: [{ id: 1, name: "Product One", quantity: 1 }],
      },
    ],
    { role: "manager", isActive: true },
    { provideProductContext: false }
  );
  try {
    const result = missingInventoryProvider
      .getValue()
      .cancelOrder("missing-inventory-provider");
    assert.equal(result.success, false);
    assert.match(result.reason, /inventory restoration is unavailable/i);
    assert.equal(
      missingInventoryProvider.getValue().orders[0].status,
      "Pending"
    );
    console.log("✅ Cancellation fails closed when the inventory provider is unavailable");
    results.push({
      name: "Cancellation fails closed when the inventory provider is unavailable",
      passed: true,
    });
  } catch (error) {
    console.error(`❌ Missing inventory provider scenario: ${error.stack || error.message}`);
    results.push({ name: "Missing inventory provider scenario", passed: false });
  } finally {
    missingInventoryProvider.cleanup();
  }

  const unauthorizedCancellation = await mountOrderProvider(
    vite,
    [
      {
        id: "another-customers-order",
        status: "Pending",
        customerEmail: "owner@example.com",
        items: [{ id: 1, name: "Product One", quantity: 1 }],
      },
    ],
    { role: "customer", isActive: true, email: "other@example.com" }
  );
  try {
    const result = unauthorizedCancellation
      .getValue()
      .cancelOrder("another-customers-order");
    assert.equal(result.success, false);
    assert.match(result.reason, /not authorized/i);
    assert.equal(
      unauthorizedCancellation.getValue().orders[0].status,
      "Pending"
    );
    assert.equal(
      unauthorizedCancellation.getInventory().products[0].stock,
      3
    );
    assert.equal(
      unauthorizedCancellation.getInventory().movements.length,
      0
    );
    console.log("✅ Direct cancellation calls cannot cancel another customer's order");
    results.push({
      name: "Direct cancellation calls cannot cancel another customer's order",
      passed: true,
    });
  } catch (error) {
    console.error(`❌ Unauthorized cancellation scenario: ${error.stack || error.message}`);
    results.push({ name: "Unauthorized cancellation scenario", passed: false });
  } finally {
    unauthorizedCancellation.cleanup();
  }

  const updateRace = await mountOrderProvider(vite, [
    { id: "status-race", status: "Pending", items: [] },
  ]);
  try {
    const orders = updateRace.getValue();
    orders.updateOrderStatus("status-race", "Processing");
    const cancellation = orders.cancelOrder("status-race");
    assert.equal(cancellation.success, false);
    updateRace.flushStateAndRender();
    assert.equal(updateRace.getValue().orders[0].status, "Processing");
    console.log("✅ A pending status transition is immediately visible to cancellation checks");
    results.push({
      name: "A pending status transition is immediately visible to cancellation checks",
      passed: true,
    });
  } catch (error) {
    console.error(`❌ Status transition race scenario: ${error.stack || error.message}`);
    results.push({ name: "Status transition race scenario", passed: false });
  } finally {
    updateRace.cleanup();
  }

  const transitions = await mountOrderProvider(vite, [
    { id: "pending", status: "Pending", items: [] },
    { id: "processing", status: "Processing", items: [] },
    { id: "shipped", status: "Shipped", items: [] },
    { id: "delivered", status: "Delivered", items: [] },
    { id: "cancelled", status: "Cancelled", items: [] },
    { id: "unknown", status: "Awaiting Pickup", items: [] },
    { id: "malformed", status: { value: "Pending" }, items: [] },
    { id: "legacy-missing-status", items: [] },
  ]);
  try {
    const orders = transitions.getValue();
    assert.deepEqual(getAvailableOrderStatusTransitions("Pending"), ["Processing"]);
    assert.deepEqual(getAvailableOrderStatusTransitions("Processing"), ["Shipped"]);
    assert.deepEqual(getAvailableOrderStatusTransitions("Shipped"), ["Delivered"]);
    assert.deepEqual(getAvailableOrderStatusTransitions("Delivered"), []);
    assert.deepEqual(getAvailableOrderStatusTransitions("Cancelled"), []);
    assert.deepEqual(getAvailableOrderStatusTransitions("unknown"), []);
    assert.deepEqual(getAvailableOrderStatusTransitions({ value: "Pending" }), []);
    const storedInventory = transitions.storage.getItem("products");

    assert.equal(orders.updateOrderStatus("pending", "Shipped"), false);
    assert.equal(orders.updateOrderStatus("pending", "Cancelled"), false);
    assert.equal(orders.updateOrderStatus("pending", "Unknown"), false);
    assert.equal(orders.updateOrderStatus("pending", {}), false);
    assert.equal(orders.updateOrderStatus("pending", "Processing"), true);
    assert.equal(orders.updateOrderStatus("pending", "processing"), false);
    assert.equal(orders.updateOrderStatus("pending", "Shipped"), true);
    assert.equal(orders.updateOrderStatus("pending", "Delivered"), true);

    assert.equal(orders.updateOrderStatus("processing", "Pending"), false);
    assert.equal(orders.updateOrderStatus("processing", "Cancelled"), false);
    assert.equal(orders.updateOrderStatus("shipped", "Processing"), false);
    assert.equal(orders.updateOrderStatus("delivered", "Pending"), false);
    assert.equal(orders.updateOrderStatus("delivered", "Cancelled"), false);
    assert.equal(orders.updateOrderStatus("cancelled", "Processing"), false);
    assert.equal(orders.updateOrderStatus("unknown", "Processing"), false);
    assert.equal(orders.updateOrderStatus("malformed", "Processing"), false);
    assert.equal(
      orders.updateOrderStatus("legacy-missing-status", "Processing"),
      true
    );

    assert.equal(orders.cancelOrder("processing").success, false);
    assert.equal(transitions.storage.getItem("products"), storedInventory);
    transitions.flushStateAndRender();
    const finalOrders = transitions.getValue().orders;
    assert.equal(finalOrders.find((order) => order.id === "pending").status, "Delivered");
    assert.equal(finalOrders.find((order) => order.id === "processing").status, "Processing");
    assert.equal(finalOrders.find((order) => order.id === "shipped").status, "Shipped");
    assert.equal(finalOrders.find((order) => order.id === "delivered").status, "Delivered");
    assert.equal(finalOrders.find((order) => order.id === "cancelled").status, "Cancelled");
    console.log("✅ Valid status progression is enforced and invalid transitions leave inventory unchanged");
    results.push({
      name: "Valid status progression is enforced and invalid transitions leave inventory unchanged",
      passed: true,
    });
  } catch (error) {
    console.error(`❌ Status transition scenario: ${error.stack || error.message}`);
    results.push({ name: "Status transition scenario", passed: false });
  } finally {
    transitions.cleanup();
  }

  const unauthorized = await mountOrderProvider(
    vite,
    [{ id: "unauthorized", status: "Pending", items: [] }],
    { role: "customer", isActive: true }
  );
  try {
    assert.equal(
      unauthorized.getValue().updateOrderStatus("unauthorized", "Processing"),
      false
    );
    unauthorized.flushStateAndRender();
    assert.equal(unauthorized.getValue().orders[0].status, "Pending");
    console.log("✅ Customers cannot update order statuses through direct context calls");
    results.push({
      name: "Customers cannot update order statuses through direct context calls",
      passed: true,
    });
  } catch (error) {
    console.error(`❌ Unauthorized status update scenario: ${error.stack || error.message}`);
    results.push({ name: "Unauthorized status update scenario", passed: false });
  } finally {
    unauthorized.cleanup();
  }

  const [
    { default: AdminOrders },
    { OrderContext },
    { StoreSettingsContext },
    { DEFAULT_STORE_SETTINGS },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/admin/AdminOrders.jsx"),
    vite.ssrLoadModule("/src/contexts/orderContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
    vite.ssrLoadModule("/src/utils/storeSettingsUtils.js"),
  ]);
  try {
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          OrderContext.Provider,
          {
            value: {
              orders: [
                { id: "ui-pending", status: "Pending", items: [] },
                { id: "ui-processing", status: "Processing", items: [] },
                { id: "ui-shipped", status: "Shipped", items: [] },
                { id: "ui-delivered", status: "Delivered", items: [] },
                { id: "ui-cancelled", status: "Cancelled", items: [] },
              ],
              updateOrderStatus: () => {},
            },
          },
          React.createElement(
            StoreSettingsContext.Provider,
            { value: { settings: DEFAULT_STORE_SETTINGS } },
            React.createElement(AdminOrders)
          )
        )
      )
    );
    const selects = [...html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)];
    const optionsFor = (selectMarkup) =>
      [...selectMarkup.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)].map(
        ([, attributes, contents]) => ({
          value: attributes.match(/\bvalue="([^"]*)"/)?.[1] || "",
          text: contents.replace(/<[^>]*>/g, "").trim(),
        })
      );
    const statusFilter = selects.find(([, attributes]) =>
      /\baria-label="Filter orders by status"/.test(attributes)
    );
    assert.ok(statusFilter, "Expected the page-wide status filter");
    assert.deepEqual(
      optionsFor(statusFilter[0]).map((option) => option.value),
      ["all", "Cancelled", "Delivered", "Pending", "Processing", "Shipped"]
    );

    const transitionControls = new Map(
      [...html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)]
        .map(([, contents]) => ({
          text: contents.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
          select: contents.match(/<select\b[^>]*>[\s\S]*?<\/select>/)?.[0],
        }))
        .filter((entry) => entry.select)
        .map((entry) => {
          const orderId = entry.text.match(/Change status for order ([^\s]+)/)?.[1];
          return [orderId, optionsFor(entry.select)];
        })
    );
    assert.deepEqual([...transitionControls.keys()], [
      "ui-pending",
      "ui-processing",
      "ui-shipped",
    ]);
    assert.deepEqual(
      Object.fromEntries(
        [...transitionControls].map(([orderId, options]) => [
          orderId,
          options.map((option) => option.value),
        ])
      ),
      {
        "ui-pending": ["Pending", "Processing"],
        "ui-processing": ["Processing", "Shipped"],
        "ui-shipped": ["Shipped", "Delivered"],
      }
    );
    assert.equal(selects.length, 4, "One filter and three transition controls should render");
    const cancelledRow = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
      .map(([, row]) => row)
      .find((row) => row.includes("#ui-cancelled"));
    assert.ok(cancelledRow, "Expected the cancelled order row");
    assert.match(
      cancelledRow.replace(/<[^>]*>/g, " "),
      /Cancelled/,
      "The cancelled status should remain visible"
    );
    assert.doesNotMatch(
      cancelledRow,
      /<select\b/,
      "A cancelled order should not expose a status transition control"
    );
    console.log("✅ Admin order status options show only permitted next transitions");
    results.push({
      name: "Admin order status options show only permitted next transitions",
      passed: true,
    });
  } catch (error) {
    console.error(`❌ Admin status options scenario: ${error.stack || error.message}`);
    results.push({ name: "Admin status options scenario", passed: false });
  }
} finally {
  await vite.close();
}

const passed = results.filter((result) => result.passed).length;
console.log(`\nPassed ${passed}/${results.length} order cancellation scenarios.`);
if (passed !== results.length) process.exit(1);
