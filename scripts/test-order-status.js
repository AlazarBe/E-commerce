/* global process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { DEFAULT_STORE_SETTINGS } from "../src/utils/storeSettingsUtils.js";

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

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [
    { default: OrderStatus },
    { AuthContext },
    { OrderContext },
    { StoreSettingsContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/pages/OrderStatus.jsx"),
    vite.ssrLoadModule("/src/contexts/authContext.js"),
    vite.ssrLoadModule("/src/contexts/orderContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
  ]);

  const alice = { name: "Alice", email: "alice@example.com", role: "customer" };
  const bob = { name: "Bob", email: "bob@example.com", role: "customer" };
  const manager = {
    name: "Manager",
    email: "manager@example.com",
    role: "manager",
  };
  const fixture = (id, extra = {}) => ({
    id,
    userEmail: "alice@example.com",
    customer: { fullName: "Alice Example", email: "alice@example.com" },
    status: "Pending",
    items: [{ id: "p1", name: "Example Product", price: 25, quantity: 2 }],
    total: 50,
    ...extra,
  });

  function renderOrderStatus({
    route,
    user = alice,
    orders = [],
    stateOrder,
  }) {
    const entry = {
      pathname: route,
      state: stateOrder ? { order: stateOrder } : null,
    };
    return renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: [entry] },
        React.createElement(
          AuthContext.Provider,
          { value: { user } },
          React.createElement(
            OrderContext.Provider,
            { value: { orders } },
            React.createElement(
              StoreSettingsContext.Provider,
              { value: { settings: DEFAULT_STORE_SETTINGS } },
              React.createElement(
                Routes,
                null,
                React.createElement(Route, {
                  path: "/order-success/:id",
                  element: React.createElement(OrderStatus),
                }),
                React.createElement(Route, {
                  path: "/order-success",
                  element: React.createElement(OrderStatus),
                })
              )
            )
          )
        )
      )
    );
  }

  await runScenario("A newly placed order resolves from context at its URL after checkout", () => {
    const order = fixture("order-checkout-1");
    const html = renderOrderStatus({
      route: `/order-success/${order.id}`,
      orders: [order],
      stateOrder: order,
    });
    assert.match(html, /Order Placed Successfully!/);
    assert.match(html, /Alice Example/);
    assert.match(html, /Example Product × 2/);
    assert.match(html, /Order Status: Pending/);
  });

  await runScenario("Direct URL lookup works without navigation state, including after refresh", () => {
    const order = fixture("order-refresh-2");
    const html = renderOrderStatus({
      route: `/order-success/${order.id}`,
      orders: [order],
    });
    assert.match(html, /Alice Example/);
    assert.match(html, /Example Product × 2/);
    assert.match(html, /Total:/);
  });

  await runScenario("Order IDs match across normalized string and numeric forms", () => {
    const html = renderOrderStatus({
      route: "/order-success/42",
      orders: [fixture(42)],
    });
    assert.match(html, /Alice Example/);
  });

  await runScenario("Unknown and missing order IDs show the safe unavailable state", () => {
    const unknown = renderOrderStatus({
      route: "/order-success/not-found",
      orders: [fixture("known-order")],
    });
    const missing = renderOrderStatus({ route: "/order-success" });
    assert.match(unknown, /No order found/);
    assert.match(missing, /No order found/);
  });

  await runScenario("Missing or malformed order items do not crash rendering", () => {
    for (const items of [undefined, null, "invalid", {}, []]) {
      const html = renderOrderStatus({
        route: "/order-success/malformed",
        orders: [fixture("malformed", { items })],
      });
      assert.match(html, /Order Placed Successfully!/);
      assert.match(html, /Item details unavailable/);
    }

    const malformedItems = renderOrderStatus({
      route: "/order-success/malformed-items",
      orders: [
        fixture("malformed-items", {
          items: [
            { id: 1, name: "Valid item", price: 5, quantity: 1 },
            null,
            1,
            {},
            { name: "Broken", price: null, quantity: null },
            { name: "Bad quantity", price: 2, quantity: "1.5" },
          ],
        }),
      ],
    });
    assert.match(malformedItems, /Valid item × 1/);
    assert.match(malformedItems, /Item details unavailable/);
    assert.doesNotMatch(malformedItems, />NaN</);
  });

  await runScenario("Matching navigation state is only a fallback when context has no record", () => {
    const order = fixture("state-fallback");
    const html = renderOrderStatus({
      route: `/order-success/${order.id}`,
      stateOrder: order,
    });
    assert.match(html, /Alice Example/);
    assert.match(html, /Example Product × 2/);
  });

  await runScenario("Customers cannot view another customer's order", () => {
    const html = renderOrderStatus({
      route: "/order-success/alice-order",
      user: bob,
      orders: [fixture("alice-order")],
    });
    assert.match(html, /No order found/);
    assert.doesNotMatch(html, /Alice Example|Example Product/);
  });

  await runScenario("Staff with order-view permission retain access", () => {
    const html = renderOrderStatus({
      route: "/order-success/alice-order",
      user: manager,
      orders: [fixture("alice-order")],
    });
    assert.match(html, /Alice Example/);
    assert.match(html, /Example Product/);
  });

  await runScenario("Order status updates are reflected from the current context record", () => {
    const updatedOrder = fixture("updated-order", { status: "Delivered" });
    const html = renderOrderStatus({
      route: "/order-success/updated-order",
      orders: [updatedOrder],
      stateOrder: fixture("updated-order", { status: "Pending" }),
    });
    assert.match(html, /Order Status: Delivered/);
    assert.doesNotMatch(html, /Order Status: Pending/);
  });
} finally {
  await vite.close();
}

const failed = results.filter((result) => !result.passed);
console.log(`\nPassed ${results.length - failed.length}/${results.length} OrderStatus scenarios.`);
if (failed.length > 0) process.exit(1);
