/* global global, process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { DEFAULT_STORE_SETTINGS } from "../src/utils/storeSettingsUtils.js";
import { getOrderPaymentMeta } from "../src/utils/invoiceUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const { renderToStaticMarkup } = await import(require.resolve("react-dom/server"));
const { MemoryRouter, Route, Routes } = await import(
  require.resolve("react-router-dom")
);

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

function getVisibleText(html) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function assertOrderCount(html, count) {
  assert.ok(
    getVisibleText(html).includes(`${count} orders placed`),
    `Expected visible order count "${count} orders placed"`
  );
}

function countOrderCards(html) {
  return (html.match(/<article\b/g) || []).length;
}

function createMemoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
  };
}

function orderFixture(id, userEmail, extra = {}) {
  return {
    id,
    userEmail,
    date: "2026-11-26T12:00:00.000Z",
    status: "Pending",
    customer: {
      fullName: userEmail,
      email: userEmail,
      city: "Addis Ababa",
      address: "Bole",
    },
    items: [
      {
        id: 1,
        name: "Test Product",
        image: "/test.jpg",
        price: 100,
        quantity: 1,
      },
    ],
    subtotal: 100,
    shippingFee: 0,
    total: 100,
    ...extra,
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
    { default: OrderInvoice },
    { OrderContext },
    { CartContext },
    { AuthContext },
    { ProductContext },
    { StoreSettingsContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/pages/OrderHistory.jsx"),
    vite.ssrLoadModule("/src/pages/OrderDetails.jsx"),
    vite.ssrLoadModule("/src/components/OrderInvoice.jsx"),
    vite.ssrLoadModule("/src/contexts/orderContext.js"),
    vite.ssrLoadModule("/src/contexts/cartContext.js"),
    vite.ssrLoadModule("/src/contexts/authContext.js"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
  ]);

  function renderHistory({ user, orders }) {
    const previousStorage = global.localStorage;
    global.localStorage = createMemoryStorage();
    try {
      return renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/orders"] },
          React.createElement(
            AuthContext.Provider,
            { value: { user } },
            React.createElement(
              OrderContext.Provider,
              { value: { orders } },
              React.createElement(
                CartContext.Provider,
                { value: { cart: [], addToCart: () => {} } },
                React.createElement(
                  ProductContext.Provider,
                  { value: { products: [] } },
                  React.createElement(
                    StoreSettingsContext.Provider,
                    { value: { settings: DEFAULT_STORE_SETTINGS } },
                    React.createElement(OrderHistory)
                  )
                )
              )
            )
          )
        )
      );
    } finally {
      global.localStorage = previousStorage;
    }
  }

  function renderDetails({ user, order }) {
    const previousStorage = global.localStorage;
    global.localStorage = createMemoryStorage();
    try {
      return renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          { initialEntries: [`/orders/${order.id}`] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/orders/:id",
              element: React.createElement(
                AuthContext.Provider,
                { value: { user } },
                React.createElement(
                  OrderContext.Provider,
                  { value: { orders: [order], cancelOrder: () => ({ success: false }) } },
                  React.createElement(
                    CartContext.Provider,
                    { value: { cart: [], addToCart: () => {} } },
                    React.createElement(
                      ProductContext.Provider,
                      { value: { products: [], restoreStockForOrder: () => {} } },
                      React.createElement(
                        StoreSettingsContext.Provider,
                        { value: { settings: DEFAULT_STORE_SETTINGS } },
                        React.createElement(OrderDetails)
                      )
                    )
                  )
                )
              ),
            })
          )
        )
      );
    } finally {
      global.localStorage = previousStorage;
    }
  }

  function renderInvoice(order) {
    return renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          StoreSettingsContext.Provider,
          { value: { settings: DEFAULT_STORE_SETTINGS } },
          React.createElement(OrderInvoice, { order })
        )
      )
    );
  }

  const alice = { email: "alice@example.com", role: "customer" };
  const orders = [
    orderFixture("alice_order_1", "alice@example.com"),
    orderFixture("bob_order_1", "bob@example.com"),
    orderFixture("alice_order_2", "alice@example.com"),
  ];

  await runScenario("Customer count and visible orders include only the customer's orders", () => {
    const html = renderHistory({ user: alice, orders });
    assertOrderCount(html, 2);
    assert.equal(countOrderCards(html), 2);
    assert.match(html, /ALICE_O/);
    assert.doesNotMatch(html, /BOB_ORD/);
  });

  await runScenario("Customers with no matching orders see a zero count and empty state", () => {
    const html = renderHistory({
      user: alice,
      orders: [orderFixture("bob_order_1", "bob@example.com")],
    });
    assertOrderCount(html, 0);
    assert.match(html, /No orders placed yet/);
    assert.equal(countOrderCards(html), 0);
  });

  await runScenario("Staff and admins retain their permitted all-order visibility", () => {
    const managerHtml = renderHistory({
      user: { email: "manager@example.com", role: "manager" },
      orders,
    });
    assertOrderCount(managerHtml, 3);
    assert.equal(countOrderCards(managerHtml), 3);

    const adminHtml = renderHistory({
      user: { email: "admin@example.com", role: "admin" },
      orders,
    });
    assertOrderCount(adminHtml, 3);
    assert.equal(countOrderCards(adminHtml), 3);
  });

  await runScenario("COD method is shown only when recorded, without claiming payment confirmation", () => {
    const order = orderFixture("cod_order_1", alice.email, {
      paymentMethod: "Cash on Delivery (COD)",
    });
    const html = renderHistory({ user: alice, orders: [order] });
    assert.match(
      html,
      /Payment method: Cash on Delivery \(COD\) · Payment not confirmed/
    );
    assert.doesNotMatch(html, /Verified|Paid \(Confirmed\)|Total Paid/);
    const metadata = getOrderPaymentMeta(order);
    assert.equal(metadata.isPaid, false);
    assert.equal(metadata.paymentMethod, "Cash on Delivery (COD)");
    assert.equal(metadata.paymentStatusLabel, "Payment not confirmed");
  });

  await runScenario("Legacy orders remain visible with neutral missing-payment metadata", () => {
    const legacyOrder = {
      id: "legacy_order_1",
      customer: { fullName: "Alice", email: alice.email },
      items: [{ id: 1, name: "Legacy Product", price: 50, quantity: 1 }],
      total: 50,
      status: "Delivered",
    };
    const html = renderHistory({ user: alice, orders: [legacyOrder] });
    assert.match(html, /Legacy Product/);
    assert.match(html, /Payment method: Not recorded · Payment not confirmed/);
    assert.doesNotMatch(html, /Verified|Paid \(Confirmed\)|Cash on Delivery/);

    const metadata = getOrderPaymentMeta(legacyOrder);
    assert.equal(metadata.isPaid, false);
    assert.equal(metadata.paymentMethod, "Not recorded");
    assert.match(metadata.notice, /No payment confirmation is recorded/);
  });

  await runScenario("Order details, invoice, product, and empty-state navigation remain available", () => {
    const html = renderHistory({
      user: alice,
      orders: [orderFixture("alice_order_1", alice.email)],
    });
    assert.match(html, /href="\/orders\/alice_order_1"/);
    assert.match(html, /href="\/orders\/alice_order_1\/invoice"/);
    assert.match(html, /href="\/products\/1"/);

    const emptyHtml = renderHistory({ user: alice, orders: [] });
    assert.match(emptyHtml, /href="\/products"/);
  });

  await runScenario("Malformed order items do not hide valid history entries or fabricate details", () => {
    const malformedItems = [
      undefined,
      null,
      "not-an-array",
      { name: "Not an array" },
      [],
      [null],
      [{ name: "No price", quantity: 1 }],
      [{ name: "No quantity", price: 10 }],
      [{ name: "Fractional quantity", price: 10, quantity: 1.5 }],
      [{ name: "Boolean quantity", price: 10, quantity: true }],
      [{ name: "Boolean price", price: true, quantity: 1 }],
      [{ name: "Invalid price", price: "unknown", quantity: 1 }],
    ];
    const malformedOrders = malformedItems.map((items, index) =>
      orderFixture(`malformed-${index}`, alice.email, {
        items,
        subtotal: undefined,
        shippingFee: undefined,
        total: undefined,
      })
    );
    const validOrder = orderFixture("still-visible", alice.email);
    const html = renderHistory({
      user: alice,
      orders: [...malformedOrders, validOrder],
    });

    assertOrderCount(html, 13);
    assert.equal(countOrderCards(html), 13);
    assert.match(html, /Item details unavailable/);
    assert.match(html, /Test Product/);
    assert.match(html, /Total unavailable/);
    assert.doesNotMatch(html, />NaN</);
    assert.doesNotMatch(html, /Qty: 1 × 0 Birr/);
  });

  await runScenario("Order Details safely handles malformed items alongside valid lines", () => {
    const invalidItemValues = [
      undefined,
      null,
      "not-an-array",
      { name: "Not an array" },
      [],
    ];
    for (const [index, items] of invalidItemValues.entries()) {
      const malformedOrder = orderFixture(`detail-empty-${index}`, alice.email, {
        items,
      });
      const unavailableHtml = renderDetails({ user: alice, order: malformedOrder });
      assert.match(unavailableHtml, /Item details unavailable/);
      assert.doesNotMatch(unavailableHtml, />NaN</);
    }

    const order = orderFixture("detail-malformed", alice.email, {
      items: [
        { id: 1, name: "Kept Product", price: 25, quantity: 2 },
        null,
        { name: "Bad quantity", price: 10, quantity: "invalid" },
      ],
      subtotal: undefined,
      total: undefined,
    });
    const html = renderDetails({ user: alice, order });
    assert.match(html, /Kept Product/);
    assert.match(html, /Item details unavailable/);
    assert.match(html, /Subtotal unavailable/);
    assert.match(html, /Total unavailable/);
    assert.doesNotMatch(html, />NaN</);
  });

  await runScenario("Invoice does not invent item or total values for malformed stored data", () => {
    const malformedItems = [
      undefined,
      null,
      "not-an-array",
      { name: "Not an array" },
      [],
      [null],
      [{ name: "Missing price", quantity: 1 }],
      [{ name: "Missing quantity", price: 10 }],
      [{ name: "Bad quantity", price: 10, quantity: 1.5 }],
      [{ name: "Bad price", price: "unknown", quantity: 1 }],
    ];
    for (const [index, items] of malformedItems.entries()) {
      const invoice = renderInvoice({
        id: `invoice-malformed-${index}`,
        items,
      });
      assert.match(invoice, /Item details unavailable/);
      assert.match(invoice, /Subtotal[\s\S]*Unavailable/);
      assert.match(invoice, /Total[\s\S]*Unavailable/);
      assert.doesNotMatch(invoice, />\s*Item\s*</);
      assert.doesNotMatch(invoice, /0 Birr/);
      assert.doesNotMatch(invoice, />NaN</);
    }

    const mixedInvoice = renderInvoice({
      id: "invoice-mixed",
      items: [
        { id: 1, name: "Valid Historic Item", price: 25, quantity: 2 },
        { name: "Broken", price: null, quantity: null },
      ],
      subtotal: 50,
      shippingFee: 0,
      total: 50,
    });
    assert.match(mixedInvoice, /Valid Historic Item/);
    assert.match(mixedInvoice, /Item details unavailable/);
    assert.match(mixedInvoice, /50 Birr/);
  });
} finally {
  await vite.close();
}

const failed = results.filter((result) => !result.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} order-history scenarios.`);
if (failed.length > 0) process.exit(1);
