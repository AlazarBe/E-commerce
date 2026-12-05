/* global global, process */
/**
 * Focused regression tests for BUG-012:
 * Email Matching Inconsistency Across Order History, Order Details, and Invoices
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  getOrderCustomerEmail,
  isOrderOwnedByUser,
  normalizeEmail,
} from "../src/utils/customerUtils.js";
import { canAccessOrderInvoice } from "../src/utils/invoiceUtils.js";
import { DEFAULT_STORE_SETTINGS } from "../src/utils/storeSettingsUtils.js";
import { ROLES } from "../src/utils/rolePermissions.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const { renderToStaticMarkup } = await import(require.resolve("react-dom/server"));
const { MemoryRouter, Routes, Route } = await import(require.resolve("react-router-dom"));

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

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [
    { default: OrderHistory },
    { default: OrderDetails },
    { default: OrderInvoicePage },
    { OrderContext },
    { CartContext },
    { AuthContext },
    { ProductContext },
    { StoreSettingsContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/pages/OrderHistory.jsx"),
    vite.ssrLoadModule("/src/pages/OrderDetails.jsx"),
    vite.ssrLoadModule("/src/pages/OrderInvoicePage.jsx"),
    vite.ssrLoadModule("/src/contexts/orderContext.js"),
    vite.ssrLoadModule("/src/contexts/cartContext.js"),
    vite.ssrLoadModule("/src/contexts/authContext.js"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
  ]);

  function renderOrderRoute(element, { route, user, orders }) {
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
          { initialEntries: [route] },
          React.createElement(
            AuthContext.Provider,
            { value: { user } },
            React.createElement(
              OrderContext.Provider,
              { value: { orders, updateOrderStatus: () => {}, cancelOrder: () => {} } },
              React.createElement(
                CartContext.Provider,
                { value: { cart: [], addToCart: () => {} } },
                React.createElement(
                  ProductContext.Provider,
                  { value: { products: [], restoreStockForOrder: () => {} } },
                  React.createElement(
                    StoreSettingsContext.Provider,
                    { value: { settings: DEFAULT_STORE_SETTINGS } },
                    element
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

  function renderOrderDetailsPage(orderId, user, orders) {
    return renderOrderRoute(
      React.createElement(
        Routes,
        null,
        React.createElement(Route, {
          path: "/orders/:id",
          element: React.createElement(OrderDetails),
        })
      ),
      { route: `/orders/${orderId}`, user, orders }
    );
  }

  function renderOrderInvoiceRoute(orderId, user, orders, isAdminView = false) {
    return renderOrderRoute(
      React.createElement(
        Routes,
        null,
        React.createElement(Route, {
          path: isAdminView ? "/admin/orders/:id/invoice" : "/orders/:id/invoice",
          element: React.createElement(OrderInvoicePage, { isAdminView }),
        })
      ),
      {
        route: isAdminView ? `/admin/orders/${orderId}/invoice` : `/orders/${orderId}/invoice`,
        user,
        orders,
      }
    );
  }

  const alice = { name: "Alice", email: "alice@example.com", role: ROLES.CUSTOMER, isActive: true };
  const bob = { name: "Bob", email: "bob@example.com", role: ROLES.CUSTOMER, isActive: true };
  const superAdmin = { name: "Admin", email: "admin@example.com", role: ROLES.SUPER_ADMIN, isActive: true };
  const manager = { name: "Manager", email: "manager@example.com", role: ROLES.MANAGER, isActive: true };
  const inventoryStaff = {
    name: "Inventory",
    email: "inventory@example.com",
    role: ROLES.INVENTORY_STAFF,
    isActive: true,
  };

  await runScenario(1, "Exact matching email addresses still work", () => {
    const order = { id: "ord-exact", userEmail: "alice@example.com", customer: { email: "alice@example.com" } };
    assert.equal(normalizeEmail("alice@example.com"), "alice@example.com");
    assert.equal(getOrderCustomerEmail(order), "alice@example.com");
    assert.equal(isOrderOwnedByUser(order, alice), true);
    assert.equal(canAccessOrderInvoice(order, alice), true);
  });

  await runScenario(2, "Mixed-case email addresses match", () => {
    const order = { id: "ord-case", userEmail: "AlIcE@ExAmPlE.COM" };
    const mixedAlice = { ...alice, email: "aLiCe@example.com" };
    assert.equal(isOrderOwnedByUser(order, mixedAlice), true);
    assert.equal(canAccessOrderInvoice(order, mixedAlice), true);
  });

  await runScenario(3, "Leading and trailing whitespace does not prevent matching", () => {
    const order = { id: "ord-space", userEmail: "  ALICE@example.com\t" };
    const spacedAlice = { ...alice, email: "  alice@example.com  " };
    assert.equal(getOrderCustomerEmail(order), "alice@example.com");
    assert.equal(isOrderOwnedByUser(order, spacedAlice), true);
    assert.equal(canAccessOrderInvoice(order, spacedAlice), true);
  });

  await runScenario(4, "Order with no userEmail uses order.customer.email", () => {
    const legacyOrder = {
      id: "ord-legacy",
      customer: { fullName: "Alice", email: "  Alice@Example.com " },
    };
    assert.equal(getOrderCustomerEmail(legacyOrder), "alice@example.com");
    assert.equal(isOrderOwnedByUser(legacyOrder, alice), true);
    assert.equal(canAccessOrderInvoice(legacyOrder, alice), true);
  });

  await runScenario(5, "Empty or whitespace-only userEmail falls back to order.customer.email", () => {
    const emptyUserEmailOrder = {
      id: "ord-empty-ue",
      userEmail: "",
      customer: { email: "Alice@Example.com" },
    };
    const blankUserEmailOrder = {
      id: "ord-blank-ue",
      userEmail: "   \t ",
      customer: { email: "  ALICE@example.com " },
    };

    assert.equal(getOrderCustomerEmail(emptyUserEmailOrder), "alice@example.com");
    assert.equal(isOrderOwnedByUser(emptyUserEmailOrder, alice), true);
    assert.equal(canAccessOrderInvoice(emptyUserEmailOrder, alice), true);

    assert.equal(getOrderCustomerEmail(blankUserEmailOrder), "alice@example.com");
    assert.equal(isOrderOwnedByUser(blankUserEmailOrder, alice), true);
    assert.equal(canAccessOrderInvoice(blankUserEmailOrder, alice), true);
  });

  await runScenario(6, "When both fields contain valid emails, userEmail takes precedence", () => {
    const order = {
      id: "ord-precedence",
      userEmail: "Alice@Example.com",
      customer: { email: "bob@example.com" },
    };

    assert.equal(getOrderCustomerEmail(order), "alice@example.com");
    assert.equal(isOrderOwnedByUser(order, alice), true);
    assert.equal(canAccessOrderInvoice(order, alice), true);

    // Recipient email in customer.email must NOT grant access when userEmail belongs to another account
    assert.equal(isOrderOwnedByUser(order, bob), false);
    assert.equal(canAccessOrderInvoice(order, bob), false);
  });

  await runScenario(7, "Unrelated customer email is denied access", () => {
    const aliceOrder = { id: "ord-1", userEmail: "alice@example.com" };
    const legacyAliceOrder = { id: "ord-2", customer: { email: "alice@example.com" } };

    assert.equal(isOrderOwnedByUser(aliceOrder, bob), false);
    assert.equal(isOrderOwnedByUser(legacyAliceOrder, bob), false);
    assert.equal(canAccessOrderInvoice(aliceOrder, bob), false);
    assert.equal(canAccessOrderInvoice(legacyAliceOrder, bob), false);
  });

  await runScenario(8, "Missing or invalid email values never crash or grant accidental access", () => {
    const badOrders = [
      null,
      undefined,
      {},
      { id: "o1", userEmail: null, customer: null },
      { id: "o2", userEmail: "", customer: { email: "   " } },
      { id: "o3", userEmail: 12345, customer: { email: { raw: "x" } } },
    ];
    const badUsers = [
      null,
      undefined,
      {},
      { email: null, role: ROLES.CUSTOMER },
      { email: "   ", role: ROLES.CUSTOMER },
      { email: 999, role: ROLES.CUSTOMER },
      { email: ["a@b.com"], role: ROLES.CUSTOMER },
    ];

    for (const badOrder of badOrders) {
      assert.equal(typeof getOrderCustomerEmail(badOrder), "string");
      for (const badUser of badUsers) {
        assert.equal(isOrderOwnedByUser(badOrder, badUser), false);
        assert.equal(canAccessOrderInvoice(badOrder, badUser), false);
      }
      assert.equal(isOrderOwnedByUser(badOrder, alice), false);
      assert.equal(canAccessOrderInvoice(badOrder, alice), false);
    }

    const validOrder = { id: "ord-ok", userEmail: "alice@example.com" };
    for (const badUser of badUsers) {
      assert.equal(isOrderOwnedByUser(validOrder, badUser), false);
      assert.equal(canAccessOrderInvoice(validOrder, badUser), false);
    }
  });

  const sharedOrders = [
    {
      id: "ord-case-111",
      userEmail: "  ALICE@example.com ",
      status: "Pending",
      total: 500,
      items: [{ id: 1, name: "Case Spaced Product", price: 500, quantity: 1 }],
    },
    {
      id: "ord-leg-222",
      userEmail: "   ",
      customer: { fullName: "Alice", email: "Alice@Example.com" },
      status: "Delivered",
      total: 800,
      items: [{ id: 2, name: "Legacy Fallback Product", price: 800, quantity: 1 }],
    },
    {
      id: "ord-prec-333",
      userEmail: "bob@example.com",
      customer: { fullName: "Alice Recipient", email: "alice@example.com" },
      status: "Processing",
      total: 300,
      items: [{ id: 3, name: "Bob Owned Product", price: 300, quantity: 1 }],
    },
  ];

  await runScenario(9, "Customer ownership works consistently in OrderHistory", () => {
    const spacedAlice = { ...alice, email: " alice@EXAMPLE.com " };
    const aliceHistoryHtml = renderOrderRoute(React.createElement(OrderHistory), {
      route: "/orders",
      user: spacedAlice,
      orders: sharedOrders,
    });

    assert.ok(aliceHistoryHtml.includes("Case Spaced Product"));
    assert.ok(aliceHistoryHtml.includes("Legacy Fallback Product"));
    assert.equal(
      aliceHistoryHtml.includes("Bob Owned Product"),
      false,
      "Bob's order with Alice in customer.email must not appear in Alice's OrderHistory"
    );

    const bobHistoryHtml = renderOrderRoute(React.createElement(OrderHistory), {
      route: "/orders",
      user: bob,
      orders: sharedOrders,
    });
    assert.ok(bobHistoryHtml.includes("Bob Owned Product"));
    assert.equal(bobHistoryHtml.includes("Case Spaced Product"), false);
    assert.equal(bobHistoryHtml.includes("Legacy Fallback Product"), false);
  });

  await runScenario(10, "Customer ownership works consistently in OrderDetails", () => {
    const spacedAlice = { ...alice, email: "  alice@EXAMPLE.com " };

    const caseDetailsHtml = renderOrderDetailsPage("ord-case-111", spacedAlice, sharedOrders);
    assert.equal(caseDetailsHtml.includes("Order Not Found"), false);
    assert.ok(caseDetailsHtml.includes("Case Spaced Product"));

    const legacyDetailsHtml = renderOrderDetailsPage("ord-leg-222", spacedAlice, sharedOrders);
    assert.equal(legacyDetailsHtml.includes("Order Not Found"), false);
    assert.ok(legacyDetailsHtml.includes("Legacy Fallback Product"));

    // Precedence: Bob owns ord-prec-333, so Alice is denied even though customer.email is alice@example.com
    const deniedAliceDetailsHtml = renderOrderDetailsPage("ord-prec-333", spacedAlice, sharedOrders);
    assert.ok(deniedAliceDetailsHtml.includes("Order Not Found"));

    // Unrelated Bob is denied Alice's orders
    const deniedBobDetailsHtml = renderOrderDetailsPage("ord-leg-222", bob, sharedOrders);
    assert.ok(deniedBobDetailsHtml.includes("Order Not Found"));
  });

  await runScenario(11, "Customer ownership works consistently for invoice access", () => {
    const spacedAlice = { ...alice, email: "  alice@EXAMPLE.com " };

    const caseInvHtml = renderOrderInvoiceRoute("ord-case-111", spacedAlice, sharedOrders);
    assert.equal(caseInvHtml.includes("Invoice Not Available"), false);
    assert.ok(caseInvHtml.includes("Case Spaced Product"));

    const legacyInvHtml = renderOrderInvoiceRoute("ord-leg-222", spacedAlice, sharedOrders);
    assert.equal(legacyInvHtml.includes("Invoice Not Available"), false);
    assert.ok(legacyInvHtml.includes("Legacy Fallback Product"));

    const deniedAliceInvHtml = renderOrderInvoiceRoute("ord-prec-333", spacedAlice, sharedOrders);
    assert.ok(deniedAliceInvHtml.includes("Invoice Not Available"));

    const deniedBobInvHtml = renderOrderInvoiceRoute("ord-case-111", bob, sharedOrders);
    assert.ok(deniedBobInvHtml.includes("Invoice Not Available"));
  });

  await runScenario(12, "Existing administrator and staff access behavior remains unchanged", () => {
    // Super admin & Manager have VIEW_ORDERS and VIEW_INVOICES
    for (const staffUser of [superAdmin, manager]) {
      const historyHtml = renderOrderRoute(React.createElement(OrderHistory), {
        route: "/orders",
        user: staffUser,
        orders: sharedOrders,
      });
      assert.ok(historyHtml.includes("Case Spaced Product"));
      assert.ok(historyHtml.includes("Legacy Fallback Product"));
      assert.ok(historyHtml.includes("Bob Owned Product"));

      const detailsHtml = renderOrderDetailsPage("ord-leg-222", staffUser, sharedOrders);
      assert.equal(detailsHtml.includes("Order Not Found"), false);
      assert.ok(detailsHtml.includes("Legacy Fallback Product"));

      const invoiceHtml = renderOrderInvoiceRoute("ord-prec-333", staffUser, sharedOrders, true);
      assert.equal(invoiceHtml.includes("Invoice Not Available"), false);
      assert.ok(invoiceHtml.includes("Bob Owned Product"));
    }

    // Inventory staff does NOT have VIEW_ORDERS or VIEW_INVOICES
    const invStaffHistory = renderOrderRoute(React.createElement(OrderHistory), {
      route: "/orders",
      user: inventoryStaff,
      orders: sharedOrders,
    });
    assert.equal(invStaffHistory.includes("Case Spaced Product"), false);
    assert.equal(invStaffHistory.includes("Bob Owned Product"), false);

    const invStaffDetails = renderOrderDetailsPage("ord-case-111", inventoryStaff, sharedOrders);
    assert.ok(invStaffDetails.includes("Order Not Found"));

    assert.equal(canAccessOrderInvoice(sharedOrders[0], inventoryStaff), false);
    assert.equal(canAccessOrderInvoice(sharedOrders[0], superAdmin), true);
    assert.equal(canAccessOrderInvoice(sharedOrders[0], manager), true);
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
